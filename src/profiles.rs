//! Profil: tiap profil punya proses dan folder sendiri, jadi login, bookmark, riwayat, dan sandi terpisah.
use crate::util::{address, flags, installed_exe, now_ms, portable, random_hex, read_json, target, text, write_json};
use serde_json::{json, Value};
use std::{fs, path::{Path, PathBuf}, process::Command};
use windows::{core::HSTRING, Win32::{Foundation::{CloseHandle, HANDLE}, System::Threading::{CreateEventW, OpenEventW, SetEvent, EVENT_MODIFY_STATE}, UI::WindowsAndMessaging::AllowSetForegroundWindow}};

pub const DEFAULT: &str = "default";
pub const GUEST: &str = "guest";
pub const PICKER: &str = "picker";
const COLORS: u64 = 12;

pub struct Profiles {
    pub root: PathBuf,
    pub current: String,
    custom_root: bool,
}

fn clean_name(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(30).collect()
}

fn valid_id(id: &str) -> bool {
    id == DEFAULT || (id.len() == 12 && id.bytes().all(|b| b.is_ascii_hexdigit()))
}

impl Profiles {
    pub fn start() -> Self {
        let arg = |name: &str| flags().find_map(|a| a.strip_prefix(name).map(str::to_string));
        let custom = arg("--user-data-dir=").map(PathBuf::from).or_else(portable);
        let base = |name: &str| PathBuf::from(std::env::var_os(name).unwrap_or_default());
        let mut this = Self { custom_root: custom.is_some(), root: custom.unwrap_or_else(|| base("LOCALAPPDATA").join("Pufutara Browser")), current: String::new() };
        if !this.custom_root && !this.root.join("profiles.json").exists() {
            this.import_old(&base("APPDATA").join("Pufutara Browser"));
        }

        let state = this.state();
        let known = |id: &str| id == GUEST || id == PICKER || state["items"].as_array().unwrap().iter().any(|item| item["id"] == id);
        let last = text(&state, "last");
        this.current = match arg("--profile=") {
            Some(id) if known(&id) => id,
            // Tautan dari program lain langsung dibuka di profil terakhir, tanpa bertanya.
            _ if target().is_none() && state["picker"] == true && state["items"].as_array().unwrap().len() > 1 && !this.running(last) => PICKER.into(),
            _ if known(last) => last.into(),
            _ => DEFAULT.into(),
        };
        this
    }

    /// Salin data 2.x sekali. Aslinya dibiarkan, jadi versi lama tetap bisa dipakai.
    fn import_old(&self, old: &Path) {
        let copy = |from: &Path, to: &Path| {
            for name in ["settings", "bookmarks", "history", "session", "vault", "permission-preferences"] {
                let file = from.join(format!("{name}.json"));
                if file.exists() && fs::create_dir_all(to).is_ok() {
                    let _ = fs::copy(file, to.join(format!("{name}.json")));
                }
            }
        };
        copy(old, &self.dir_of(DEFAULT));
        for entry in fs::read_dir(old.join("Profiles")).into_iter().flatten().flatten() {
            let id = entry.file_name().to_string_lossy().to_string();
            if valid_id(&id) {
                copy(&entry.path(), &self.dir_of(&id));
            }
        }
        let state = read_json(&old.join("profiles.json")).unwrap_or(json!({}));
        self.save(&json!({"last": state["last"], "picker": true, "items": state["items"]}));
    }

    fn state(&self) -> Value {
        let saved = read_json(&self.root.join("profiles.json")).unwrap_or(json!({}));
        let mut items: Vec<Value> = saved["items"].as_array().into_iter().flatten().filter(|item| valid_id(text(item, "id")))
            .map(|item| {
                let name = clean_name(text(item, "name"));
                json!({"id": item["id"], "name": if name.is_empty() { crate::bahasa::t("Profil").into() } else { name }, "color": item["color"].as_u64().unwrap_or(0) % COLORS, "icon": text(item, "icon")})
            })
            .collect();
        if !items.iter().any(|item| item["id"] == DEFAULT) {
            items.insert(0, json!({"id": DEFAULT, "name": if crate::bahasa::code() == "id" { "Utama" } else { "Main" }, "color": 0, "icon": ""}));
        }
        let last = if text(&saved, "last").is_empty() { DEFAULT } else { text(&saved, "last") };
        json!({"last": last, "picker": saved["picker"] != false, "items": items})
    }

    fn save(&self, state: &Value) -> bool {
        write_json(&self.root.join("profiles.json"), state).is_ok()
    }

