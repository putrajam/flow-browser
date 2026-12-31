//! Pengaturan, bookmark, riwayat, dan sesi. Format berkasnya sama dengan versi 2.x.
use crate::util::{is_http, now_ms, random_hex, read_json, text, write_json};
use serde_json::{json, Map, Value};
use std::path::PathBuf;

pub const HISTORY_LIMIT: usize = 5000;

pub struct Store {
    dir: PathBuf,
    pub settings: Value,
    pub bookmarks: Vec<Value>,
    pub history: Vec<Value>,
}

fn defaults() -> Value {
    json!({
        "language": "", "translateTo": "", "theme": "system", "accent": "", "tint": "", "radius": "bulat", "density": "lega", "font": "inter", "uiScale": 100,
        "tabPosition": "atas", "tabWidth": 190, "sideWidth": 210, "sideAuto": true, "bookmarkBarVisible": true, "bookmarkIconsOnly": false,
        "showHome": false, "showProfile": false, "showLogins": true, "showDownloads": true, "showName": false, "showMemory": false, "showExtensions": true, "showVideo": true, "showReload": true, "showForward": true, "showStar": true, "showTranslate": true, "showSplit": true, "showTools": true, "addressStyle": "sorot",
        "tabShape": "kapsul", "newTabPlace": "akhir", "addressAlign": "tengah", "tabClose": "sentuh",
        "searchEngine": "google", "customSearch": "", "suggestEngine": "", "suggestHistory": true, "suggestBookmarks": true, "suggestTabs": true, "autofill": true, "askDefault": true, "askDefaultAfter": 0, "showTabList": true, "homepage": "", "searchSuggest": true, "seenVersion": "", "bangs": true, "customBangs": [], "aiProvider": "gemini", "customAi": "",
        "homeGreeting": "", "homeClock": true, "homeClock24": true, "homeNote": true, "homeSites": true, "homeTitle": true,
        "homeBackground": "tegel", "homeDim": 30, "homeLayout": "tengah", "homeApps": "google", "homeStamp": 0, "homeRecent": true, "homeIconSize": "sedang", "homeSearchShape": "bulat",
        "restoreMode": "tanya", "sleepMinutes": 5, "sleepMinimized": true, "saveMemory": true, "saveDisk": false, "useGpu": true, "forceDark": false, "defaultZoom": 1.0, "zoomLevels": {},
        "adblockEnabled": true, "filterLists": true, "adblockAllow": [], "adblockExtra": [], "blockedSites": [],
        "focusMinutes": 25, "focusStrict": false, "focusSites": ["youtube.com", "instagram.com", "tiktok.com", "facebook.com", "x.com", "reddit.com", "netflix.com"],
        "shortcuts": {}, "windMinutes": 10, "agentAccess": false, "memoryLimit": 0, "keepAwake": [], "stopAutoplay": false, "dnsServer": "", "dnsStrict": false, "downloadLanes": 8, "downloadDirectory": "", "askWhereToSave": false, "autoUpdate": true
    })
}

