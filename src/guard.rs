//! Kunci profil, kunci situs, dan mode fokus. Satu kata sandi kunci per profil.
//! Ini menahan orang yang memakai browser ini, bukan mengenkripsi folder profilnya; sandi tetap dijaga brankas.
use crate::{adblock::listed, util::{now_ms, random_hex, read_json, text, to_hex, write_json}, vault::derive};
use serde_json::{json, Value};
use std::{collections::HashSet, path::PathBuf};

const MIN_PASSWORD: usize = 4;
const FREE_TRIES: u64 = 5;

pub struct Guard {
    path: PathBuf,
    saved: Value,
    /// Profil sedang terkunci: halaman web disembunyikan dan UI hanya boleh memakai `allowed`.
    pub locked: bool,
    /// Situs terkunci yang sudah dibuka dengan sandi, sampai browser ditutup atau dikunci lagi.
    opened: HashSet<String>,
    /// Situs yang diblokir pengguna dari tombol Alat. Disimpan di pengaturan.
    pub blocked: Vec<String>,
}

fn host(url: &str) -> Option<String> {
    let parsed = url::Url::parse(url.trim().trim_start_matches("view-source:")).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return None;
    }
    Some(parsed.host_str()?.trim_end_matches('.').to_string())
}

/// "https://www.Contoh.com/a" dan "contoh.com" menjadi aturan yang sama.
fn clean(site: &str) -> Option<String> {
    let site = site.trim();
    let found = host(site).or_else(|| host(&format!("https://{site}")))?;
    let found = found.strip_prefix("www.").unwrap_or(&found).to_string();
    (found.contains('.') || found == "localhost").then_some(found)
}

pub fn clean_all(value: &Value) -> Vec<String> {
    let mut seen = HashSet::new();
    value.as_array().into_iter().flatten().filter_map(Value::as_str).filter_map(clean).filter(|site| seen.insert(site.clone())).collect()
}

fn rules(value: &Value) -> impl Iterator<Item = &str> {
    value.as_array().into_iter().flatten().filter_map(Value::as_str)
}

impl Guard {
    pub fn new(path: PathBuf) -> Self {
        let saved = read_json(&path).filter(Value::is_object).unwrap_or(json!({}));
        let mut this = Self { path, saved, locked: false, opened: HashSet::new(), blocked: vec![] };
        this.locked = this.exists() && this.saved["profile"] == true;
        this
    }

    fn save(&self) -> bool {
        write_json(&self.path, &self.saved).is_ok()
    }

    pub fn exists(&self) -> bool {
        !text(&self.saved, "hash").is_empty()
    }

    fn focusing(&self) -> bool {
        self.saved["focus"]["until"].as_u64().unwrap_or(0) > now_ms()
    }

    fn wait(&self) -> u64 {
        self.saved["wait"].as_u64().unwrap_or(0).saturating_sub(now_ms()).div_ceil(1000)
    }

    pub fn status(&self) -> Value {
        json!({
            "exists": self.exists(), "locked": self.locked, "profile": self.saved["profile"] == true, "idle": self.saved["idle"].as_u64().unwrap_or(0),
            "sites": clean_all(&self.saved["sites"]), "wait": self.wait(), "focus": if self.focusing() { self.saved["focus"].clone() } else { Value::Null }
        })
    }

    /// Yang masih boleh dipanggil UI saat profil terkunci.
    pub fn allowed(method: &str) -> bool {
        matches!(method, "layout" | "session.save" | "history.add" | "profiles.list" | "profiles.open" | "lock.status" | "lock.unlock"
            | "window.minimize" | "window.toggleMaximize" | "window.getState" | "window.resize" | "window.close" | "window.takeLinks" | "agent.reply"
            | "tab:create" | "tab:close" | "tab:load" | "tab:mute" | "tab:zoom" | "tab:suspend" | "tab:home-profile")
    }

    /// Salah lima kali: tunggu 30 detik, lalu dua kali lipat tiap salah lagi. Disimpan, jadi buka ulang tidak menghapusnya.
    fn check(&mut self, password: &str) -> bool {
        if self.wait() > 0 {
            return false;
        }
        let ok = derive(password, text(&self.saved, "salt")).is_some_and(|key| to_hex(&key) == text(&self.saved, "hash"));
        let fails = if ok { 0 } else { self.saved["fails"].as_u64().unwrap_or(0) + 1 };
        if self.saved["fails"].as_u64().unwrap_or(0) != fails {
            self.saved["fails"] = json!(fails);
            self.saved["wait"] = json!(if fails >= FREE_TRIES { now_ms() + (30_000 << (fails - FREE_TRIES).min(5)) } else { 0 });
            self.save();
        }
        ok
    }

