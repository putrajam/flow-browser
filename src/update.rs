//! Auto update tanpa setup: exe baru diunduh diam-diam, dicek SHA-256-nya, lalu menggantikan exe lama di tempat.
//! Windows mengizinkan exe yang sedang jalan diganti namanya, jadi versi baru dipakai pada pembukaan berikutnya.
use crate::saringan::Lists;
use crate::{bahasa, tab::{Ev, UserEvent}, util::{installed_exe, is_http, now_ms, random_hex, text, to_hex}};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, os::windows::fs::OpenOptionsExt, path::Path, sync::atomic::{AtomicBool, Ordering}, thread, time::Duration};
use tao::event_loop::EventLoopProxy;
use windows::core::HSTRING;

// shortcut: keaslian bergantung pada HTTPS dan akun hosting ini; pakai tanda tangan digital kalau penggunanya sudah banyak.
const FEED: &str = "https://putraazzamelfathin.pages.dev/browser/unduh/pembaruan.json";
const MAX_SIZE: u64 = 60 * 1024 * 1024;
static BUSY: AtomicBool = AtomicBool::new(false);

fn feed() -> String {
    // Alamat lain hanya untuk uji, dan hanya di build pengembangan.
    if cfg!(debug_assertions) { std::env::var("PUFUTARA_FEED").unwrap_or(FEED.into()) } else { FEED.into() }
}

fn newer(candidate: &str, current: &str) -> bool {
    let parse = |v: &str| v.split('.').map(|p| p.parse::<u32>().ok()).collect::<Option<Vec<_>>>().filter(|p| p.len() == 3);
    matches!((parse(candidate), parse(current)), (Some(a), Some(b)) if a > b)
}

fn fetch(url: &str, target: &Path) -> Result<Vec<u8>, String> {
    unsafe { windows::Win32::System::Com::Urlmon::URLDownloadToFileW(None, &HSTRING::from(url), &HSTRING::from(target.as_os_str()), 0, None) }.map_err(|_| "Tidak bisa menghubungi server pembaruan.")?;
    let result = if fs::metadata(target).is_ok_and(|m| m.len() <= MAX_SIZE) { fs::read(target).map_err(|e| e.to_string()) } else { Err("Berkas pembaruan terlalu besar.".into()) };
    let _ = fs::remove_file(target);
    result
}

fn verified(data: &[u8], sha256: &str) -> bool {
    data.starts_with(b"MZ") && to_hex(&Sha256::digest(data)).eq_ignore_ascii_case(sha256)
}

/// Pasang exe baru di tempat exe lama. Kalau gagal di tengah, exe lama dikembalikan.
fn swap(exe: &Path, data: &[u8]) -> Result<(), String> {
    let (fresh, old) = (exe.with_extension("baru"), exe.with_extension("lama"));
    fs::write(&fresh, data).map_err(|_| "Folder aplikasi tidak bisa ditulis.")?;
    let _ = fs::remove_file(&old);
    if fs::rename(exe, &old).is_err() {
        let _ = fs::remove_file(&fresh);
        return Err("Aplikasi sedang dipakai program lain.".into());
    }
    if fs::rename(&fresh, exe).is_err() {
        let _ = fs::rename(&old, exe);
        return Err("Berkas baru gagal dipasang; versi lama tetap dipakai.".into());
    }
    Ok(())
}

fn run() -> Result<Value, String> {
    let exe = installed_exe().map_err(|e| e.to_string())?;
    // Tiap profil adalah proses sendiri; hanya satu yang boleh memasang pada satu waktu.
    let Ok(_lock) = fs::OpenOptions::new().write(true).create(true).truncate(false).share_mode(0).open(std::env::temp_dir().join("pufutara-pembaruan.kunci")) else { return Err("Pembaruan sedang dipasang oleh profil lain.".into()) };
    let old = exe.with_extension("lama");
    let _ = fs::remove_file(&old);
    if old.exists() {
        // Masih terkunci berarti proses versi lama masih jalan: pembaruan sudah terpasang, tinggal dibuka ulang.
        return Ok(json!({"state": "siap", "version": ""}));
    }
    let temporary = std::env::temp_dir().join(format!("pufutara-{}.tmp", random_hex(6)));
    let feed = feed();
    let info: Value = serde_json::from_slice(&fetch(&format!("{feed}?t={}", now_ms()), &temporary)?).map_err(|_| "Info pembaruan tidak terbaca.")?;
    let version = text(&info, "version").to_string();
    if !newer(&version, env!("CARGO_PKG_VERSION")) {
        return Ok(json!({"state": "terbaru"}));
    }
    let base = url::Url::parse(&feed).map_err(|e| e.to_string())?;
    let address = base.join(text(&info, "file")).map_err(|e| e.to_string())?;
    if !is_http(address.as_str()) || address.origin() != base.origin() {
        return Err("Alamat pembaruan tidak sah.".into());
    }
    let data = fetch(address.as_str(), &temporary)?;
    if !verified(&data, text(&info, "sha256")) {
        return Err("Isi pembaruan tidak cocok, jadi tidak dipasang.".into());
    }
    swap(&exe, &data)?;
    Ok(json!({"state": "siap", "version": version}))
}

