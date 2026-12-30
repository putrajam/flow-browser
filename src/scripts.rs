//! Skrip pengguna (.user.js), format yang sama dengan Tampermonkey. Mesin WebView2 tidak memberi izin `userScripts`
//! kepada extension, jadi Pufutara menjalankannya sendiri. Skrip ber-GM hidup di dunia JavaScript terpisah,
//! dan setiap permintaannya diperiksa di sini.
use crate::{net, util::{random_hex, read_json, text, write_json}};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};

const RUNTIME: &str = include_str!("gm.js");
const MAX_CODE: usize = 4 * 1024 * 1024;
const MAX_VALUES: usize = 5 * 1024 * 1024;

pub struct Scripts {
    dir: PathBuf,
    pub items: Vec<Value>,
}

fn list<'a>(item: &'a Value, key: &str) -> Vec<&'a str> {
    item[key].as_array().into_iter().flatten().filter_map(Value::as_str).collect()
}

/// Baca blok ==UserScript==. None kalau bukan skrip pengguna.
pub fn parse(code: &str) -> Option<Value> {
    let block = code.split_once("==UserScript==")?.1.split_once("==/UserScript==")?.0;
    let mut meta = json!({"name": "", "version": "", "description": "", "match": [], "include": [], "exclude": [], "require": [], "grant": [], "connect": [], "runAt": "document-idle", "noframes": false});
    for line in block.lines() {
        let Some(line) = line.trim().strip_prefix("//").map(str::trim).and_then(|l| l.strip_prefix('@')) else { continue };
        let (key, value) = line.split_once(char::is_whitespace).map_or((line, ""), |(k, v)| (k, v.trim()));
        match key {
            "name" | "version" | "description" => meta[key] = json!(value.chars().take(200).collect::<String>()),
            "run-at" => meta["runAt"] = json!(value),
            "noframes" => meta["noframes"] = json!(true),
            "exclude-match" => meta["exclude"].as_array_mut()?.push(json!(value)),
            "match" | "include" | "exclude" | "require" | "grant" | "connect" if !value.is_empty() => meta[key].as_array_mut()?.push(json!(value)),
            _ => {}
        }
    }
    (!text(&meta, "name").is_empty()).then_some(meta)
}

fn has_grant(item: &Value, name: &str) -> bool {
    list(item, "grant").iter().any(|g| g.replace('.', "_").eq_ignore_ascii_case(name))
}

/// Tanpa GM, skrip jalan di dunia halaman, sama seperti `@grant none` di Tampermonkey.
fn isolated(item: &Value) -> bool {
    list(item, "grant").iter().any(|g| g.starts_with("GM"))
}

pub fn connects(item: &Value, page_host: &str, host: &str) -> bool {
    host == page_host || list(item, "connect").iter().chain(&list(item, "allowed")).any(|c| {
        let c = c.to_ascii_lowercase();
        c == "*" || (c == "self" && host == page_host) || host == c || host.ends_with(&format!(".{c}"))
    })
}

impl Scripts {
    pub fn new(dir: PathBuf) -> Self {
        let items = match read_json(&dir.join("index.json")) { Some(Value::Array(items)) => items, _ => vec![] };
        Self { dir, items }
    }

    fn save(&self) {
        let _ = write_json(&self.dir.join("index.json"), &json!(self.items));
    }

    pub fn find(&self, id: &str) -> Option<&Value> {
        self.items.iter().find(|item| item["id"] == id)
    }

    pub fn code(&self, id: &str) -> String {
        self.find(id).and_then(|_| fs::read_to_string(self.dir.join(format!("{id}.user.js"))).ok()).unwrap_or_default()
    }

    /// Pasang baru, atau ganti isi skrip `id`. `libraries` adalah isi semua @require yang sudah diunduh.
    pub fn put(&mut self, id: &str, code: &str, libraries: &str, source: &str) -> Value {
        let Some(mut item) = parse(code) else { return json!({"error": "Ini bukan skrip pengguna: blok ==UserScript== dan @name tidak ada."}) };
        let old = self.items.iter().position(|i| i["id"] == id);
        let id = old.map_or_else(|| random_hex(6), |_| id.to_string());
        let write = |name: String, body: &str| fs::create_dir_all(&self.dir).and_then(|_| fs::write(self.dir.join(name), body));
        if write(format!("{id}.user.js"), code).and_then(|_| write(format!("{id}.lib.js"), libraries)).is_err() {
            return json!({"error": "Skrip tidak bisa disimpan."});
        }
        item["id"] = json!(id);
        item["source"] = json!(source);
        item["enabled"] = old.map_or(json!(true), |i| self.items[i]["enabled"].clone());
        item["allowed"] = old.map_or(json!([]), |i| self.items[i]["allowed"].clone());
        let name = item["name"].clone();
        match old { Some(i) => self.items[i] = item, None => self.items.push(item) }
        self.save();
        json!({"ok": true, "id": id, "name": name})
    }