impl Store {
    pub fn new(dir: PathBuf) -> Self {
        let list = |name: &str| match read_json(&dir.join(name)) {
            Some(Value::Array(items)) => items,
            _ => vec![],
        };
        let mut settings = defaults();
        if let Some(Value::Object(saved)) = read_json(&dir.join("settings.json")) {
            // Pengaturan 2.x hanya punya ya/tidak untuk pemulihan tab.
            if saved.get("restoreMode").is_none() && saved.get("restoreSession") == Some(&json!(false)) {
                settings["restoreMode"] = json!("jangan");
            }
            // Beranda sampai 3.0 belum punya pola tegel; latar polos bawaannya diganti, pilihan lain dibiarkan.
            // Versi 2.x menyimpan homepage "pufutara" untuk beranda bawaan.
            merge(&mut settings, &saved);
            if saved.get("homeLayout").is_none() && settings["homeBackground"] == "polos" {
                settings["homeBackground"] = json!("tegel");
            }
            // Bawaan baru di 3.4: beranda di tengah, tanpa tombol beranda. Berlaku sekali, setelah itu pilihan pengguna dihormati.
            if saved.get("homeApps").is_none() {
                settings["homeLayout"] = json!("tengah");
                settings["showHome"] = json!(false);
            }
            // Bawaan baru setelah 3.4: tombol tutup tab muncul saat disentuh. Berlaku sekali, sama seperti di atas.
            if saved.get("showProfile").is_none() {
                settings["tabClose"] = json!("sentuh");
            }
            // Bawaan baru di 3.7: alamat di tengah. Berlaku sekali, sama seperti di atas.
            if saved.get("filterLists").is_none() {
                settings["addressAlign"] = json!("tengah");
            }
            // Bawaan baru di 3.10: tab tidur setelah 5 menit, bukan 30; mode Hemat 1 menit, bukan 5. Berlaku sekali, sama seperti di atas.
            if saved.get("sleepMinimized").is_none() {
                match settings["sleepMinutes"].as_u64() {
                    Some(30) => settings["sleepMinutes"] = json!(5),
                    Some(5) if settings["memoryLimit"] == 1024 => settings["sleepMinutes"] = json!(1),
                    _ => {}
                }
            }
            // Sampai 3.3 hanya ada satu alamat pencari sendiri; sekarang menjadi satu dari daftar mesin pencari sendiri.
            if settings["searchEngine"] == "custom" {
                let url = text(&settings, "customSearch").to_string();
                let key = (1..).map(|n| if n == 1 { "cari".to_string() } else { format!("cari{n}") }).find(|key| !settings["customBangs"].as_array().into_iter().flatten().any(|bang| bang["key"] == key.as_str())).unwrap_or_default();
                let host = url::Url::parse(&url.replace("%s", "")).ok().and_then(|u| u.host_str().map(|host| host.trim_start_matches("www.").to_string()));
                settings["searchEngine"] = json!("google");
                if let (Some(host), true, Some(list)) = (host, url.contains("%s"), settings["customBangs"].as_array_mut()) {
                    list.push(json!({"key": key, "name": host, "url": url}));
                    settings["searchEngine"] = json!(format!("bang:{key}"));
                }
                settings["customSearch"] = json!("");
            }
            if settings["homepage"] == "pufutara" {
                settings["homepage"] = json!("");
            }
        }
        Self { bookmarks: list("bookmarks.json"), history: list("history.json"), settings, dir }
    }

    fn save(&self, name: &str, value: &Value) {
        let _ = write_json(&self.dir.join(name), value);
    }

    pub fn set_settings(&mut self, patch: &Value) {
        if let Value::Object(patch) = patch {
            merge(&mut self.settings, patch);
            self.save("settings.json", &self.settings);
        }
    }

    pub fn add_bookmark(&mut self, payload: &Value) {
        let url = text(payload, "url").trim().to_string();
        if url.is_empty() {
            return;
        }
        let title = text(payload, "title").to_string();
        if let Some(existing) = self.bookmarks.iter_mut().find(|item| item["url"] == url.as_str()) {
            if !title.is_empty() {
                existing["title"] = json!(title);
            }
        } else {
            let title = if title.is_empty() { url.clone() } else { title };
            self.bookmarks.insert(0, json!({"id": format!("bm_{}", random_hex(6)), "url": url, "title": title, "folder": text(payload, "folder"), "createdAt": now_ms()}));
        }
        self.save_bookmarks();
    }

    /// Tambahkan bookmark dari browser lama. Alamat yang sudah ada dilewati. Mengembalikan jumlah yang masuk.
    pub fn import_bookmarks(&mut self, items: &Value) -> usize {
        let mut known: std::collections::HashSet<String> = self.bookmarks.iter().map(|item| text(item, "url").to_string()).collect();
        let before = self.bookmarks.len();
        for item in items.as_array().into_iter().flatten() {
            let url = text(item, "url");
            if is_http(url) && known.insert(url.to_string()) {
                let title = if text(item, "title").is_empty() { url } else { text(item, "title") };
                self.bookmarks.push(json!({"id": format!("bm_{}", random_hex(6)), "url": url, "title": title, "folder": text(item, "folder"), "createdAt": now_ms()}));
            }
        }
        self.save_bookmarks();
        self.bookmarks.len() - before
    }

    /// Urutkan menurut daftar id. Yang tidak disebut tetap ada di akhir.
    pub fn order_bookmarks(&mut self, ids: &Value) {
        let place: std::collections::HashMap<&str, usize> = ids.as_array().into_iter().flatten().filter_map(Value::as_str).enumerate().map(|(at, id)| (id, at)).collect();
        self.bookmarks.sort_by_key(|item| place.get(text(item, "id")).copied().unwrap_or(usize::MAX));
        self.save_bookmarks();
    }

    pub fn save_bookmarks(&self) {
        self.save("bookmarks.json", &json!(self.bookmarks));
    }

