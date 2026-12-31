//! Sinkronisasi bookmark, riwayat, dan setelan lewat Google Drive milik pengguna sendiri.
//! Berkasnya ada di folder aplikasi yang tersembunyi (cakupan drive.appdata): Flow tidak bisa melihat berkas Drive lain. Sandi tidak ikut.
use crate::{net, store::Store, tab::{Ev, UserEvent}, util::{now_ms, random_hex, read_json, text, to_hex, from_hex, write_json}};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::{io::{BufRead, BufReader, Read, Write}, net::{TcpListener, TcpStream}, path::{Path, PathBuf}, sync::Mutex, time::{Duration, Instant}};
use tao::event_loop::EventLoopProxy;

/// Id dan rahasia klien dari Google Cloud milik pemilik, satu per baris. Kosong berarti fiturnya disembunyikan.
/// Untuk aplikasi desktop, "rahasia" ini memang ikut di dalam program; yang mengamankan login adalah PKCE.
const CLIENT: &str = include_str!("google.txt");
const SCOPE: &str = "https://www.googleapis.com/auth/drive.appdata";
const LOGIN_WAIT: Duration = Duration::from_secs(300);
const MAX_COPY: usize = 16 * 1024 * 1024;
/// Penanda hapus disimpan 90 hari, supaya laptop yang lama mati tidak menghidupkan lagi yang sudah dihapus.
const KEEP_DELETED: u64 = 90 * 24 * 3600 * 1000;
/// Khusus satu komputer, atau menyangkut keamanan; tidak ikut disinkronkan.
const LOCAL_ONLY: [&str; 13] = ["seenVersion", "downloadDirectory", "agentAccess", "askDefault", "askDefaultAfter", "homeStamp", "dnsServer", "dnsStrict", "memoryLimit", "uiScale", "saveMemory", "saveDisk", "useGpu"];
const EXPIRED: &str = "Login Google sudah tidak berlaku. Masuk lagi.";
static WORK: Mutex<()> = Mutex::new(());

fn client() -> Option<(String, String)> {
    let test = if cfg!(debug_assertions) { std::env::var("FLOW_GOOGLE_KLIEN").ok() } else { None };
    let source = test.unwrap_or(CLIENT.into());
    let mut lines = source.lines().map(str::trim).filter(|line| !line.is_empty() && !line.starts_with('#'));
    Some((lines.next()?.into(), lines.next()?.into()))
}

/// Alamat layanan Google. Hanya build pengembangan yang bisa memakai server tiruan.
fn service(path: &str) -> String {
    match std::env::var("FLOW_GOOGLE") {
        Ok(fake) if cfg!(debug_assertions) => format!("{fake}{}", path.split_once("://").and_then(|(_, rest)| rest.find('/').map(|at| &rest[at..])).unwrap_or("/")),
        _ => path.into(),
    }
}

pub fn status(dir: &Path) -> Value {
    let saved = read_json(&file(dir)).unwrap_or_default();
    json!({"ready": client().is_some(), "on": !text(&saved, "token").is_empty(), "email": saved["email"], "time": saved["time"], "error": saved["error"], "expired": saved["error"] == EXPIRED})
}

fn file(dir: &Path) -> PathBuf {
    dir.join("sinkron.json")
}

fn remember(dir: &Path, changes: Value) {
    let mut saved = read_json(&file(dir)).filter(Value::is_object).unwrap_or(json!({}));
    for (key, value) in changes.as_object().into_iter().flatten() { saved[key] = value.clone(); }
    let _ = write_json(&file(dir), &saved);
}

/// Kunci masuk dikunci Windows ke akun ini, jadi berkasnya tidak berguna kalau disalin ke komputer lain.
fn protect(data: &[u8], open: bool) -> Option<Vec<u8>> {
    use windows::Win32::{Foundation::{LocalFree, HLOCAL}, Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB}};
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if open { CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output) } else { CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output) }.ok()?;
        let copy = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(output.pbData as _)));
        Some(copy)
    }
}

fn base64url(data: &[u8]) -> String {
    const LETTERS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    data.chunks(3).flat_map(|part| {
        let bits = part.iter().fold(0u32, |sum, byte| sum << 8 | *byte as u32) << (8 * (3 - part.len()));
        (0..=part.len()).map(move |at| LETTERS[(bits >> (18 - 6 * at) & 63) as usize] as char)
    }).collect()
}

