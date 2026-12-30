//! Brankas sandi: AES-256-GCM, kunci dari kata sandi utama lewat scrypt (N=32768, r=8, p=1).
//! Format berkas sama dengan versi 2.x. Kata sandi utama tidak pernah ditulis; lupa berarti isinya hilang.
use crate::util::{from_hex, now_ms, random_hex, read_json, text, to_hex, write_json};
use aes_gcm::{aead::{Aead, KeyInit}, Aes256Gcm, Nonce};
use serde_json::{json, Value};
use std::path::PathBuf;

pub const MIN_MASTER: usize = 8;

pub struct Vault {
    path: PathBuf,
    file: Option<Value>,
    open: Option<([u8; 32], Vec<Value>)>,
}

pub fn derive(master: &str, salt_hex: &str) -> Option<[u8; 32]> {
    let mut key = [0u8; 32];
    let params = scrypt::Params::new(15, 8, 1).ok()?;
    scrypt::scrypt(master.as_bytes(), &from_hex(salt_hex)?, &params, &mut key).ok()?;
    Some(key)
}

fn decrypt(file: &Value, key: &[u8; 32]) -> Option<Vec<Value>> {
    let iv: [u8; 12] = from_hex(text(file, "iv"))?.try_into().ok()?;
    let mut data = from_hex(text(file, "data"))?;
    data.extend(from_hex(text(file, "tag"))?);
    let plain = Aes256Gcm::new(&(*key).into()).decrypt(&Nonce::from(iv), data.as_slice()).ok()?;
    serde_json::from_slice(&plain).ok()
}

fn encrypt(entries: &[Value], key: &[u8; 32], salt: &str) -> Option<Value> {
    let mut iv = [0u8; 12];
    getrandom::fill(&mut iv).ok()?;
    let mut data = Aes256Gcm::new(&(*key).into()).encrypt(&Nonce::from(iv), serde_json::to_vec(entries).ok()?.as_slice()).ok()?;
    let tag = data.split_off(data.len() - 16);
    Some(json!({"v": 1, "salt": salt, "iv": to_hex(&iv), "tag": to_hex(&tag), "data": to_hex(&data)}))
}

/// Host tanpa `www.`; port ikut karena layanan lokal berbeda port adalah situs berbeda.
pub fn host_of(value: &str) -> String {
    let host = match url::Url::parse(value) {
        Ok(url) if url.has_host() => match url.port() {
            Some(port) => format!("{}:{port}", url.host_str().unwrap_or("")),
            None => url.host_str().unwrap_or("").to_string(),
        },
        _ => value.to_string(),
    }
    .to_lowercase();
    host.strip_prefix("www.").unwrap_or(&host).to_string()
}

impl Vault {
    pub fn new(path: PathBuf) -> Self {
        Self { file: read_json(&path).filter(|file| !text(file, "salt").is_empty()), path, open: None }
    }

    pub fn status(&self) -> Value {
        json!({"exists": self.file.is_some(), "unlocked": self.open.is_some()})
    }

    pub fn unlocked(&self) -> bool {
        self.open.is_some()
    }

    fn commit(&mut self, key: [u8; 32], salt: &str, entries: Vec<Value>) -> bool {
        let Some(file) = encrypt(&entries, &key, salt) else { return false };
        if write_json(&self.path, &file).is_err() {
            return false;
        }
        self.file = Some(file);
        self.open = Some((key, entries));
        true
    }

    fn change<R>(&mut self, edit: impl FnOnce(&mut Vec<Value>) -> Option<R>) -> Option<R> {
        let (key, mut entries) = self.open.clone()?;
        let result = edit(&mut entries)?;
        let salt = text(self.file.as_ref()?, "salt").to_string();
        self.commit(key, &salt, entries).then_some(result)
    }

    pub fn setup(&mut self, master: &str) -> bool {
        // Berkas yang ada tapi tidak terbaca pun tidak boleh ditimpa.
        if self.path.exists() || master.chars().count() < MIN_MASTER {
            return false;
        }
        let salt = random_hex(16);
        derive(master, &salt).is_some_and(|key| self.commit(key, &salt, vec![]))
    }