    fn dir_of(&self, id: &str) -> PathBuf {
        match id {
            DEFAULT => self.root.join("Default"),
            GUEST => self.root.join("Guest"),
            PICKER => self.root.join("Picker"),
            _ => self.root.join("Profiles").join(id),
        }
    }

    pub fn dir(&self) -> PathBuf {
        self.dir_of(&self.current)
    }

    /// Tiap profil dengan foldernya, yang terakhir dibuka lebih dulu.
    pub fn places(&self) -> Vec<(String, String, PathBuf)> {
        let state = self.state();
        let mut all: Vec<_> = state["items"].as_array().into_iter().flatten().map(|item| (text(item, "id").to_string(), text(item, "name").to_string(), self.dir_of(text(item, "id")))).collect();
        all.sort_by_key(|(id, _, _)| id != text(&state, "last"));
        all
    }

    pub fn is_guest(&self) -> bool {
        self.current == GUEST
    }

    pub fn list(&self) -> Value {
        let state = self.state();
        let mut items = state["items"].clone();
        for item in items.as_array_mut().unwrap() {
            item["open"] = json!(item["id"] == self.current.as_str() || self.running(text(item, "id")));
            item["locked"] = json!(self.locked(text(item, "id")));
            item["lend"] = json!(self.lend(text(item, "id")).is_some());
        }
        json!({"current": self.current, "picker": state["picker"], "items": items})
    }

    fn locked(&self, id: &str) -> bool {
        read_json(&self.dir_of(id).join("locks.json")).is_some_and(|lock| lock["profile"] == true)
    }

    /// Folder profil lain yang loginnya boleh dipakai di tab profil ini. Profil yang memakai kunci apa pun tidak dipinjamkan:
    /// kuncinya hanya dijaga di jendelanya sendiri.
    pub fn lend(&self, id: &str) -> Option<PathBuf> {
        let known = self.state()["items"].as_array()?.iter().any(|item| item["id"] == id);
        let lock = read_json(&self.dir_of(id).join("locks.json")).unwrap_or_default();
        let free = lock["profile"] != true && lock["sites"].as_array().is_none_or(Vec::is_empty);
        (known && free && id != self.current && !self.is_guest()).then(|| self.dir_of(id))
    }

    pub fn name(&self) -> String {
        if self.is_guest() {
            return "Tamu".into();
        }
        let state = self.state();
        let found = state["items"].as_array().unwrap().iter().find(|item| item["id"] == self.current.as_str()).map(|item| text(item, "name").to_string());
        found.unwrap_or_default()
    }

    pub fn mark_used(&self) {
        let mut state = self.state();
        if valid_id(&self.current) && state["last"] != self.current.as_str() {
            state["last"] = json!(self.current);
            self.save(&state);
        }
    }

    pub fn set_picker(&self, on: bool) -> bool {
        let mut state = self.state();
        state["picker"] = json!(on);
        self.save(&state)
    }

    /// Flag yang membuka profil ini, juga dari tombol taskbar yang disematkan.
    pub fn flags(&self, id: &str) -> Vec<String> {
        let root = self.custom_root.then(|| format!("--user-data-dir={}", self.root.display()));
        root.into_iter().chain([format!("--profile={id}")]).collect()
    }

    pub fn open(&self, id: &str) -> bool {
        if id != GUEST && id != PICKER && !self.state()["items"].as_array().unwrap().iter().any(|item| item["id"] == id) {
            return false;
        }
        let Ok(exe) = installed_exe() else { return false };
        Command::new(exe).args(self.flags(id)).spawn().is_ok()
    }

    /// Buka ulang profil ini dengan exe yang baru dipasang, lengkap dengan tab-tabnya.
    pub fn restart(&self) {
        let Ok(exe) = installed_exe() else { return };
        let _ = Command::new(exe).args(self.flags(&self.current)).arg("--pulihkan").spawn();
    }

    pub fn create(&self, payload: &Value) -> Option<String> {
        let name = clean_name(text(payload, "name"));
        if name.is_empty() {
            return None;
        }
        let mut state = self.state();
        let items = state["items"].as_array_mut()?;
        let free = (0..COLORS).find(|c| !items.iter().any(|item| item["color"] == *c)).unwrap_or(items.len() as u64 % COLORS);
        let id = random_hex(6);
        items.push(json!({"id": id, "name": name, "color": payload["color"].as_u64().filter(|c| *c < COLORS).unwrap_or(free), "icon": text(payload, "icon").chars().take(8).collect::<String>()}));
        self.save(&state).then_some(id)
    }

