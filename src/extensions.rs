//! Extension Chrome: dibongkar ke folder profil, lalu dimuat lewat API extension WebView2.
use crate::util::{copy_dir, random_hex, read_json, text, write_json};
use serde_json::{json, Value};
use std::{fs, io::{Cursor, Read}, path::{Path, PathBuf}};
use windows::core::HSTRING;

const MAX_UNPACKED: u64 = 512 * 1024 * 1024;

pub struct Extensions {
    dir: PathBuf,
    pub items: Vec<Value>,
}

fn crx_to_zip(bytes: &[u8]) -> Option<&[u8]> {
    if !bytes.starts_with(b"Cr24") {
        return Some(bytes);
    }
    let word = |at: usize| Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize);
    let start = if word(4)? == 2 { 16usize.checked_add(word(8)?)?.checked_add(word(12)?)? } else { 12usize.checked_add(word(8)?)? };
    bytes.get(start..)
}

fn unzip(bytes: &[u8], dest: &Path) -> Result<(), String> {
    let zip = crx_to_zip(bytes).ok_or("berkas .crx rusak")?;
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).map_err(|e| e.to_string())?;
    let mut left = MAX_UNPACKED;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|e| e.to_string())?;
        // enclosed_name menolak nama yang keluar dari folder tujuan (zip slip).
        let Some(target) = entry.enclosed_name().map(|name| dest.join(name)) else { continue };
        if entry.is_dir() {
            continue;
        }
        let mut data = vec![];
        entry.by_ref().take(left + 1).read_to_end(&mut data).map_err(|e| e.to_string())?;
        left = left.checked_sub(data.len() as u64).ok_or("isinya terlalu besar")?;
        fs::create_dir_all(target.parent().unwrap()).and_then(|_| fs::write(target, data)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn manifest(dir: &Path) -> Option<Value> {
    let read = |path: PathBuf| -> Option<Value> {
        let raw = fs::read_to_string(path).ok()?;
        serde_json::from_str(raw.trim_start_matches('\u{feff}')).ok()
    };
    let mut manifest = read(dir.join("manifest.json"))?;
    // Nama seperti __MSG_appName__ diambil dari terjemahannya.
    if let Some(key) = text(&manifest, "name").strip_prefix("__MSG_").and_then(|k| k.strip_suffix("__")).map(str::to_lowercase) {
        let locales = ["id", text(&manifest, "default_locale"), "en"].map(str::to_string);
        let name = locales.iter().filter(|l| !l.is_empty()).find_map(|locale| {
            let messages = read(dir.join("_locales").join(locale).join("messages.json"))?;
            let found = messages.as_object()?.iter().find(|(k, _)| k.to_lowercase() == key).map(|(_, v)| text(v, "message").to_string());
            found
        });
        manifest["name"] = json!(name.unwrap_or("Extension".into()));
    }
    Some(manifest)
}

const BACKGROUND: &str = "pufutara-latar.js";

fn wants_side(manifest: &Value) -> bool {
    manifest["side_panel"].is_object() || strings(&manifest["permissions"]).any(|p| p == "sidePanel")
}

/// Extension dengan panel samping: latar belakangnya dimuat lewat berkas kita, supaya permintaan membuka panel sampai ke browser.
fn bridge(dir: &Path, manifest: &mut Value, key: &str) -> std::io::Result<()> {
    let Some(worker) = manifest["background"]["service_worker"].as_str().map(|w| w.trim_start_matches(['.', '/']).to_string()).filter(|w| wants_side(manifest) && !w.ends_with(BACKGROUND)) else { return Ok(()) };
    // Ditaruh di folder yang sama, karena importScripts di dalamnya dihitung dari sana.
    let (folder, name) = worker.rsplit_once('/').map_or((String::new(), worker.as_str()), |(folder, name)| (format!("{folder}/"), name));
    let code = if manifest["background"]["type"] == "module" { format!("import './pufutara-sisi.js';\nimport {};\n", json!(format!("./{name}"))) } else { format!("importScripts('pufutara-sisi.js', {});\n", json!(name)) };
    fs::write(dir.join(format!("{folder}pufutara-sisi.js")), include_str!("sisi-latar.js").replace("PUFU_KUNCI", key))?;
    fs::write(dir.join("pufutara-isi.js"), include_str!("sisi-isi.js"))?;
    fs::write(dir.join(format!("{folder}{BACKGROUND}")), code)?;
    manifest["background"]["service_worker"] = json!(format!("{folder}{BACKGROUND}"));
    let mut scripts = manifest["content_scripts"].as_array().cloned().unwrap_or_default();
    scripts.push(json!({"matches": ["http://*/*", "https://*/*"], "js": ["pufutara-isi.js"], "run_at": "document_start"}));
    manifest["content_scripts"] = json!(scripts);
    Ok(())
}

/// Isi skripnya jalan di semua situs, jadi alamat tiap halaman memang sudah terbaca olehnya.
fn reads_all(manifest: &Value) -> bool {
    manifest["content_scripts"].as_array().into_iter().flatten().any(|script| strings(&script["matches"]).any(broad))
}

/// Tanpa izin "tabs", popup tidak bisa mengenali tab yang sedang dilihat: di WebView2 tiap tab dianggap jendela sendiri.
fn wants_tabs(manifest: &Value) -> bool {
    reads_all(manifest) && !strings(&manifest["permissions"]).any(|p| p == "tabs")
}

const ORIGINAL: &str = "manifest.pufutara-asli.json";

fn original(dir: &Path) -> Option<Value> {
    read_json(&dir.join(ORIGINAL))
}

fn broad(pattern: &str) -> bool {
    matches!(pattern, "<all_urls>" | "*://*/*" | "http://*/*" | "https://*/*" | "http://*/" | "https://*/" | "file:///*")
}

fn strings(value: &Value) -> impl Iterator<Item = &str> {
    value.as_array().into_iter().flatten().filter_map(Value::as_str)
}

/// Yang bisa dilakukan extension menurut manifest aslinya: izin, dan situs yang bisa dibacanya.
fn access(manifest: &Value) -> Value {
    let is_site = |p: &&str| p.contains("://") || *p == "<all_urls>";
    let scripts = manifest["content_scripts"].as_array().cloned().unwrap_or_default();
    let mut sites: Vec<&str> = strings(&manifest["host_permissions"]).chain(strings(&manifest["permissions"]).filter(is_site)).chain(scripts.iter().flat_map(|s| strings(&s["matches"]))).collect();
    sites.sort();
    sites.dedup();
    let permissions: Vec<&str> = strings(&manifest["permissions"]).filter(|p| !is_site(p)).collect();
    json!({"permissions": permissions, "all": sites.iter().any(|p| broad(p)), "sites": sites.iter().filter(|p| !broad(p)).take(30).collect::<Vec<_>>()})
}

/// Persempit izin "semua situs" menjadi situs pilihan pengguna. Pola yang memang sudah sempit tidak disentuh.
fn narrow(manifest: &Value, sites: &[String]) -> Value {
    let chosen: Vec<Value> = sites.iter().map(|site| json!(format!("*://*.{site}/*"))).collect();
    let fix = |list: &mut Value| {
        let Some(items) = list.as_array_mut() else { return };
        if items.iter().any(|p| p.as_str().is_some_and(broad)) {
            items.retain(|p| !p.as_str().is_some_and(broad));
            items.extend(chosen.iter().cloned());
        }
    };
    let mut result = manifest.clone();
    for key in ["permissions", "host_permissions", "optional_permissions", "optional_host_permissions"] {
        fix(&mut result[key]);
        if result[key].is_null() { result.as_object_mut().unwrap().shift_remove(key); }
    }
    result["content_scripts"].as_array_mut().into_iter().flatten().for_each(|script| fix(&mut script["matches"]));
    if result["content_scripts"].is_null() { result.as_object_mut().unwrap().shift_remove("content_scripts"); }
    result
}

fn valid_site(site: &str) -> bool {
    site.contains('.') && !site.starts_with('.') && !site.ends_with('.') && site.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'))
}

pub fn store_id(url: &str) -> Option<&str> {
    url.split(|c: char| !c.is_ascii_alphanumeric()).find(|part| part.len() == 32 && part.bytes().all(|b| (b'a'..=b'p').contains(&b)))
}

impl Extensions {
    pub fn new(dir: PathBuf) -> Self {
        let items = match read_json(&dir.join("index.json")) {
            Some(Value::Array(items)) => items,
            _ => vec![],
        };
        Self { dir, items }
    }

    pub fn path(&self, id: &str) -> PathBuf {
        self.dir.join(id)
    }

    pub fn save(&self) {
        let _ = write_json(&self.dir.join("index.json"), &json!(self.items));
    }

    pub fn list(&self) -> Vec<Value> {
        self.items.iter().filter(|item| item["deleted"] != true).map(|item| {
            let manifest = manifest(&self.path(text(item, "id"))).unwrap_or(json!({}));
            let action = if manifest["action"].is_object() { &manifest["action"] } else { &manifest["browser_action"] };
            let options = if manifest["options_ui"]["page"].is_string() { &manifest["options_ui"]["page"] } else { &manifest["options_page"] };
            json!({"id": item["id"], "name": item["name"], "version": item["version"], "enabled": item["enabled"], "runtimeId": item["runtimeId"], "error": item["error"], "popup": text(action, "default_popup"), "side": text(&manifest["side_panel"], "default_path"), "options": options.as_str().unwrap_or(""), "pinned": item["toolbar"] == true, "matches": manifest["content_scripts"].as_array().into_iter().flatten().filter(|script| script["js"][0] != "pufutara-isi.js").flat_map(|script| strings(&script["matches"])).collect::<Vec<_>>(), "sites": item["sites"].as_array().cloned().unwrap_or_default(), "access": access(&original(&self.path(text(item, "id"))).unwrap_or(manifest))})
        }).collect()
    }

    pub fn icon(&self, id: &str) -> Option<Vec<u8>> {
        let item = self.items.iter().find(|item| item["id"] == id)?;
        let dir = self.path(text(item, "id"));
        let icons = manifest(&dir)?["icons"].as_object()?.clone();
        let best = icons.iter().max_by_key(|(size, _)| size.parse::<u32>().unwrap_or(0).min(128))?.1.as_str()?.trim_start_matches('/').to_string();
        let path = dir.join(best).canonicalize().ok()?;
        path.starts_with(dir.canonicalize().ok()?).then(|| fs::read(path).ok())?
    }

    fn register(&mut self, fill: impl FnOnce(&Path) -> Result<(), String>) -> Value {
        let id = random_hex(6);
        let dest = self.path(&id);
        let result = fill(&dest).and_then(|_| {
            // Chromium menolak nama berawalan "_" selain _locales; _metadata hanya tanda tangan Web Store.
            let _ = fs::remove_dir_all(dest.join("_metadata"));
            manifest(&dest).ok_or_else(|| "tidak ada manifest.json yang sah".to_string())
        });
        match result {
            Ok(manifest) => {
                let name: String = text(&manifest, "name").chars().take(80).collect();
                self.items.push(json!({"id": id, "name": if name.is_empty() { "Extension".into() } else { name }, "version": text(&manifest, "version"), "enabled": false, "runtimeId": "", "error": ""}));
                self.save();
                if wants_side(&manifest) || wants_tabs(&manifest) {
                    self.rewrite(&id, &[]);
                }
                json!({"ok": true, "id": id, "name": self.items.last().unwrap()["name"]})
            }
            Err(error) => {
                let _ = fs::remove_dir_all(dest);
                json!({"error": format!("Extension tidak bisa dipasang: {error}.")})
            }
        }
    }

    pub fn install_folder(&mut self, source: &Path) -> Value {
        if !source.join("manifest.json").exists() {
            return json!({"error": "Folder itu bukan extension: manifest.json tidak ada."});
        }
        self.register(|dest| copy_dir(source, dest).map_err(|e| e.to_string()))
    }

    pub fn install_package(&mut self, file: &Path) -> Value {
        self.register(|dest| unzip(&fs::read(file).map_err(|e| e.to_string())?, dest))
    }

    /// Batasi extension ke situs tertentu. Daftar kosong mengembalikan izin aslinya.
    pub fn limit(&mut self, id: &str, sites: &Value) -> bool {
        let sites: Vec<String> = strings(sites).map(|s| s.trim().trim_start_matches("*.").to_ascii_lowercase()).filter(|s| valid_site(s)).take(100).collect();
        if !self.items.iter().any(|item| item["id"] == id) {
            return false;
        }
        self.rewrite(id, &sites) && self.set(id, "sites", json!(sites)) && self.set(id, "reload", json!(true))
    }

    /// Tulis ulang manifest dari aslinya: situs yang diizinkan, dan jembatan panel samping.
    fn rewrite(&mut self, id: &str, sites: &[String]) -> bool {
        let dir = self.path(id);
        let raw = |path: PathBuf| fs::read_to_string(path).ok().and_then(|t| serde_json::from_str::<Value>(t.trim_start_matches('\u{feff}')).ok());
        let Some(source) = original(&dir).or_else(|| raw(dir.join("manifest.json"))) else { return false };
        let mut next = if sites.is_empty() { source.clone() } else { narrow(&source, sites) };
        if wants_tabs(&next) {
            let mut permissions = next["permissions"].as_array().cloned().unwrap_or_default();
            permissions.push(json!("tabs"));
            next["permissions"] = json!(permissions);
        }
        // Kuncinya hanya diketahui extension itu, jadi situs web tidak bisa meminta panel atas namanya.
        let key = random_hex(16);
        self.set(id, "sideKey", json!(key));
        bridge(&dir, &mut next, &key).and_then(|_| write_json(&dir.join(ORIGINAL), &source)).and_then(|_| write_json(&dir.join("manifest.json"), &next)).is_ok()
    }

    /// Extension yang dipasang sebelum ada panel samping disesuaikan sekali.
    pub fn upgrade(&mut self) {
        for item in self.items.clone() {
            let id = text(&item, "id");
            let old = manifest(&self.path(id)).is_some_and(|m| wants_side(&m) && !text(&m["background"], "service_worker").is_empty() && !text(&m["background"], "service_worker").ends_with(BACKGROUND));
            let sites: Vec<String> = strings(&item["sites"]).map(str::to_string).collect();
            // Izin tab cukup dibaca ulang saat mesin web menyala; memuat ulang akan menghapus data extension.
            let tabs = item["deleted"] != true && manifest(&self.path(id)).is_some_and(|now| { let source = original(&self.path(id)).unwrap_or_else(|| now.clone()); wants_tabs(&now) && wants_tabs(&if sites.is_empty() { source } else { narrow(&source, &sites) }) });
            if (old || tabs) && self.rewrite(id, &sites) && old {
                self.set(id, "reload", json!(true));
            }
        }
    }

    pub fn set(&mut self, id: &str, key: &str, value: Value) -> bool {
        let Some(item) = self.items.iter_mut().find(|item| item["id"] == id) else { return false };
        item[key] = value;
        self.save();
        true
    }

    /// Berkas dihapus setelah mesin web melepas extension-nya.
    pub fn purge(&mut self, id: &str) {
        self.items.retain(|item| item["id"] != id);
        self.save();
        let _ = fs::remove_dir_all(self.path(id));
    }
}

/// Unduh paket dari Chrome Web Store. Dipanggil dari thread lain karena menunggu jaringan.
pub fn download(id: &str, chromium: &str, target: &Path) -> Result<(), String> {
    let url = format!("https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx2,crx3&prodversion={chromium}&x=id%3D{id}%26installsource%3Dondemand%26uc");
    unsafe { windows::Win32::System::Com::Urlmon::URLDownloadToFileW(None, &HSTRING::from(url), &HSTRING::from(target.as_os_str()), 0, None) }.map_err(|e| e.message().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn pasang_crx_dan_tolak_zip_slip() {
        let mut zip = zip::ZipWriter::new(Cursor::new(vec![]));
        let options = zip::write::SimpleFileOptions::default();
        for (name, body) in [("manifest.json", r#"{"name":"__MSG_n__","version":"1.2","default_locale":"en","action":{"default_popup":"p.html"}}"#), ("_locales/en/messages.json", r#"{"N":{"message":"Uji"}}"#), ("_metadata/x", "x"), ("../../lolos.txt", "x")] {
            zip.start_file(name, options).unwrap();
            zip.write_all(body.as_bytes()).unwrap();
        }
        let zip = zip.finish().unwrap().into_inner();
        let mut crx = b"Cr24".to_vec();
        crx.extend(3u32.to_le_bytes());
        crx.extend(5u32.to_le_bytes());
        crx.extend(b"kepal");
        crx.extend(&zip);

        let base = std::env::temp_dir().join(format!("pufu-ext-{}", random_hex(4)));
        fs::create_dir_all(&base).unwrap();
        fs::write(base.join("a.crx"), crx).unwrap();
        let mut extensions = Extensions::new(base.join("a/b"));
        let result = extensions.install_package(&base.join("a.crx"));
        assert_eq!((text(&result, "name"), extensions.items.len()), ("Uji", 1));
        assert_eq!(text(&extensions.list()[0], "popup"), "p.html");
        let dir = extensions.path(text(&result, "id"));
        assert!(!dir.join("_metadata").exists() && !base.join("a/lolos.txt").exists() && !base.join("lolos.txt").exists());
        let id = text(&result, "id").to_string();
        fs::write(dir.join("manifest.json"), r#"{"name":"Uji","version":"1","permissions":["tabs","<all_urls>"],"content_scripts":[{"matches":["https://*/*"],"js":["a.js"]},{"matches":["https://x.id/*"],"js":["b.js"]}]}"#).unwrap();
        assert!(extensions.limit(&id, &json!(["Contoh.com", "jahat/*", "satu"])));
        let limited = manifest(&dir).unwrap();
        assert_eq!((limited["permissions"].clone(), limited["content_scripts"][0]["matches"].clone(), limited["content_scripts"][1]["matches"].clone()), (json!(["tabs", "*://*.contoh.com/*"]), json!(["*://*.contoh.com/*"]), json!(["https://x.id/*"])));
        assert_eq!(extensions.list()[0]["access"]["all"], true);
        assert!(extensions.limit(&id, &json!([])) && manifest(&dir).unwrap()["permissions"][1] == "<all_urls>");
        fs::write(base.join("rusak.crx"), b"Cr24\x03\0\0\0\xff\xff\xff\xff").unwrap();
        assert!(extensions.install_package(&base.join("rusak.crx"))["error"].is_string());
        fs::write(dir.join(ORIGINAL), r#"{"name":"Uji","version":"1","permissions":["storage"],"content_scripts":[{"matches":["http://*/*"],"js":["a.js"]}]}"#).unwrap();
        let tabs = |extensions: &mut Extensions, sites: Value| { assert!(extensions.limit(&id, &sites)); strings(&manifest(&dir).unwrap()["permissions"]).any(|p| p == "tabs") };
        assert!(tabs(&mut extensions, json!([])) && !tabs(&mut extensions, json!(["contoh.com"])));
        assert_eq!(store_id("https://chromewebstore.google.com/detail/ublock/ddkjiahejlhfcafbddmgiahcphecmpfh?hl=id"), Some("ddkjiahejlhfcafbddmgiahcphecmpfh"));
        fs::remove_dir_all(base).unwrap();
    }
}
