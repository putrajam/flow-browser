//! Ikon situs, disimpan di profil saat situsnya dibuka. Tidak ada layanan luar yang diberi tahu situs mana yang dibuka.
use std::{borrow::Cow, collections::HashSet, path::{Path, PathBuf}, sync::Mutex};
use wry::http::Response;

const MAX: usize = 256 * 1024;
/// Situs yang ikonnya sudah dicoba diunduh sejak Flow dibuka.
static TRIED: Mutex<Option<HashSet<String>>> = Mutex::new(None);

/// Berkas ikon sebuah situs. Awalan "i-" menghindari nama yang dilarang Windows, seperti "con".
// shortcut: satu berkas kecil per situs tanpa batas jumlah, beri batas kalau foldernya sampai puluhan MB
fn file(dir: &Path, host: &str) -> Option<PathBuf> {
    let host = host.strip_prefix("www.").unwrap_or(host);
    let fine = !host.is_empty() && host.len() <= 200 && host.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-');
    fine.then(|| dir.join("Ikon").join(format!("i-{host}.png")))
}

fn picture(data: &[u8]) -> bool {
    data.len() <= MAX && [&b"\x89PNG"[..], b"\0\0\x01\0", b"\xff\xd8\xff", b"GIF8", b"RIFF"].iter().any(|head| data.starts_with(head))
}

pub fn save(dir: &Path, host: &str, data: &[u8]) {
    let Some(path) = file(dir, host).filter(|_| picture(data)) else { return };
    if std::fs::read(&path).is_ok_and(|old| old == data) {
        return;
    }
    let _ = std::fs::create_dir_all(dir.join("Ikon"));
    let _ = std::fs::write(path, data);
}

/// Alamat ikon yang disebut `<link rel="icon">` di sebuah halaman, paling banyak tiga. SVG dilewati: hanya gambar biasa yang disimpan.
fn links(page: &str, base: &str) -> Vec<String> {
    let Ok(base) = url::Url::parse(base) else { return vec![] };
    let value = |tag: &str, name: &str| {
        let rest = tag.split_once(&format!(" {name}="))?.1;
        let quote = rest.chars().next().filter(|c| matches!(c, '"' | '\''))?;
        rest[1..].split(quote).next().map(str::to_string)
    };
    page.split("<link").skip(1).filter_map(|part| part.split('>').next())
        .filter(|tag| value(tag, "rel").is_some_and(|rel| rel.to_lowercase().contains("icon")))
        .filter_map(|tag| value(tag, "href")).filter(|href| !href.ends_with(".svg") && !href.starts_with("data:"))
        .filter_map(|href| base.join(&href.replace("&amp;", "&")).ok()).filter(|url| url.scheme() == "https").map(String::from).take(3).collect()
}

/// Jawaban untuk `/ikon/<situs>`. `fetch`: situs yang ditaruh di beranda, jadi ikonnya boleh diminta sekali ke situs itu sendiri.
pub fn serve(dir: &Path, host: &str, fetch: bool) -> Response<Cow<'static, [u8]>> {
    let found = file(dir, host).and_then(|path| std::fs::read(path).ok());
    if found.is_none() && fetch && file(dir, host).is_some() && TRIED.lock().unwrap().get_or_insert_default().insert(host.into()) {
        let (dir, host) = (dir.to_path_buf(), host.to_string());
        std::thread::spawn(move || {
            let icon = |url: &str| crate::net::get(url, MAX).ok().filter(|data| picture(data));
            // Banyak situs tidak punya favicon.ico dan menyebut ikonnya di halamannya.
            let named = || {
                let page = crate::net::get(&format!("https://{host}/"), 4 << 20).ok()?;
                links(&String::from_utf8_lossy(&page), &format!("https://{host}/")).iter().find_map(|url| icon(url))
            };
            if let Some(data) = icon(&format!("https://{host}/favicon.ico")).or_else(named) { save(&dir, &host, &data) }
        });
    }
    let (status, body) = found.map_or((404, vec![]), |data| (200, data));
    Response::builder().status(status).header("Content-Type", "image/png").header("Cache-Control", "no-cache").body(Cow::Owned(body)).unwrap()
}

/// Nama berkasnya menyebut situs yang pernah dibuka, jadi ikut dihapus bersama riwayat.
pub fn clear(dir: &Path) {
    let _ = std::fs::remove_dir_all(dir.join("Ikon"));
}

pub fn base64(data: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    data.chunks(3).flat_map(|part| {
        let n = part.iter().fold(0u32, |n, b| n << 8 | *b as u32) << (8 * (3 - part.len()));
        (0..4).map(move |i| if i > part.len() { '=' } else { LETTERS[(n >> (18 - 6 * i)) as usize & 63] as char })
    }).collect()
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::util::now_ms;

    #[test]
    fn ikon_dari_halaman() {
        let page = r#"<link rel="stylesheet" href="/a.css"><link rel="icon" href="/x.svg"><link href='/k.png?a=1&amp;b=2' rel="shortcut icon"><link rel="apple-touch-icon" href="https://cdn.id/y.png"/><link rel="icon" href="http://cdn.id/z.png">"#;
        assert_eq!(links(page, "https://contoh.id/"), ["https://contoh.id/k.png?a=1&b=2", "https://cdn.id/y.png"]);
    }

    #[test]
    fn disimpan_dan_dihapus() {
        let dir = std::env::temp_dir().join(format!("flow-ikon-{}-{}", std::process::id(), now_ms()));
        save(&dir, "www.a.id", b"\x89PNGisi");
        assert_eq!((serve(&dir, "a.id", false).status().as_u16(), serve(&dir, "b.id", false).status().as_u16()), (200, 404));
        save(&dir, "c.id", b"<html>");
        for bad in ["../a.id", "a/b", "", "A.id", "c:\\x"] {
            save(&dir, bad, b"\x89PNGisi");
            assert!(file(&dir, bad).is_none());
        }
        assert_eq!(std::fs::read_dir(dir.join("Ikon")).unwrap().count(), 1);
        clear(&dir);
        assert!(!dir.join("Ikon").exists());
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(["", "a", "ab", "abc"].map(|t| base64(t.as_bytes())), ["", "YQ==", "YWI=", "YWJj"]);
    }
}