fn call(method: &str, url: &str, token: &str, kind: &str, body: &[u8]) -> Result<Value, String> {
    let mut headers = vec![];
    if !token.is_empty() { headers.push(("Authorization".to_string(), format!("Bearer {token}"))) }
    if !kind.is_empty() { headers.push(("Content-Type".to_string(), kind.to_string())) }
    let reply = net::request(method, url, &headers, body, MAX_COPY, |_| true).map_err(|_| "Google tidak bisa dihubungi. Periksa internet.")?;
    let answer: Value = serde_json::from_slice(&reply.body).unwrap_or(Value::Null);
    match reply.status {
        200..=299 => Ok(answer),
        // Izin dicabut di akun Google, atau kedaluwarsa.
        401 => Err(EXPIRED.into()),
        400 if answer["error"] == "invalid_grant" => Err(EXPIRED.into()),
        _ => Err("Google menolak permintaan ini. Coba lagi nanti.".into()),
    }
}

fn form(fields: &[(&str, &str)]) -> String {
    url::form_urlencoded::Serializer::new(String::new()).extend_pairs(fields).finish()
}

/// Buka halaman login Google di tab, lalu tunggu jawabannya di alamat 127.0.0.1 yang sekali pakai.
pub fn login(dir: PathBuf, open: impl Fn(String)) -> Result<(), String> {
    let (id, secret) = client().ok_or("Sinkronisasi belum tersedia di versi ini.")?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let back = format!("http://127.0.0.1:{}", listener.local_addr().map_err(|e| e.to_string())?.port());
    let (state, verifier) = (random_hex(16), random_hex(32));
    let challenge = base64url(&Sha256::digest(verifier.as_bytes()));
    open(format!("{}?{}", service("https://accounts.google.com/o/oauth2/v2/auth"), form(&[("client_id", &id), ("redirect_uri", &back), ("response_type", "code"), ("scope", SCOPE), ("state", &state), ("code_challenge", &challenge), ("code_challenge_method", "S256"), ("access_type", "offline"), ("prompt", "consent")])));
    let code = wait_code(&listener, &state)?;
    let answer = call("POST", &service("https://oauth2.googleapis.com/token"), "", "application/x-www-form-urlencoded", form(&[("client_id", &id), ("client_secret", &secret), ("code", &code), ("code_verifier", &verifier), ("grant_type", "authorization_code"), ("redirect_uri", &back)]).as_bytes())?;
    let token = protect(text(&answer, "refresh_token").as_bytes(), false).filter(|_| !text(&answer, "refresh_token").is_empty()).ok_or("Google tidak memberi kunci masuk. Coba lagi.")?;
    let about = call("GET", &service("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)"), text(&answer, "access_token"), "", &[]).unwrap_or_default();
    // Akun lain berarti salinan lain: catatan lama tidak boleh dipakai membandingkan.
    let _ = write_json(&file(&dir), &json!({"token": to_hex(&token), "email": about["user"]["emailAddress"]}));
    Ok(())
}

fn wait_code(listener: &TcpListener, state: &str) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let start = Instant::now();
    while start.elapsed() < LOGIN_WAIT {
        let Ok((stream, _)) = listener.accept() else { std::thread::sleep(Duration::from_millis(150)); continue };
        if let Some(result) = read_code(stream, state) { return result }
    }
    Err("Login Google tidak diselesaikan.".into())
}

/// None untuk permintaan lain, misalnya ikon halaman atau program iseng yang tidak tahu `state`-nya.
fn read_code(mut stream: TcpStream, state: &str) -> Option<Result<String, String>> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut line = String::new();
    BufReader::new(stream.try_clone().ok()?.take(8192)).read_line(&mut line).ok()?;
    let url = url::Url::parse(&format!("http://127.0.0.1{}", line.split(' ').nth(1)?)).ok()?;
    let part = |name: &str| url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value.into_owned());
    if part("state").as_deref() != Some(state) {
        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return None;
    }
    let result = part("code").ok_or("Login Google dibatalkan.".to_string());
    let words = crate::bahasa::t(if result.is_ok() { "Flow sudah tersambung. Tab ini boleh ditutup." } else { "Login Google dibatalkan." });
    let page = format!("<!DOCTYPE html><meta charset=utf-8><title>Flow</title><body style=\"font:600 20px 'Segoe UI';display:grid;place-items:center;height:90vh\">{words}");
    let _ = stream.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}", page.len()).as_bytes());
    Some(result)
}