    fn answer(&self, ok: bool) -> Value {
        json!({"ok": ok, "wait": self.wait()})
    }

    fn set_password(&mut self, password: &str) -> bool {
        let salt = random_hex(16);
        let Some(key) = derive(password, &salt).filter(|_| password.chars().count() >= MIN_PASSWORD) else { return false };
        self.saved["salt"] = json!(salt);
        self.saved["hash"] = json!(to_hex(&key));
        self.save()
    }

    pub fn setup(&mut self, password: &str) -> Value {
        let ok = !self.exists() && self.set_password(password);
        self.answer(ok)
    }

    pub fn change(&mut self, old: &str, next: &str) -> Value {
        let ok = self.exists() && self.check(old) && self.set_password(next);
        self.answer(ok)
    }

    pub fn unlock(&mut self, password: &str) -> Value {
        if self.check(password) {
            self.locked = false;
        }
        self.answer(!self.locked)
    }

    /// Kunci lagi semuanya. Mengembalikan true kalau ada yang bisa dikunci.
    pub fn lock(&mut self) -> bool {
        self.opened.clear();
        self.locked = self.exists() && self.saved["profile"] == true;
        self.locked || (self.exists() && rules(&self.saved["sites"]).next().is_some())
    }

    pub fn idle_ms(&self) -> Option<u64> {
        (!self.locked && self.exists() && self.saved["profile"] == true).then(|| self.saved["idle"].as_u64().unwrap_or(0) * 60_000).filter(|ms| *ms > 0)
    }

    /// Menambah kunci bebas, melonggarkannya butuh kata sandi.
    pub fn configure(&mut self, patch: &Value, password: &str) -> Value {
        if !self.exists() || self.locked {
            return self.answer(false);
        }
        let sites = patch["sites"].is_array().then(|| clean_all(&patch["sites"]));
        let idle = |value: &Value| value.as_u64().filter(|minutes| *minutes > 0).unwrap_or(u64::MAX);
        let looser = patch["remove"] == true
            || (patch["profile"] == false && self.saved["profile"] == true)
            || (patch["idle"].is_u64() && self.saved["profile"] == true && idle(&patch["idle"]) > idle(&self.saved["idle"]))
            || sites.as_ref().is_some_and(|sites| rules(&self.saved["sites"]).any(|old| !sites.iter().any(|site| site == old)));
        if looser && !self.check(password) {
            return self.answer(false);
        }
        if patch["remove"] == true {
            self.saved = json!({"focus": self.saved["focus"]});
            self.opened.clear();
        } else {
            if patch["profile"].is_boolean() {
                self.saved["profile"] = patch["profile"].clone();
            }
            if patch["idle"].is_u64() {
                self.saved["idle"] = patch["idle"].clone();
            }
            if let Some(sites) = sites {
                self.opened.retain(|site| sites.contains(site));
                self.saved["sites"] = json!(sites);
            }
        }
        let ok = self.save();
        self.answer(ok)
    }