    pub fn unlock(&mut self, master: &str) -> bool {
        self.open = self.file.as_ref().and_then(|file| {
            let key = derive(master, text(file, "salt"))?;
            Some((key, decrypt(file, &key)?))
        });
        self.open.is_some()
    }

    pub fn lock(&mut self) {
        self.open = None;
    }

    pub fn change_master(&mut self, old: &str, next: &str) -> bool {
        if next.chars().count() < MIN_MASTER || !self.unlock(old) {
            return false;
        }
        let entries = self.entries().to_vec();
        let salt = random_hex(16);
        derive(next, &salt).is_some_and(|key| self.commit(key, &salt, entries))
    }

    fn entries(&self) -> &[Value] {
        self.open.as_ref().map(|(_, entries)| entries.as_slice()).unwrap_or(&[])
    }

    pub fn list(&self) -> Vec<Value> {
        let mut items: Vec<Value> = self.entries().iter()
            .map(|e| json!({"id": e["id"], "origin": e["origin"], "host": host_of(text(e, "origin")), "username": e["username"], "note": e["note"], "updatedAt": e["updatedAt"]}))
            .collect();
        items.sort_by_key(|e| (text(e, "host").to_string(), text(e, "username").to_string()));
        items
    }

    pub fn reveal(&self, id: &str) -> Option<String> {
        self.entries().iter().find(|e| e["id"] == id).map(|e| text(e, "password").to_string())
    }

    pub fn add(&mut self, payload: &Value) -> Option<String> {
        self.change(|entries| {
            let id = random_hex(8);
            entries.push(json!({"id": id, "origin": text(payload, "origin"), "username": text(payload, "username"), "password": text(payload, "password"), "note": text(payload, "note"), "updatedAt": now_ms()}));
            Some(id)
        })
    }

    pub fn update(&mut self, id: &str, patch: &Value) -> bool {
        self.change(|entries| {
            let entry = entries.iter_mut().find(|e| e["id"] == id)?;
            for field in ["origin", "username", "password", "note"] {
                if patch[field].is_string() {
                    entry[field] = patch[field].clone();
                }
            }
            entry["updatedAt"] = json!(now_ms());
            Some(())
        })
        .is_some()
    }

    pub fn remove(&mut self, id: &str) -> bool {
        self.change(|entries| {
            let index = entries.iter().position(|e| e["id"] == id)?;
            entries.remove(index);
            Some(())
        })
        .is_some()
    }

    /// Satu-satunya akun untuk host ini. Lebih dari satu berarti pengguna yang harus memilih.
    pub fn only_match(&self, origin: &str) -> Option<&Value> {
        let host = host_of(origin);
        let mut hits = self.entries().iter().filter(|e| host_of(text(e, "origin")) == host);
        let first = hits.next()?;
        hits.next().is_none().then_some(first)
    }

    pub fn find(&self, origin: &str, username: &str) -> Option<&Value> {
        let host = host_of(origin);
        self.entries().iter().find(|e| host_of(text(e, "origin")) == host && e["username"] == username)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn brankas_terkunci_dan_terbuka() {
        let path = std::env::temp_dir().join(format!("pufu-vault-{}.json", random_hex(4)));
        let mut vault = Vault::new(path.clone());
        assert!(!vault.setup("pendek"));
        assert!(vault.setup("sandi utama 1"));
        let id = vault.add(&json!({"origin": "https://www.a.id", "username": "budi", "password": "rahasia-sekali"})).unwrap();
        assert!(!std::fs::read_to_string(&path).unwrap().contains("rahasia-sekali"));

        let mut again = Vault::new(path.clone());
        assert!(again.reveal(&id).is_none() && again.add(&json!({})).is_none());
        assert!(!again.unlock("salah salah") && !again.setup("sandi baru lain"));
        assert!(again.unlock("sandi utama 1"));
        assert_eq!(again.reveal(&id).as_deref(), Some("rahasia-sekali"));
        assert!(again.only_match("https://a.id/masuk").is_some());
        assert!(again.only_match("https://a.id.jahat.com").is_none() && again.only_match("https://a.id:8443").is_none());
        assert!(!again.change_master("salah salah", "sandi utama 2"));
        assert!(again.change_master("sandi utama 1", "sandi utama 2") && !Vault::new(path.clone()).unlock("sandi utama 1"));
        std::fs::remove_file(path).unwrap();
    }
}