fn access(dir: &Path) -> Result<String, String> {
    let (id, secret) = client().ok_or("Sinkronisasi belum tersedia di versi ini.")?;
    let saved = read_json(&file(dir)).unwrap_or_default();
    let token = from_hex(text(&saved, "token")).filter(|data| !data.is_empty()).and_then(|data| protect(&data, true)).and_then(|data| String::from_utf8(data).ok()).ok_or(EXPIRED)?;
    let answer = call("POST", &service("https://oauth2.googleapis.com/token"), "", "application/x-www-form-urlencoded", form(&[("client_id", &id), ("client_secret", &secret), ("refresh_token", &token), ("grant_type", "refresh_token")]).as_bytes())?;
    Ok(text(&answer, "access_token").to_string())
}

fn copy_id(token: &str) -> Result<String, String> {
    let list = call("GET", &service("https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&orderBy=createdTime&fields=files(id)&q=name%3D%27flow.json%27"), token, "", &[])?;
    Ok(text(&list["files"][0], "id").to_string())
}

/// Keluar dari akun. `erase` juga menghapus salinannya di Google Drive.
pub fn logout(dir: &Path, erase: bool) -> Result<(), String> {
    let _one = WORK.lock().unwrap_or_else(|broken| broken.into_inner());
    if erase {
        let token = access(dir)?;
        let id = copy_id(&token)?;
        if !id.is_empty() { call("DELETE", &service(&format!("https://www.googleapis.com/drive/v3/files/{id}")), &token, "", &[])?; }
    }
    std::fs::remove_file(file(dir)).map_err(|e| e.to_string())
}

/// Yang ikut disinkronkan dari profil ini.
pub fn snapshot(store: &Store) -> Value {
    let by_url = |list: &[Value]| -> Map<String, Value> { list.iter().filter(|item| crate::util::is_http(text(item, "url"))).map(|item| (text(item, "url").to_string(), item.clone())).collect() };
    let settings: Map<String, Value> = store.settings.as_object().into_iter().flatten().filter(|(key, _)| !LOCAL_ONLY.contains(&key.as_str())).map(|(key, value)| (key.clone(), value.clone())).collect();
    json!({"bookmarks": by_url(&store.bookmarks), "history": by_url(&store.history), "settings": settings})
}

/// Gabungkan. `base` = keadaan saat terakhir sinkron: yang berubah sejak itu di sini menang, yang hilang sejak itu berarti dihapus di sini.
/// Yang tidak ada di salinan Drive tanpa penanda hapus tidak pernah dihapus, jadi dua laptop yang menulis bersamaan tidak saling membuang isi.
pub fn merge(base: &Value, local: &Value, remote: &Value, now: u64) -> Value {
    let empty = Map::new();
    let part = |from: &'_ Value, name: &str| from[name].as_object().cloned().unwrap_or_default();
    let mut deleted: Map<String, Value> = remote["deleted"].as_object().unwrap_or(&empty).iter().filter(|(_, time)| time.as_u64().unwrap_or(0) + KEEP_DELETED > now).map(|(key, time)| (key.clone(), time.clone())).collect();
    let mut result = json!({"v": 1});
    for name in ["bookmarks", "history", "settings"] {
        let (old, mine, theirs) = (part(base, name), part(local, name), part(remote, name));
        let mark = |key: &str| format!("{}{key}", &name[..1]);
        if name != "settings" { old.keys().filter(|key| !mine.contains_key(*key)).for_each(|key| { deleted.insert(mark(key), json!(now)); }); }
        let born = |item: &Value| item["time"].as_u64().or(item["createdAt"].as_u64()).unwrap_or(0);
        let mut merged = Map::new();
        // Urutan di sini dipakai kalau baru diubah di sini, selain itu urutan dari Drive.
        let first = if mine.keys().ne(old.keys()) || theirs.is_empty() { [&mine, &theirs] } else { [&theirs, &mine] };
        for key in first.iter().flat_map(|list| list.keys()) {
            if merged.contains_key(key) { continue }
            let (here, there) = (mine.get(key), theirs.get(key));
            let mut value = match (here, there) {
                (Some(here), Some(there)) if old.get(key) == Some(here) => there.clone(),
                (Some(here), _) => here.clone(),
                (_, Some(there)) => there.clone(),
                _ => continue,
            };
            if name == "history" {
                if let (Some(here), Some(there)) = (here, there) {
                    value["time"] = json!(born(here).max(born(there)));
                    value["visits"] = json!(here["visits"].as_u64().max(there["visits"].as_u64()));
                }
            }
            if let Some(time) = deleted.get(&mark(key)).and_then(Value::as_u64) {
                // Disimpan lagi setelah dihapus: penandanya yang dibuang.
                let again = here.is_some() && !old.contains_key(key) || born(&value) > time;
                if !again { continue }
                deleted.remove(&mark(key));
            }
            merged.insert(key.clone(), value);
        }
        result[name] = Value::Object(merged);
    }
    result["deleted"] = Value::Object(deleted);
    result
}