    pub fn add_history(&mut self, payload: &Value) {
        let url = text(payload, "url").trim().to_string();
        if !is_http(&url) {
            return;
        }
        let title = text(payload, "title");
        let entry = match self.history.iter().position(|item| item["url"] == url.as_str()) {
            Some(index) => {
                let mut entry = self.history.remove(index);
                if !title.is_empty() {
                    entry["title"] = json!(title);
                }
                entry["visits"] = json!(entry["visits"].as_u64().unwrap_or(1) + 1);
                entry["time"] = json!(now_ms());
                entry
            }
            None => json!({"id": format!("hs_{}", random_hex(6)), "url": url, "title": if title.is_empty() { url.as_str() } else { title }, "time": now_ms(), "visits": 1}),
        };
        self.history.insert(0, entry);
        self.history.truncate(HISTORY_LIMIT);
        self.save_history();
    }

    pub fn save_history(&self) {
        self.save("history.json", &json!(self.history));
    }

    /// Saran dari bookmark dan riwayat. Awal nama situs paling diutamakan, lalu yang sering dan baru dibuka.
    pub fn suggest(&self, query: &str) -> Vec<Value> {
        let words: Vec<String> = query.to_lowercase().split_whitespace().map(str::to_string).collect();
        let now = now_ms();
        // Kotak kosong dipakai daftar "Sering dibuka" di beranda, yang punya saklarnya sendiri.
        let wanted = |key: &str| words.is_empty() || self.settings[key] != false;
        let mut found: Vec<(f64, &Value, bool)> = self.bookmarks.iter().filter(|_| wanted("suggestBookmarks")).map(|item| (item, true)).chain(self.history.iter().filter(|_| wanted("suggestHistory")).map(|item| (item, false))).filter_map(|(item, saved)| {
            let (url, title) = (text(item, "url").to_lowercase(), text(item, "title").to_lowercase());
            let site = url.split_once("://").map_or(url.as_str(), |(_, rest)| rest).trim_start_matches("www.");
            let mut score = if saved { 2.0 } else { 0.0 };
            for word in &words {
                score += if site.starts_with(word.as_str()) { 8.0 }
                    else if title.split_whitespace().any(|part| part.starts_with(word.as_str())) { 4.0 }
                    else if site.contains(word.as_str()) || title.contains(word.as_str()) { 1.5 }
                    else { return None };
            }
            let days = now.saturating_sub(item["time"].as_u64().unwrap_or(0)) as f64 / 86_400_000.0;
            score += (item["visits"].as_u64().unwrap_or(1) as f64).ln() + 3.0 / (1.0 + days / 3.0);
            Some((score, item, saved))
        }).collect();
        found.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mut seen = std::collections::HashSet::new();
        found.into_iter().filter(|(_, item, _)| seen.insert(text(item, "url").trim_end_matches('/').to_string())).take(6)
            .map(|(_, item, saved)| json!({"url": item["url"], "title": item["title"], "saved": saved, "visits": item["visits"]})).collect()
    }

    pub fn save_session(&self, tabs: &Value) {
        let tabs: Vec<Value> = tabs.as_array().into_iter().flatten().filter(|tab| ["flow://", "pufutara://"].iter().any(|scheme| text(tab, "url").starts_with(scheme)) || is_http(text(tab, "url")) && !text(tab, "url").starts_with("http://pufu.localhost/"))
            .map(|tab| json!({"url": tab["url"], "title": if text(tab, "title").is_empty() { &tab["url"] } else { &tab["title"] }, "pinned": tab["pinned"] == true, "active": tab["active"] == true, "group": tab["group"], "slot": tab["slot"], "agent": tab["agent"] == true}))
            .collect();
        self.save("session.json", &json!({"savedAt": now_ms(), "tabs": tabs}));
    }

    pub fn session(&self) -> Value {
        match read_json(&self.dir.join("session.json")) {
            Some(value) if value["tabs"].is_array() => value,
            _ => json!({"savedAt": 0, "tabs": []}),
        }
    }

    pub fn window(&self) -> Option<Value> {
        read_json(&self.dir.join("window.json"))
    }

    pub fn save_window(&self, value: &Value) {
        self.save("window.json", value);
    }

    pub fn permissions(&self) -> Value {
        read_json(&self.dir.join("permission-preferences.json")).filter(Value::is_object).unwrap_or(json!({}))
    }

    /// Situs yang diizinkan memberi kabar atau memakai kamera dan mikrofon tidak ditidurkan: pesan dan panggilannya bisa terlewat.
    pub fn stays_awake(&self, address: &str) -> bool {
        let Ok(origin) = url::Url::parse(address).map(|u| u.origin().ascii_serialization()) else { return false };
        let saved = self.permissions();
        ["notifications", "camera", "microphone"].iter().any(|name| saved[format!("{origin}|{name}")] == "allow")
    }

