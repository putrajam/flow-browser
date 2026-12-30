//! Browser utama Windows: mendaftarkan Flow di registry pengguna dan membuka halaman pilihannya.
//! Windows hanya mengizinkan pengguna sendiri yang memilih, jadi di sini tidak ada yang diubah diam-diam.
use crate::util::installed_exe;
use windows::{core::{w, HSTRING}, Win32::{System::{Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_INPROC_SERVER}, Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ}}, UI::Shell::{ApplicationAssociationRegistration, IApplicationAssociationRegistration, SHChangeNotify, AL_EFFECTIVE, AT_URLPROTOCOL, SHCNE_ASSOCCHANGED, SHCNF_IDLIST}}};

const NAME: &str = "Flow Browser";
const KIND: &str = "FlowBrowserHTML";

/// (kunci, nama nilai, isi). Uninstaller menghapus kunci yang sama (installer.nsi).
fn entries(exe: &str) -> Vec<(String, &'static str, String)> {
    let (class, client) = (format!("Software\\Classes\\{KIND}"), format!("Software\\Clients\\StartMenuInternet\\{NAME}"));
    let (abilities, icon) = (format!("{client}\\Capabilities"), format!("{exe},0"));
    let mut list = vec![
        (class.clone(), "", "Dokumen web Flow".into()),
        (format!("{class}\\DefaultIcon"), "", icon.clone()),
        // Semua setelah --buka dibaca sebagai tautan, bukan pengaturan (lihat util::flags).
        (format!("{class}\\shell\\open\\command"), "", format!("\"{exe}\" --buka \"%1\"")),
        (client.clone(), "", NAME.into()),
        (format!("{client}\\DefaultIcon"), "", icon.clone()),
        (format!("{client}\\shell\\open\\command"), "", format!("\"{exe}\"")),
        (abilities.clone(), "ApplicationName", NAME.into()),
        (abilities.clone(), "ApplicationDescription", "Browser ringan untuk Windows.".into()),
        (abilities.clone(), "ApplicationIcon", icon),
        (format!("{abilities}\\StartMenu"), "StartMenuInternet", NAME.into()),
    ];
    list.extend(["http", "https"].map(|scheme| (format!("{abilities}\\URLAssociations"), scheme, KIND.into())));
    list.extend([".htm", ".html", ".pdf"].map(|kind| (format!("{abilities}\\FileAssociations"), kind, KIND.into())));
    list.push(("Software\\RegisteredApplications".into(), NAME, abilities));
    list
}

pub fn register() -> bool {
    let Ok(exe) = installed_exe() else { return false };
    let ok = entries(&exe.to_string_lossy()).iter().all(|(key, name, value)| {
        let data: Vec<u16> = value.encode_utf16().chain([0]).collect();
        unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(key.as_str()), &HSTRING::from(*name), REG_SZ.0, Some(data.as_ptr().cast()), (data.len() * 2) as u32) }.is_ok()
    });
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
    ok
}

/// Pengguna lama diperbarui tanpa installer, jadi pintasan "Pufutara Browser" mereka diganti namanya di sini.
pub fn rename_shortcuts() {
    use windows::Win32::UI::Shell::{FOLDERID_Desktop, FOLDERID_Programs, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    let ours = installed_exe().is_ok_and(|exe| std::env::var_os("LOCALAPPDATA").is_some_and(|dir| exe.starts_with(std::path::Path::new(&dir).join("Programs"))));
    if !ours {
        return;
    }
    for folder in [&FOLDERID_Desktop, &FOLDERID_Programs] {
        let Ok(path) = (unsafe { SHGetKnownFolderPath(folder, KF_FLAG_DEFAULT, None) }) else { continue };
        let dir = std::path::PathBuf::from(unsafe { path.to_string() }.unwrap_or_default());
        unsafe { CoTaskMemFree(Some(path.0 as _)) };
        let (old, new) = (dir.join("Pufutara Browser.lnk"), dir.join("Flow Browser.lnk"));
        if old.exists() && !new.exists() {
            let _ = std::fs::rename(old, new);
        }
    }
}

pub fn is_default() -> bool {
    unsafe {
        let Ok(api) = CoCreateInstance::<_, IApplicationAssociationRegistration>(&ApplicationAssociationRegistration, None, CLSCTX_INPROC_SERVER) else { return false };
        ["http", "https"].iter().all(|scheme| {
            let Ok(kind) = api.QueryCurrentDefault(&HSTRING::from(*scheme), AT_URLPROTOCOL, AL_EFFECTIVE) else { return false };
            let ours = kind.to_string().is_ok_and(|kind| kind == KIND);
            CoTaskMemFree(Some(kind.0 as _));
            ours
        })
    }
}

/// Daftarkan, lalu buka halaman Windows tempat pengguna memilihnya.
pub fn ask() -> bool {
    use windows::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let ok = register();
    if ok {
        unsafe { ShellExecuteW(None, None, w!("ms-settings:defaultapps?registeredAppUser=Flow%20Browser"), None, None, SW_SHOWNORMAL) };
    }
    ok
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tautan_selalu_setelah_penanda_buka() {
        let list = entries("C:\\a b\\Pufutara.exe");
        assert!(list.iter().any(|(key, _, value)| key.ends_with("FlowBrowserHTML\\shell\\open\\command") && value == "\"C:\\a b\\Pufutara.exe\" --buka \"%1\""));
        assert!(list.iter().any(|(key, name, value)| key == "Software\\RegisteredApplications" && *name == NAME && list.iter().any(|(other, ..)| other == value)));
    }
}