    pub fn set(&mut self, id: &str, key: &str, value: Value) -> bool {
        let Some(item) = self.items.iter_mut().find(|item| item["id"] == id) else { return false };
        item[key] = value;
        self.save();
        true
    }

    pub fn allow(&mut self, id: &str, host: &str) {
        if let Some(mut allowed) = self.find(id).map(|item| item["allowed"].as_array().cloned().unwrap_or_default()) {
            allowed.push(json!(host));
            self.set(id, "allowed", json!(allowed));
        }
    }

    pub fn remove(&mut self, id: &str) -> bool {
        if self.find(id).is_none() {
            return false;
        }
        for kind in ["user.js", "lib.js", "json"] {
            let _ = fs::remove_file(self.dir.join(format!("{id}.{kind}")));
        }
        self.items.retain(|item| item["id"] != id);
        self.save();
        true
    }

    pub fn values(&self, id: &str) -> Value {
        read_json(&self.dir.join(format!("{id}.json"))).filter(Value::is_object).unwrap_or(json!({}))
    }

    /// Simpan (atau hapus kalau None) satu nilai milik skrip.
    pub fn set_value(&self, id: &str, key: &str, value: Option<Value>) {
        if !self.find(id).is_some_and(|item| has_grant(item, "GM_setValue") || has_grant(item, "GM_deleteValue")) {
            return;
        }
        let mut values = self.values(id);
        match value { Some(value) => values[key] = value, None => { values.as_object_mut().unwrap().shift_remove(key); } }
        if values.to_string().len() <= MAX_VALUES {
            let _ = write_json(&self.dir.join(format!("{id}.json")), &values);
        }
    }

    pub fn may_fetch(&self, id: &str) -> bool {
        self.find(id).is_some_and(|item| has_grant(item, "GM_xmlhttpRequest"))
    }

    /// (id, dunia terpisah, isi) untuk setiap skrip yang aktif.
    pub fn sources(&self) -> Vec<(String, bool, String)> {
        self.items.iter().filter(|item| item["enabled"] == true).map(|item| {
            let id = text(item, "id");
            let library = fs::read_to_string(self.dir.join(format!("{id}.lib.js"))).unwrap_or_default();
            let split = isolated(item);
            (id.to_string(), split, format!("{RUNTIME}({item},function(GM,GM_info,GM_addStyle,GM_getValue,GM_setValue,GM_deleteValue,GM_listValues,GM_xmlhttpRequest,GM_openInTab,GM_setClipboard,GM_notification,GM_registerMenuCommand,GM_log,unsafeWindow){{\n{library}\n{}\n}});", self.code(id)))
        }).collect()
    }
}

/// Unduh skrip dan semua @require. Dipanggil dari thread lain.
pub fn download(url: &str) -> Result<(String, String), String> {
    let code = String::from_utf8(net::get(url, MAX_CODE)?).map_err(|_| "isi skrip bukan teks")?;
    let libraries = requires(&code)?;
    Ok((code, libraries))
}

pub fn requires(code: &str) -> Result<String, String> {
    let meta = parse(code).ok_or("Ini bukan skrip pengguna: blok ==UserScript== dan @name tidak ada.")?;
    list(&meta, "require").iter().map(|url| net::get(url, MAX_CODE).map(|body| String::from_utf8_lossy(&body).into_owned()).map_err(|e| format!("Pustaka {url} gagal diunduh: {e}"))).collect::<Result<Vec<_>, _>>().map(|all| all.join("\n;\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skrip_dibaca_dan_izinnya_dijaga() {
        let code = "// ==UserScript==\n// @name  Uji\n// @match https://a.id/*\n// @grant GM.setValue\n// @grant GM_xmlhttpRequest\n// @connect api.b.id\n// @noframes\n// ==/UserScript==\nx()";
        let dir = std::env::temp_dir().join(format!("pufu-skrip-{}", random_hex(4)));
        let mut scripts = Scripts::new(dir.clone());
        assert!(scripts.put("", "alert(1)", "", "")["error"].is_string());
        let id = text(&scripts.put("", code, "", ""), "id").to_string();
        let item = scripts.find(&id).unwrap().clone();
        assert!(isolated(&item) && item["noframes"] == true && scripts.may_fetch(&id));
        assert!(connects(&item, "a.id", "api.b.id") && connects(&item, "a.id", "a.id") && connects(&item, "a.id", "x.api.b.id"));
        assert!(!connects(&item, "a.id", "b.id") && !connects(&item, "a.id", "jahatapi.b.id"));
        scripts.set_value(&id, "k", Some(json!(1)));
        scripts.allow(&id, "c.id");
        let mut again = Scripts::new(dir.clone());
        assert_eq!(again.values(&id)["k"], 1);
        assert!(connects(again.find(&id).unwrap(), "a.id", "c.id"));
        // Memperbarui isi tidak menghapus nilai dan izin yang sudah ada.
        assert_eq!(text(&again.put(&id, code, "", ""), "id"), id);
        assert!(connects(again.find(&id).unwrap(), "a.id", "c.id") && again.remove(&id) && again.items.is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