    pub fn update(&self, id: &str, patch: &Value) -> bool {
        let mut state = self.state();
        let Some(item) = state["items"].as_array_mut().unwrap().iter_mut().find(|item| item["id"] == id) else { return false };
        let name = clean_name(text(patch, "name"));
        if !name.is_empty() {
            item["name"] = json!(name);
        }
        if let Some(color) = patch["color"].as_u64().filter(|c| *c < COLORS) {
            item["color"] = json!(color);
        }
        if let Some(icon) = patch["icon"].as_str() {
            item["icon"] = json!(icon.chars().take(8).collect::<String>());
        }
        self.save(&state)
    }

    pub fn remove(&self, id: &str) -> &'static str {
        let mut state = self.state();
        if id == DEFAULT || id == self.current || !valid_id(id) || !state["items"].as_array().unwrap().iter().any(|item| item["id"] == id) {
            return "denied";
        }
        if self.locked(id) {
            return "locked";
        }
        if self.running(id) {
            return "busy";
        }
        let (dir, trash) = (self.dir_of(id), self.dir_of(&format!("{id}.hapus")));
        // Windows menolak ganti nama selama berkasnya masih dipakai, jadi data tidak terhapus setengah.
        if dir.exists() && fs::rename(&dir, &trash).is_err() {
            return "busy";
        }
        state["items"].as_array_mut().unwrap().retain(|item| item["id"] != id);
        if state["last"] == id {
            state["last"] = json!(DEFAULT);
        }
        self.save(&state);
        let _ = fs::remove_dir_all(trash);
        "removed"
    }

    fn event_name(&self, id: &str) -> HSTRING {
        use std::hash::{DefaultHasher, Hash, Hasher};
        let mut hasher = DefaultHasher::new();
        self.root.to_string_lossy().to_lowercase().hash(&mut hasher);
        HSTRING::from(format!("Local\\PufutaraBrowser-{:x}-{id}", hasher.finish()))
    }

    /// Lepas penanda supaya proses pengganti bisa mengambil profil ini.
    pub fn release(handle: HANDLE) {
        let _ = unsafe { CloseHandle(handle) };
    }

    fn running(&self, id: &str) -> bool {
        unsafe { OpenEventW(EVENT_MODIFY_STATE, false, &self.event_name(id)).map(|h| CloseHandle(h)).is_ok() }
    }

    /// Adakah profil lain yang jendelanya terbuka? Tabnya bisa sedang meminjam mesin web profil ini.
    pub fn others_open(&self) -> bool {
        self.running(GUEST) || self.state()["items"].as_array().is_some_and(|items| items.iter().map(|item| text(item, "id")).any(|id| id != self.current && self.running(id)))
    }

    /// Hentikan mesin web lama yang masih memegang folder profil ini walau jendelanya sudah tidak ada.
    /// Hanya dipanggil setelah mesin baru ditolak: mesin dengan setelan lain tidak bisa dipakai bersama.
    pub fn free_engine(&self) -> bool {
        use windows::{core::PWSTR, Win32::System::{RestartManager::{RmEndSession, RmGetList, RmRegisterResources, RmStartSession, CCH_RM_SESSION_KEY, RM_PROCESS_INFO}, Threading::{OpenProcess, TerminateProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE}}};
        if self.others_open() {
            return false;
        }
        let lock = HSTRING::from(self.dir().join("WebView/EBWebView/lockfile").as_path());
        let (mut session, mut key) = (0, [0u16; CCH_RM_SESSION_KEY as usize + 1]);
        let (mut found, mut needed, mut count, mut reason) = ([RM_PROCESS_INFO::default(); 8], 0, 8, 0);
        let mut freed = false;
        unsafe {
            if RmStartSession(&mut session, None, PWSTR(key.as_mut_ptr())).is_err() {
                return false;
            }
            if RmRegisterResources(session, Some(&[windows::core::PCWSTR(lock.as_ptr())]), None, None).is_ok() && RmGetList(session, &mut needed, &mut count, Some(found.as_mut_ptr()), &mut reason).is_ok() {
                for item in &found[..count as usize] {
                    // Hanya mesin web; antivirus atau pencadangan yang sedang membaca berkasnya dibiarkan.
                    if !String::from_utf16_lossy(&item.strAppName).to_lowercase().contains("webview2") {
                        continue;
                    }
                    if let Ok(process) = OpenProcess(PROCESS_TERMINATE | PROCESS_SYNCHRONIZE, false, item.Process.dwProcessId) {
                        freed |= TerminateProcess(process, 0).is_ok() && WaitForSingleObject(process, 5000).0 == 0;
                        let _ = CloseHandle(process);
                    }
                }
            }
            let _ = RmEndSession(session);
        }
        freed
    }

    /// Titipkan tautan untuk jendela profil ini. Diambil lewat `take_links`.
    pub fn leave_link(&self, link: &str) {
        let _ = write_json(&self.dir().join("Tautan").join(format!("{}-{}.json", now_ms(), random_hex(4))), &json!(link));
    }

    fn link_files(&self) -> Vec<PathBuf> {
        let mut files: Vec<PathBuf> = fs::read_dir(self.dir().join("Tautan")).into_iter().flatten().flatten().map(|entry| entry.path()).filter(|file| file.extension().is_some_and(|kind| kind == "json")).collect();
        files.sort();
        files
    }

    /// Tautan yang menunggu, tanpa mengambilnya.
    pub fn waiting_links(&self) -> Vec<String> {
        self.link_files().iter().filter_map(|file| address(read_json(file)?.as_str()?)).collect()
    }

    pub fn take_links(&self) -> Vec<String> {
        self.link_files().into_iter().filter_map(|file| {
            let link = read_json(&file);
            fs::remove_file(&file).ok()?;
            address(link?.as_str()?)
        }).collect()
    }

    /// Mengembalikan penanda proses ini, atau None setelah membangunkan proses profil yang sudah berjalan.
    pub fn claim(&self) -> Option<HANDLE> {
        let name = self.event_name(&self.current);
        unsafe {
            if let Ok(handle) = OpenEventW(EVENT_MODIFY_STATE, false, &name) {
                if let Some(link) = target() {
                    self.leave_link(&link);
                }
                let _ = AllowSetForegroundWindow(u32::MAX);
                let _ = SetEvent(handle);
                let _ = CloseHandle(handle);
                // Jendela lama bisa sedang menutup saat ikonnya diklik lagi. Kalau penandanya hilang sebentar kemudian, proses ini yang membuka.
                if (0..20).all(|_| {
                    std::thread::sleep(std::time::Duration::from_millis(100));
                    self.running(&self.current)
                }) {
                    return None;
                }
            }
            CreateEventW(None, false, false, &name).ok()
        }
    }

    pub fn wipe_guest(&self) {
        let dir = self.dir_of(GUEST);
        // Proses WebView2 butuh sesaat untuk melepas berkasnya setelah jendela ditutup.
        for _ in 0..30 {
            if !dir.exists() || fs::remove_dir_all(&dir).is_ok() {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    }

    #[cfg(test)]
    pub fn test(root: PathBuf) -> Self {
        Self { root, current: DEFAULT.into(), custom_root: true }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profil_banyak_dan_impor_lama() {
        let base = std::env::temp_dir().join(format!("pufu-prof-{}", random_hex(4)));
        let old = base.join("lama");
        write_json(&old.join("profiles.json"), &json!({"last": "default", "items": [{"id": "default", "name": "Putra", "color": 2}, {"id": "aabbccddeeff", "name": "Sekolah", "color": 1}]})).unwrap();
        write_json(&old.join("Profiles/aabbccddeeff/bookmarks.json"), &json!([{"url": "https://a.id"}])).unwrap();

        let profiles = Profiles::test(base.join("baru"));
        profiles.import_old(&old);
        assert_eq!(profiles.name(), "Putra");
        assert!(profiles.root.join("Profiles/aabbccddeeff/bookmarks.json").exists() && old.join("profiles.json").exists());

        profiles.leave_link("https://a.id/1");
        profiles.leave_link("javascript:alert(1)");
        assert_eq!(profiles.waiting_links(), ["https://a.id/1"]);
        assert_eq!((profiles.take_links(), profiles.take_links().len()), (vec!["https://a.id/1".to_string()], 0));

        let lock = profiles.root.join("Profiles/aabbccddeeff/locks.json");
        write_json(&lock, &json!({"profile": true})).unwrap();
        assert_eq!(profiles.remove("aabbccddeeff"), "locked");
        fs::remove_file(lock).unwrap();

        for index in 0..20 {
            assert!(profiles.create(&json!({"name": format!("Profil {index}")})).is_some());
        }
        assert_eq!(profiles.list()["items"].as_array().unwrap().len(), 22);
        assert!(profiles.create(&json!({"name": "   "})).is_none());
        assert_eq!((profiles.remove(DEFAULT), profiles.remove("../../x"), profiles.remove("aabbccddeeff")), ("denied", "denied", "removed"));
        assert!(!profiles.root.join("Profiles/aabbccddeeff").exists());
        fs::remove_dir_all(base).unwrap();
    }
}