/// Pasang hasil gabungan ke profil. Mengembalikan setelan yang berubah, untuk diterapkan UI.
pub fn apply(store: &mut Store, sent: &Value, merged: &Value) -> Value {
    // Yang diubah selagi Drive dihubungi tetap ada.
    let done = merge(sent, &snapshot(store), merged, now_ms());
    let list = |name: &str| -> Vec<Value> { done[name].as_object().into_iter().flatten().filter(|(url, item)| crate::util::is_http(url) && item["url"].as_str() == Some(url)).map(|(_, item)| item.clone()).collect() };
    // Alamat yang bukan web tidak ikut disinkronkan, jadi tetap tinggal di sini.
    let mut bookmarks = list("bookmarks");
    bookmarks.extend(store.bookmarks.drain(..).filter(|item| !crate::util::is_http(text(item, "url"))));
    store.bookmarks = bookmarks;
    store.history = list("history");
    store.history.sort_by_key(|item| std::cmp::Reverse(item["time"].as_u64().unwrap_or(0)));
    store.history.truncate(crate::store::HISTORY_LIMIT);
    store.save_bookmarks();
    store.save_history();
    let changed: Map<String, Value> = done["settings"].as_object().into_iter().flatten().filter(|(key, value)| !LOCAL_ONLY.contains(&key.as_str()) && store.settings.get(key.as_str()).is_some_and(|now| now != *value && std::mem::discriminant(now) == std::mem::discriminant(value))).map(|(key, value)| (key.clone(), value.clone())).collect();
    Value::Object(changed)
}

fn exchange(dir: &Path, local: &Value) -> Result<Value, String> {
    let token = access(dir)?;
    let id = copy_id(&token)?;
    let remote = if id.is_empty() { Value::Null } else { call("GET", &service(&format!("https://www.googleapis.com/drive/v3/files/{id}?alt=media")), &token, "", &[])? };
    if remote["v"].as_u64().unwrap_or(1) > 1 { return Err("Salinan di Google Drive dibuat Flow yang lebih baru. Perbarui Flow dulu.".into()) }
    let base = read_json(&dir.join("sinkron-lama.json")).filter(|base| base["email"] == status(dir)["email"]).map(|base| base["data"].clone()).unwrap_or_default();
    let merged = merge(&base, local, &remote, now_ms());
    if merged != remote {
        let body = merged.to_string();
        if id.is_empty() {
            let line = random_hex(12);
            let whole = format!("--{line}\r\nContent-Type: application/json\r\n\r\n{{\"name\":\"flow.json\",\"parents\":[\"appDataFolder\"]}}\r\n--{line}\r\nContent-Type: application/json\r\n\r\n{body}\r\n--{line}--");
            call("POST", &service("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart"), &token, &format!("multipart/related; boundary={line}"), whole.as_bytes())?;
        } else {
            call("PATCH", &service(&format!("https://www.googleapis.com/upload/drive/v3/files/{id}?uploadType=media")), &token, "application/json", body.as_bytes())?;
        }
    }
    Ok(merged)
}