    /// Alasan alamat ini ditahan, atau None kalau boleh dibuka.
    pub fn gate(&self, url: &str) -> Option<&'static str> {
        // Beranda Pufutara sendiri tidak ikut tertahan oleh aturan "localhost".
        let host = host(url).filter(|host| host != "pufu.localhost")?;
        if listed(&host, |part| self.blocked.iter().any(|site| site == part)) {
            return Some("block");
        }
        if self.focusing() && listed(&host, |part| rules(&self.saved["focus"]["sites"]).any(|site| site == part)) {
            return Some("focus");
        }
        (self.exists() && listed(&host, |part| !self.opened.contains(part) && rules(&self.saved["sites"]).any(|site| site == part))).then_some("site")
    }

    pub fn open_site(&mut self, url: &str, password: &str) -> Value {
        let ok = self.check(password);
        if let (true, Some(host)) = (ok, host(url)) {
            let hits: Vec<String> = rules(&self.saved["sites"]).filter(|site| listed(&host, |part| part == *site)).map(str::to_string).collect();
            self.opened.extend(hits);
        }
        self.answer(ok)
    }

    /// Sesi ketat yang sedang berjalan tidak bisa diganti atau dihentikan.
    pub fn focus(&mut self, minutes: u64, strict: bool, sites: &Value) -> bool {
        let sites = clean_all(sites);
        if (self.focusing() && self.saved["focus"]["strict"] == true) || sites.is_empty() {
            return false;
        }
        self.saved["focus"] = json!({"until": now_ms() + minutes.clamp(1, 480) * 60_000, "strict": strict, "sites": sites});
        self.save()
    }

    pub fn stop_focus(&mut self) -> bool {
        if self.focusing() && self.saved["focus"]["strict"] == true {
            return false;
        }
        self.saved["focus"] = Value::Null;
        self.save()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn guard() -> Guard {
        Guard::new(std::env::temp_dir().join(format!("pufu-kunci-{}.json", random_hex(4))))
    }

    #[test]
    fn profil_dan_situs_terkunci() {
        let mut guard = guard();
        assert!(!guard.locked && guard.setup("123")["ok"] == false && guard.setup("1234")["ok"] == true);
        assert!(guard.setup("baru lagi")["ok"] == false);
        assert!(guard.configure(&json!({"profile": true, "idle": 5, "sites": ["https://www.Contoh.com/a", "contoh.com", "bukan situs"]}), "")["ok"] == true);
        assert_eq!(guard.status()["sites"], json!(["contoh.com"]));

        for url in ["https://contoh.com/", "http://m.contoh.com/x", "https://contoh.com./", "view-source:https://contoh.com/"] {
            assert_eq!(guard.gate(url), Some("site"), "{url}");
        }
        assert!(guard.gate("https://bukancontoh.com/").is_none() && guard.gate("https://contoh.com.jahat.id/").is_none() && guard.gate("http://pufu.localhost/home.html").is_none());

        assert!(guard.configure(&json!({"sites": ["contoh.com", "localhost"]}), "")["ok"] == true);
        assert!(guard.gate("http://pufu.localhost/home.html").is_none() && guard.gate("http://localhost:3000/").is_some());

        // Melonggarkan butuh sandi, menambah tidak.
        for patch in [json!({"profile": false}), json!({"idle": 0}), json!({"idle": 30}), json!({"sites": []}), json!({"remove": true})] {
            guard.saved["fails"] = json!(0);
            assert!(guard.configure(&patch, "salah")["ok"] == false, "{patch}");
        }
        assert!(guard.configure(&json!({"sites": ["contoh.com", "localhost", "lain.id"], "idle": 1}), "")["ok"] == true);

        assert!(guard.open_site("https://m.contoh.com/", "salah")["ok"] == false && guard.gate("https://contoh.com/").is_some());
        assert!(guard.open_site("https://m.contoh.com/", "1234")["ok"] == true);
        assert!(guard.gate("https://contoh.com/").is_none() && guard.gate("https://lain.id/").is_some());

        let mut again = Guard::new(guard.path.clone());
        assert!(again.locked && again.gate("https://contoh.com/").is_some());
        assert!(again.configure(&json!({"profile": false}), "1234")["ok"] == false);
        assert!(again.unlock("salah")["ok"] == false && again.unlock("1234")["ok"] == true && again.lock() && again.locked);
        std::fs::remove_file(guard.path).unwrap();
    }

    #[test]
    fn tebakan_dibatasi() {
        let mut guard = guard();
        guard.setup("1234");
        for _ in 0..FREE_TRIES {
            guard.unlock("salah");
            guard.check("salah");
        }
        assert!(guard.wait() > 0 && !guard.check("1234"));
        assert!(!Guard::new(guard.path.clone()).check("1234"));
        guard.saved["wait"] = json!(0);
        assert!(guard.check("1234") && guard.saved["fails"] == 0);
        std::fs::remove_file(guard.path).unwrap();
    }

    #[test]
    fn fokus_menahan_sampai_habis() {
        let mut guard = guard();
        assert!(!guard.focus(25, false, &json!([])) && guard.focus(25, false, &json!(["youtube.com"])));
        assert_eq!((guard.gate("https://m.youtube.com/"), guard.gate("https://id.wikipedia.org/")), (Some("focus"), None));
        guard.blocked = clean_all(&json!(["https://www.iklan.id/x"]));
        assert_eq!((guard.gate("https://m.iklan.id/"), guard.gate("https://bukaniklan.id/")), (Some("block"), None));
        assert!(guard.stop_focus() && guard.gate("https://youtube.com/").is_none());
        assert!(guard.focus(25, true, &json!(["youtube.com"])) && !guard.stop_focus() && !guard.focus(1, false, &json!(["a.id"])));
        let mut again = Guard::new(guard.path.clone());
        assert_eq!(again.gate("https://youtube.com/"), Some("focus"));
        again.saved["focus"]["until"] = json!(now_ms() - 1);
        assert!(again.gate("https://youtube.com/").is_none() && again.status()["focus"].is_null());
        std::fs::remove_file(guard.path).unwrap();
    }
}