    pub fn save_permissions(&self, value: &Value) {
        self.save("permission-preferences.json", value);
    }
}

fn merge(target: &mut Value, patch: &Map<String, Value>) {
    for (key, value) in patch {
        target[key] = value.clone();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn riwayat_dan_bookmark_tidak_ganda() {
        let dir = std::env::temp_dir().join(format!("pufu-store-{}", random_hex(4)));
        let mut store = Store::new(dir.clone());
        for title in ["A", "B"] {
            store.add_history(&json!({"url": "https://a.id/", "title": title}));
            store.add_bookmark(&json!({"url": "https://a.id/", "title": title}));
        }
        store.add_history(&json!({"url": "javascript:alert(1)"}));
        let again = Store::new(dir.clone());
        assert_eq!((again.history.len(), again.bookmarks.len()), (1, 1));
        assert_eq!((again.history[0]["visits"].as_u64(), text(&again.history[0], "title")), (Some(2), "B"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn saran_mengutamakan_awal_nama_situs() {
        let mut store = Store::new(std::env::temp_dir().join(format!("pufu-saran-{}", random_hex(4))));
        let old = json!({"url": "https://blog.id/youtube-tips", "title": "Tips", "time": now_ms(), "visits": 1});
        store.history = vec![old, json!({"url": "https://www.youtube.com/", "title": "Beranda", "time": 0, "visits": 3})];
        store.bookmarks = vec![json!({"url": "https://www.youtube.com", "title": "YouTube"})];
        let urls: Vec<String> = store.suggest("you").iter().map(|i| text(i, "url").to_string()).collect();
        assert_eq!(urls, ["https://www.youtube.com", "https://blog.id/youtube-tips"]);
        store.settings["suggestBookmarks"] = json!(false);
        assert_eq!(store.suggest("youtube.com")[0]["saved"], json!(false));
        store.settings["suggestHistory"] = json!(false);
        assert!(store.suggest("youtube.com").is_empty());
        assert!(store.suggest("youtube zebra").is_empty() && store.suggest("").len() == 2);
    }

    #[test]
    fn pencari_sendiri_pindah_ke_daftar() {
        let dir = std::env::temp_dir().join(format!("pufu-cari-{}", random_hex(4)));
        write_json(&dir.join("settings.json"), &json!({"searchEngine": "custom", "customSearch": "https://www.a.id/?q=%s", "customBangs": [{"key": "cari", "name": "x", "url": "https://x.id/%s"}]})).unwrap();
        let settings = Store::new(dir.clone()).settings;
        assert_eq!((text(&settings, "searchEngine"), &settings["customBangs"][1]), ("bang:cari2", &json!({"key": "cari2", "name": "a.id", "url": "https://www.a.id/?q=%s"})));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn pengaturan_lama_terbaca() {
        let dir = std::env::temp_dir().join(format!("pufu-set-{}", random_hex(4)));
        write_json(&dir.join("settings.json"), &json!({"theme": "light", "homepage": "pufutara", "restoreSession": false})).unwrap();
        let settings = Store::new(dir.clone()).settings;
        assert_eq!((text(&settings, "theme"), text(&settings, "homepage"), text(&settings, "restoreMode")), ("light", "", "jangan"));
        assert_eq!((settings["adblockEnabled"].clone(), text(&settings, "homeBackground")), (json!(true), "tegel"));
        // Waktu tidur bawaan lama dipindah sekali; pilihan sendiri dan yang sudah pernah dipindah dibiarkan.
        for (old, new) in [(json!({"sleepMinutes": 30}), 5), (json!({"sleepMinutes": 5, "memoryLimit": 1024}), 1), (json!({"sleepMinutes": 15}), 15), (json!({"sleepMinutes": 0}), 0), (json!({"sleepMinutes": 30, "sleepMinimized": true}), 30)] {
            write_json(&dir.join("settings.json"), &old).unwrap();
            assert_eq!(Store::new(dir.clone()).settings["sleepMinutes"], new, "{old}");
        }
        let store = Store::new(dir.clone());
        store.save_session(&json!([{"url": "http://pufu.localhost/home.html?p=0"}, {"url": "https://a.id/"}, {"url": "pufutara://settings"}, {"url": "javascript:1"}]));
        assert_eq!(store.session()["tabs"].as_array().map(Vec::len), Some(2));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