/// Ingatkan untuk menyinkronkan: sesaat setelah dibuka, lalu tiap 10 menit.
pub fn schedule(proxy: EventLoopProxy<UserEvent>) {
    if client().is_none() { return }
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(20));
        while proxy.send_event(UserEvent(Ev::SyncTick)).is_ok() { std::thread::sleep(Duration::from_secs(600)) }
    });
}

/// Sinkronkan di latar. Hasilnya datang sebagai Ev::Synced.
pub fn run(dir: PathBuf, local: Value, proxy: EventLoopProxy<UserEvent>) {
    std::thread::spawn(move || {
        let Ok(_one) = WORK.try_lock() else { return };
        let result = exchange(&dir, &local);
        remember(&dir, match &result { Ok(_) => json!({"time": now_ms(), "error": null}), Err(error) => json!({"error": error}) });
        let _ = proxy.send_event(UserEvent(Ev::Synced(Box::new((local, result.ok())))));
    });
}

/// Catat keadaan bersama terakhir, setelah hasilnya terpasang.
pub fn settle(dir: &Path, store: &Store, merged: &Value) {
    // Hanya yang benar-benar ada di Drive yang dicatat; perubahan yang lebih baru dikirim pada giliran berikutnya.
    let now = snapshot(store);
    let mut data = json!({});
    for name in ["bookmarks", "history", "settings"] {
        data[name] = Value::Object(now[name].as_object().into_iter().flatten().filter(|(key, _)| merged[name].get(key.as_str()).is_some()).map(|(key, _)| (key.clone(), merged[name][key].clone())).collect());
    }
    let _ = write_json(&dir.join("sinkron-lama.json"), &json!({"email": status(dir)["email"], "data": data}));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn data(bookmarks: Value, settings: Value) -> Value {
        json!({"bookmarks": bookmarks, "history": {}, "settings": settings})
    }
    fn keys(value: &Value) -> Vec<&str> {
        value["bookmarks"].as_object().unwrap().keys().map(String::as_str).collect()
    }
    fn mark(time: u64) -> Value {
        json!({"createdAt": time})
    }

    #[test]
    fn gabungan_tidak_membuang_isi() {
        let base = data(json!({"a": mark(1), "b": mark(1)}), json!({"theme": "dark", "font": "x"}));
        // Pertama kali: isi kedua laptop digabung.
        let first = merge(&Value::Null, &base, &data(json!({"c": mark(1)}), json!({"theme": "light"})), 100);
        assert_eq!((keys(&first), &first["settings"]["theme"]), (vec!["a", "b", "c"], &json!("dark")));
        // "b" dihapus di sini, "c" ditambah di laptop lain, "font" diubah di sini, "theme" diubah di sana.
        let here = data(json!({"a": mark(1)}), json!({"theme": "dark", "font": "y"}));
        let there = data(json!({"a": mark(1), "b": mark(1), "c": mark(1)}), json!({"theme": "light", "font": "x"}));
        let done = merge(&base, &here, &there, 100);
        assert_eq!((keys(&done), &done["settings"]), (vec!["a", "c"], &json!({"theme": "light", "font": "y"})));
        // Laptop lain yang masih punya "b" ikut menghapusnya, kecuali disimpan lagi sesudah dihapus.
        assert_eq!(keys(&merge(&there, &there, &done, 200)), ["a", "c"]);
        assert_eq!(keys(&merge(&done, &data(json!({"b": mark(150), "a": mark(1), "c": mark(1)}), json!({})), &done, 200)), ["b", "a", "c"]);
        // Tulisan laptop ini tertimpa laptop lain: isinya dikirim lagi, bukan dihapus.
        assert_eq!(keys(&merge(&base, &base, &data(json!({"a": mark(1)}), json!({})), 100)), ["a", "b"]);
    }

    #[test]
    fn kunci_masuk_terkunci_dan_pkce_benar() {
        let locked = protect(b"rahasia", false).unwrap();
        assert!(locked.windows(7).all(|part| part != b"rahasia") && protect(&locked, true).unwrap() == b"rahasia");
        // Contoh dari RFC 7636, lampiran B.
        assert_eq!(base64url(&Sha256::digest(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        assert_eq!((base64url(b"a"), base64url(b"ab")), ("YQ".into(), "YWI".into()));
    }
}
