use serde_json::Value;
use std::{fs, io, path::Path, time::{SystemTime, UNIX_EPOCH}};

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn random_hex(bytes: usize) -> String {
    let mut buffer = vec![0u8; bytes];
    getrandom::fill(&mut buffer).expect("sumber acak sistem tidak tersedia");
    to_hex(&buffer)
}

pub fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn from_hex(text: &str) -> Option<Vec<u8>> {
    if text.len() % 2 != 0 || !text.is_ascii() {
        return None;
    }
    (0..text.len()).step_by(2).map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok()).collect()
}

pub fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// Tulis ke berkas sementara lalu ganti nama, supaya data lama tidak rusak kalau komputer mati di tengah jalan.
pub fn write_json(path: &Path, value: &Value) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, serde_json::to_vec(value)?)?;
    fs::rename(&temporary, path)
}

pub fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or("")
}

pub fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// Exe yang terpasang. Nama asli dipakai walau berkas yang sedang jalan sudah diganti namanya oleh pembaruan.
pub fn installed_exe() -> std::io::Result<std::path::PathBuf> {
    std::env::current_exe().map(|exe| exe.with_extension("exe"))
}

/// Versi portabel: folder "Data" di sebelah exe berarti semua data disimpan di sana, bukan di akun Windows.
pub fn portable() -> Option<std::path::PathBuf> {
    portable_at(&installed_exe().ok()?)
}

fn portable_at(exe: &std::path::Path) -> Option<std::path::PathBuf> {
    Some(exe.parent()?.join("Data")).filter(|data| data.is_dir())
}

/// Argumen pengaturan. Semua setelah `--buka` adalah tautan kiriman Windows, jadi tidak boleh terbaca sebagai pengaturan.
pub fn flags() -> impl Iterator<Item = String> {
    std::env::args().skip(1).take_while(|arg| arg != "--buka")
}

/// Tautan atau berkas yang diminta dibuka lewat baris perintah.
pub fn target() -> Option<String> {
    let link = std::env::args().skip_while(|arg| arg != "--buka").skip(1).collect::<Vec<_>>().join(" ");
    if link.is_empty() { flags().find(|arg| !arg.starts_with("--")).and_then(|arg| address(&arg)) } else { address(&link) }
}

/// Alamat web apa adanya, atau berkas halaman di komputer ini. Selain itu ditolak.
pub fn address(link: &str) -> Option<String> {
    if is_http(link) {
        return url::Url::parse(link).ok().map(String::from);
    }
    let file = if link.get(..5).is_some_and(|scheme| scheme.eq_ignore_ascii_case("file:")) { url::Url::parse(link).ok()?.to_file_path().ok()? } else { std::path::absolute(link).ok()? };
    let page = file.extension().and_then(|kind| kind.to_str()).is_some_and(|kind| ["htm", "html", "pdf"].contains(&kind.to_ascii_lowercase().as_str()));
    (page && file.is_file()).then(|| url::Url::from_file_path(file).ok().map(String::from)).flatten()
}

/// Teks di papan klip, atau kosong.
pub fn clipboard() -> String {
    use windows::Win32::{Foundation::HGLOBAL, System::{DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard}, Memory::{GlobalLock, GlobalSize, GlobalUnlock}, Ole::CF_UNICODETEXT}};
    unsafe {
        if OpenClipboard(None).is_err() {
            return String::new();
        }
        let text = GetClipboardData(CF_UNICODETEXT.0 as u32).ok().and_then(|data| {
            let memory = HGLOBAL(data.0);
            let start = GlobalLock(memory) as *const u16;
            if start.is_null() {
                return None;
            }
            let all = std::slice::from_raw_parts(start, GlobalSize(memory) / 2);
            let text = String::from_utf16_lossy(all.split(|c| *c == 0).next().unwrap_or_default());
            let _ = GlobalUnlock(memory);
            Some(text)
        });
        let _ = CloseClipboard();
        text.unwrap_or_default()
    }
}

pub fn is_http(url: &str) -> bool {
    let lower = url.get(..8).unwrap_or(url).to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tautan_dari_windows_disaring() {
        assert_eq!(address("https://a.id/x y").as_deref(), Some("https://a.id/x%20y"));
        let page = std::env::temp_dir().join(format!("pufu {}.HTML", random_hex(4)));
        fs::write(&page, "x").unwrap();
        let link = address(&page.to_string_lossy()).unwrap();
        assert!(link.starts_with("file:///") && address(&link).as_deref() == Some(link.as_str()));
        fs::remove_file(page).unwrap();
        for bad in ["javascript:alert(1)", "C:\\Windows\\notepad.exe", "tidak-ada.html", "", "file:"] {
            assert_eq!(address(bad), None);
        }
    }

    #[test]
    fn portabel_butuh_folder_data() {
        let dir = std::env::temp_dir().join(format!("pufu-porta-{}", random_hex(4)));
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(portable_at(&dir.join("Flow.exe")), None);
        std::fs::create_dir(dir.join("Data")).unwrap();
        assert_eq!(portable_at(&dir.join("Flow.exe")), Some(dir.join("Data")));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
