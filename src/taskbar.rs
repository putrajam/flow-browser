//! Ikon taskbar per profil: gambarnya `ikon.ico` di folder profil (digambar shell), dan tiap profil punya tombol sendiri.
use crate::{profiles::{Profiles, DEFAULT, PICKER}, util::{from_hex, installed_exe}};
use serde_json::Value;
use std::path::PathBuf;
use tao::{dpi::PhysicalSize, platform::windows::{IconExtWindows, WindowExtWindows}, window::{Icon, Window}};
use windows::{core::{GUID, HSTRING}, Win32::{Foundation::{HWND, PROPERTYKEY}, System::{Com::StructuredStorage::{PROPVARIANT, PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0}, Variant::VT_LPWSTR}, UI::Shell::{PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow}, SHStrDupW, SetCurrentProcessExplicitAppUserModelID}}};

fn file(profiles: &Profiles) -> PathBuf {
    profiles.dir().join("ikon.ico")
}

/// Profil utama tanpa id sendiri, supaya tetap menyatu dengan pintasan Flow yang sudah disematkan.
fn app_id(profiles: &Profiles) -> Option<String> {
    (![DEFAULT, PICKER].contains(&profiles.current.as_str())).then(|| format!("Pufutara.Flow.{}", profiles.current))
}

/// Dipanggil sebelum jendela pertama dibuat.
pub fn separate(profiles: &Profiles) {
    if let Some(id) = app_id(profiles) {
        let _ = unsafe { SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(id)) };
    }
}

/// Berkas .ico dari beberapa PNG: `[[ukuran, "hex"], ...]`.
fn pack(images: &Value) -> Option<Vec<u8>> {
    let images: Vec<(u64, Vec<u8>)> = images.as_array()?.iter().map(|image| {
        let (size, data) = (image[0].as_u64().filter(|size| (1..=256).contains(size))?, from_hex(image[1].as_str()?)?);
        data.starts_with(b"\x89PNG").then_some((size, data))
    }).collect::<Option<_>>()?;
    if images.is_empty() || images.len() > 16 {
        return None;
    }
    let (mut head, mut body) = (vec![0, 0, 1, 0, images.len() as u8, 0], Vec::<u8>::new());
    for (size, data) in &images {
        head.extend([*size as u8, *size as u8, 0, 0, 1, 0, 32, 0]); // 256 ditulis sebagai 0.
        head.extend((data.len() as u32).to_le_bytes());
        head.extend(((6 + images.len() * 16 + body.len()) as u32).to_le_bytes());
        body.extend(data);
    }
    head.extend(body);
    Some(head)
}

/// Simpan gambar baru; daftar kosong mengembalikan ikon Flow biasa.
pub fn save(profiles: &Profiles, images: &Value) -> bool {
    let path = file(profiles);
    match pack(images) {
        Some(data) => std::fs::read(&path).is_ok_and(|old| old == data) || std::fs::write(&path, data).is_ok(),
        None => { let _ = std::fs::remove_file(path); images.as_array().is_some_and(Vec::is_empty) }
    }
}

/// Pasang ikon profil di jendela, dan perintah yang dipakai Windows kalau tombolnya disematkan.
pub fn dress(window: &Window, profiles: &Profiles) {
    let path = file(profiles);
    let icon = |size: f64| {
        let size = (size * window.scale_factor()).round() as u32;
        let size = Some(PhysicalSize::new(size, size));
        Icon::from_path(&path, size).or_else(|_| Icon::from_resource(1, size)).ok()
    };
    window.set_window_icon(icon(16.0));
    window.set_taskbar_icon(icon(32.0));
    let (Some(id), Ok(exe)) = (app_id(profiles), installed_exe()) else { return };
    let picture = if path.exists() { &path } else { &exe };
    // Id ditulis terakhir: saat itulah Windows membaca yang lain.
    let values = [(2, format!("\"{}\" {}", exe.display(), profiles.flags(&profiles.current).iter().map(|flag| format!("\"{flag}\"")).collect::<Vec<_>>().join(" "))), (3, format!("{},0", picture.display())), (4, format!("Flow Browser - {}", profiles.name())), (5, id)];
    let Ok(store) = (unsafe { SHGetPropertyStoreForWindow::<IPropertyStore>(HWND(window.hwnd() as _)) }) else { return };
    for (pid, value) in values {
        let key = PROPERTYKEY { fmtid: GUID::from_u128(0x9F4C2855_9F79_4B39_A8D0_E1D42DE1D5F3), pid };
        let Ok(copy) = (unsafe { SHStrDupW(&HSTRING::from(value)) }) else { return };
        let value = PROPVARIANT { Anonymous: PROPVARIANT_0 { Anonymous: std::mem::ManuallyDrop::new(PROPVARIANT_0_0 { vt: VT_LPWSTR, wReserved1: 0, wReserved2: 0, wReserved3: 0, Anonymous: PROPVARIANT_0_0_0 { pwszVal: copy } }) } };
        let _ = unsafe { store.SetValue(&key, &value) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ico_menunjuk_ke_png_nya() {
        let ico = pack(&json!([[16, "89504e4701"], [256, "89504e470203"]])).unwrap();
        assert_eq!((ico.len(), ico[4], ico[6], ico[22]), (6 + 32 + 5 + 6, 2, 16, 0));
        let at = |n: usize| u32::from_le_bytes(ico[n..n + 4].try_into().unwrap()) as usize;
        assert_eq!(&ico[at(34)..at(34) + at(30)], b"\x89PNG\x02\x03");
        for bad in [json!([]), json!(null), json!([[16, "3c68746d"]]), json!([[300, "89504e47"]]), json!([[16, "zz"]])] {
            assert!(pack(&bad).is_none());
        }
    }
}