/// Unduh kamus sebuah bahasa kalau belum ada, dan buang kamus versi lamanya.
pub fn language(code: &str, folder: &Path) -> Result<(), String> {
    let Some((name, hash)) = bahasa::pack(code) else { return if bahasa::known(code) { Ok(()) } else { Err("Bahasa ini tidak dikenal.".into()) } };
    let target = folder.join(&name);
    if fs::read(&target).is_ok_and(|data| bahasa::genuine(&data, hash)) { return Ok(()) }
    let address = url::Url::parse(&feed()).and_then(|feed| feed.join("bahasa/")).and_then(|folder| folder.join(&name)).map_err(|e| e.to_string())?;
    // Tanpa ?t=, unduhan yang rusak tersimpan di cache Windows dan percobaan berikutnya ikut gagal.
    let data = fetch(&format!("{address}?t={}", now_ms()), &std::env::temp_dir().join(format!("pufutara-{}.tmp", random_hex(6)))).ok().filter(|data| bahasa::genuine(data, hash)).ok_or("Bahasa ini belum bisa diunduh. Periksa internet, lalu coba lagi.")?;
    fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    let old = bahasa::stored(code, folder);
    fs::write(&target, data).map_err(|e| e.to_string())?;
    old.iter().filter(|path| **path != target).for_each(|path| { let _ = fs::remove_file(path); });
    Ok(())
}

const LISTS: [&str; 2] = ["easylist", "easyprivacy"];
/// Umur yang diminta pembuat daftarnya sendiri.
const LIST_AGE: Duration = Duration::from_secs(4 * 24 * 3600);

/// Baca EasyList dan EasyPrivacy di latar. `online` mengunduh yang belum ada atau sudah tua, dan hanya mengabari kalau ada yang baru.
/// Hasil baca yang belum diambil, dan apakah masih ada yang sedang dibaca.
static MADE: std::sync::Mutex<Option<Lists>> = std::sync::Mutex::new(None);
static LOADING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn take_lists() -> Option<Lists> {
    MADE.lock().ok()?.take()
}

pub fn loading() -> bool {
    LOADING.load(std::sync::atomic::Ordering::Acquire)
}

pub fn filters(proxy: EventLoopProxy<UserEvent>, root: &Path, online: bool) {
    // Build pengembangan tidak mengunduh; daftarnya ditunjuk uji.
    let folder = if cfg!(debug_assertions) { match std::env::var_os("FLOW_SARINGAN") { Some(folder) => folder.into(), None => return } } else { root.join("Saringan") };
    LOADING.store(!online, std::sync::atomic::Ordering::Release);
    thread::spawn(move || {
        static WORK: std::sync::Mutex<bool> = std::sync::Mutex::new(false);
        let mut ready = WORK.lock().unwrap_or_else(|broken| broken.into_inner());
        let mut fresh = false;
        for name in LISTS.iter().filter(|_| online && cfg!(not(debug_assertions))) {
            let file = folder.join(format!("{name}.txt"));
            if fs::metadata(&file).and_then(|m| m.modified()).is_ok_and(|time| time.elapsed().map_or(true, |age| age < LIST_AGE)) { continue }
            let _ = fs::create_dir_all(&folder);
            let data = fetch(&format!("https://easylist.to/easylist/{name}.txt?t={}", now_ms()), &folder.join(format!("{}.tmp", random_hex(6))));
            // Halaman error server bukan daftar.
            if let Ok(data) = data { if data.starts_with(b"[Adblock") && data.len() > 100_000 { fresh |= fs::write(&file, data).is_ok() } }
        }
        if *ready && !fresh && online { return }
        let texts: Vec<String> = LISTS.iter().filter_map(|name| fs::read_to_string(folder.join(format!("{name}.txt"))).ok()).collect();
        if !texts.is_empty() {
            let lists = Lists::new(texts.iter().map(String::as_str));
            if let Ok(mut made) = MADE.lock() { *made = Some(lists) }
            *ready = proxy.send_event(UserEvent(Ev::Filters)).is_ok();
        }
        LOADING.store(false, std::sync::atomic::Ordering::Release);
    });
}

pub fn check(proxy: EventLoopProxy<UserEvent>) {
    thread::spawn(move || {
        if BUSY.swap(true, Ordering::SeqCst) {
            return;
        }
        let result = run().unwrap_or_else(|error| json!({"state": "gagal", "error": error}));
        BUSY.store(false, Ordering::SeqCst);
        let _ = proxy.send_event(UserEvent(Ev::Update(result)));
    });
}

/// Ingatkan aplikasi untuk memeriksa: sesaat setelah dibuka, lalu tiap 6 jam.
pub fn schedule(proxy: EventLoopProxy<UserEvent>) {
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(8));
        while proxy.send_event(UserEvent(Ev::UpdateTick)).is_ok() {
            thread::sleep(Duration::from_secs(6 * 3600));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hanya_versi_lebih_baru_dan_isi_cocok() {
        assert!(newer("3.0.1", "3.0.0") && newer("3.10.0", "3.9.9"));
        assert!(!newer("3.0.0", "3.0.0") && !newer("2.9.9", "3.0.0") && !newer("x", "3.0.0") && !newer("4", "3.0.0"));
        let sum = to_hex(&Sha256::digest(b"MZisi"));
        assert!(verified(b"MZisi", &sum) && !verified(b"MZlain", &sum) && !verified(b"isi", &to_hex(&Sha256::digest(b"isi"))));
    }

    #[test]
    fn exe_diganti_di_tempat() {
        let dir = std::env::temp_dir().join(format!("pufu-up-{}", random_hex(4)));
        fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("Pufutara.exe");
        fs::write(&exe, "lama").unwrap();
        swap(&exe, b"baru").unwrap();
        assert_eq!((fs::read(&exe).unwrap(), fs::read(exe.with_extension("lama")).unwrap()), (b"baru".to_vec(), b"lama".to_vec()));
        fs::remove_dir_all(dir).unwrap();
    }
}
