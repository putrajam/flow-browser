#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![allow(unsafe_op_in_unsafe_fn)]
#![recursion_limit = "512"]
mod adblock;
mod bahasa;
mod agen;
mod cepat;
mod clip;
mod extensions;
mod guard;
mod ikon;
mod kerangka;
mod net;
mod profiles;
mod saringan;
mod scripts;
mod sinkron;
mod store;
mod tab;
mod taskbar;
mod update;
mod util;
mod utama;
mod vault;

use adblock::Adblock;
use extensions::Extensions;
use guard::Guard;
use profiles::Profiles;
use scripts::Scripts;
use serde_json::{json, Value};
use std::{borrow::Cow, cell::{OnceCell, RefCell}, collections::{BTreeMap, HashMap}, path::{Path, PathBuf}, rc::Rc, result::Result, sync::Arc};
use store::Store;
use tab::{Ctx, Ev, Tab, UserEvent, HOME};
use tao::{dpi::{LogicalSize, PhysicalPosition, PhysicalSize}, event::{Event, WindowEvent}, event_loop::{ControlFlow, EventLoopBuilder, EventLoopWindowTarget}, platform::{run_return::EventLoopExtRunReturn, windows::{WindowBuilderExtWindows, WindowExtWindows}}, window::{Fullscreen, ResizeDirection, Theme, Window, WindowBuilder, WindowId}};
use util::{is_http, now_ms, random_hex, text};
use vault::Vault;
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{core::{Interface, HSTRING}, Win32::{Foundation::{HANDLE, HWND}, Graphics::{Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND}, Gdi::*}, UI::{Input::KeyboardAndMouse::EnableWindow, Shell::{SHCreateStreamOnFileEx, ShellExecuteW}, WindowsAndMessaging::{SetWindowPos, ShowWindow, HWND_TOP, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_SHOWNOACTIVATE, SW_SHOWNORMAL}}}};
use wry::{http::Response, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

static UI: include_dir::Dir = include_dir::include_dir!("$CARGO_MANIFEST_DIR/ui");
/// Login terpisah per profil, termasuk yang utama. Sama dengan LOGINS di script.js.
const SLOTS: u8 = 3;
/// Awalan id tab sementara yang hanya menghapus data login yang tabnya tidak terbuka.
const CLEARING: &str = "hapus-";
/// Jeda sejak kiriman data terakhir sebelum tab boleh tidur, supaya unggahan bertahap tidak terputus.
const UPLOAD_MS: u64 = 120_000;
const DIALOG_REPEAT_MS: u64 = 1500;

/// UI ditanam di dalam exe. Halaman web hanya boleh meminta beranda dan bahan-bahannya.
/// Hemat memori: tab dari situs yang sama berbagi proses, cache dan buffer video dibatasi.
/// Berkas di atas seperdelapan cache tidak disimpan, jadi 256 MB supaya aset game 3D sampai 32 MB tidak diunduh ulang.
const ENGINE_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI --process-per-site --disk-cache-size=268435456 --mse-video-buffer-size-limit-mb=60 --mse-audio-buffer-size-limit-mb=6";

/// index.html dengan semua skripnya disatukan. Satu per satu, tiap berkas menunggu giliran di thread utama dan pembukaan jadi lama.
fn shell_page() -> &'static (String, String) {
    static PAGE: std::sync::OnceLock<(String, String)> = std::sync::OnceLock::new();
    PAGE.get_or_init(|| {
        let (mut page, mut code) = (String::new(), String::new());
        for line in UI.get_file("index.html").and_then(|file| file.contents_utf8()).unwrap_or("").lines() {
            match line.trim().strip_prefix("<script src=\"").and_then(|rest| rest.strip_suffix("\"></script>")) {
                Some(name) => {
                    code.push_str(&bahasa::file(name, UI.get_file(name).and_then(|file| file.contents_utf8()).unwrap_or("")));
                    code.push_str("\n;\n");
                }
                None => { page.push_str(line); page.push('\n'); }
            }
        }
        (bahasa::file("index.html", &page).replace("</body>", "<script src=\"semua.js\"></script></body>"), code)
    })
}

pub fn serve(path: &str, shell: bool) -> Response<Cow<'static, [u8]>> {
    let path = path.trim_start_matches('/');
    let public = matches!(path, "home.html" | "polaroid.css" | "address.js" | "suggest.js" | "suggest.css" | "tegel.js" | "avatars.js") || path.starts_with("assets/");
    let file = match path {
        "index.html" if shell => Some(Cow::Borrowed(shell_page().0.as_bytes())),
        "semua.js" if shell => Some(Cow::Borrowed(shell_page().1.as_bytes())),
        _ if shell || public => UI.get_file(path).map(|file| match file.contents_utf8().filter(|_| path.ends_with(".html") || path.ends_with(".js")).map(|source| bahasa::file(path, source)) {
            Some(Cow::Owned(text)) => Cow::Owned(text.into_bytes()),
            _ => Cow::Borrowed(file.contents()),
        }),
        _ => None,
    };
    let kind = match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "woff2" => "font/woff2",
        "ico" => "image/x-icon",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    };
    let (status, body) = file.map_or((404, Cow::Borrowed(&b""[..])), |body| (200, body));
    Response::builder().status(status).header("Content-Type", kind).body(body).unwrap()
}

pub fn background(dir: &Path) -> Response<Cow<'static, [u8]>> {
    let (status, body) = std::fs::read(dir.join("latar")).map_or((404, vec![]), |data| (200, data));
    Response::builder().status(status).header("Content-Type", "image/*").body(Cow::Owned(body)).unwrap()
}

struct Win {
    window: Window,
    shell: WebView,
    tabs: HashMap<String, Tab>,
    layout: Value,
    private: bool,
    closing: bool,
    minimized: bool,
    locked: bool,
    /// Tab yang sudah ditutup tapi unduhannya belum selesai. Kabar unduhan ikut mati kalau mesinnya dilepas.
    leaving: HashMap<String, Tab>,
    find: Option<ICoreWebView2Find>,
    /// Tab pertama yang dimuat sebelum UI siap. Kabarnya ditampung sampai UI mengambil alih tab itu.
    early: std::cell::RefCell<Option<Early>>,
    /// Halamannya sudah tampil lebih dulu; jangan disembunyikan selagi UI masih menunggu kabarnya.
    hold: bool,
}

struct Early {
    id: String,
    url: String,
    news: Vec<(String, Value)>,
    /// Letaknya di jendela; None kalau belum diketahui.
    place: Option<Value>,
}

/// Tab pertama yang akan dibuat UI (nomor urut dan alamatnya), mengikuti `init` di script.js. None kalau belum pasti.
fn first_tab(url: &str, links: &[String], tabs: &[Value], auto: bool, home: &str) -> Option<(usize, String)> {
    let kept = if auto { tabs.len() } else { 0 };
    match links {
        [link] => Some((kept + 1, link.clone())),
        [] if kept > 0 => {
            let at = tabs.iter().position(|tab| tab["active"] == true).unwrap_or(0);
            // Tab dengan login lain tidak boleh sempat dimuat memakai login utama.
            Some((at + 1, text(&tabs[at], "url").to_string())).filter(|(_, url)| is_http(url) && (tabs[at]["slot"].is_null() || tabs[at]["slot"] == 0))
        }
        [] => [url, home].into_iter().find(|url| !url.is_empty()).filter(|url| is_http(url)).map(|url| (1, url.to_string())),
        _ => None,
    }
}

fn engine_args(settings: &Value) -> String {
    let mut args = ENGINE_ARGS.to_string();
    for (on, extra) in [
        (settings["saveMemory"] != false, " --disable-gpu-rasterization"),
        (settings["stopAutoplay"] == true, " --autoplay-policy=user-gesture-required"),
        // Cache sebesar 1 byte membuat mesin menyimpannya di memori saja (diukur dengan alat/uji/performa.js). Ukuran yang terakhir yang dipakai.
        (settings["saveDisk"] == true, " --disk-cache-size=1 --disable-gpu-shader-disk-cache"),
        (settings["useGpu"] == false, " --disable-gpu"),
    ] {
        if on { args += extra }
    }
    args
}

fn tab_id(win: u32, order: usize) -> String {
    format!("tab-{}", win as usize * 100000 + order)
}

/// Semua yang menentukan letak halaman di jendela. Kalau berubah, letak yang disimpan tidak dipakai.
fn shape(settings: &Value, scale: f64) -> Value {
    json!([scale, settings["tabPosition"], settings["sideAuto"], settings["sideWidth"], settings["bookmarkBarVisible"], settings["uiScale"]])
}

struct Download {
    id: String,
    path: PathBuf,
    url: String,
    op: ICoreWebView2DownloadOperation,
    started: u64,
    owner: (u32, String),
    /// Terisi kalau unduhan ini diambil lewat banyak jalur; `op` hanya dijeda sebagai cadangan.
    fast: Option<Arc<cepat::Job>>,
    /// Hasil akhir jalur cepat, setelah berkas di tempatnya atau dibatalkan.
    ended: Option<&'static str>,
    note: String,
}

enum Pending {
    Dialog(ICoreWebView2ScriptDialogOpeningEventArgs, ICoreWebView2Deferral, u32, String),
    Permission(ICoreWebView2PermissionRequestedEventArgs, ICoreWebView2Deferral, bool),
    Password(Value),
    Opened(ICoreWebView2NewWindowRequestedEventArgs, ICoreWebView2Deferral),
    /// Skrip ingin menghubungi situs yang belum diizinkan.
    Script { win: u32, tab: String, script: String, context: i64, body: Value, host: String },
}

impl Win {
    /// Hanya tab yang terlihat yang digambar. Yang lain, dan semuanya saat jendela diminimalkan, melepas memorinya.
    fn show_tabs(&mut self) {
        let (views, covered) = (self.layout["views"].as_array().cloned().unwrap_or_default(), self.layout["hidden"] == true || self.minimized || self.locked);
        for (id, tab) in &mut self.tabs {
            let show = !covered && views.iter().any(|view| view["id"] == id.as_str());
            if show != tab.shown {
                tab.shown = show;
                let _ = tab.view.set_visible(show);
                let level = if show { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW };
                let _ = unsafe { tab.core.cast::<ICoreWebView2_19>().and_then(|c| c.SetMemoryUsageTargetLevel(level)) };
            }
        }
    }
}

/// Popup extension yang sedang terbuka.
struct Popup {
    window: Window,
    view: WebView,
    id: String,
    win: u32,
    right: i32,
    bottom: i32,
}

struct App {
    ctx: Rc<Ctx>,
    profiles: Profiles,
    store: Store,
    vault: Vault,
    extensions: Extensions,
    wins: HashMap<u32, Win>,
    downloads: Vec<Download>,
    clips: Vec<clip::Clip>,
    scripts: Scripts,
    pending: HashMap<String, Pending>,
    seq: u32,
    blocked: u64,
    popup: Option<Popup>,
    /// Popup yang baru ditinggal, dan kapan.
    popup_left: Option<(String, std::time::Instant)>,
    extensions_ready: bool,
    update: Value,
    restart: bool,
    restore: bool,
    /// Daftar tab tiap jendela. Disimpan bersama, supaya jendela kedua tidak menimpa yang pertama.
    sessions: BTreeMap<u32, Value>,
    /// Penanda bahwa profil ini sedang terbuka.
    signal: Option<HANDLE>,
}

impl App {
    fn theme(&self) -> wry::Theme {
        match text(&self.store.settings, "theme") {
            "light" => wry::Theme::Light,
            "dark" => wry::Theme::Dark,
            _ => wry::Theme::Auto,
        }
    }

    fn new_window(&mut self, target: &EventLoopWindowTarget<UserEvent>, private: bool, url: &str, adopt: Option<Adopt>) -> Result<(), String> {
        self.seq += 1;
        let win = self.seq;
        let mut builder = WindowBuilder::new()
            .with_title("Flow Browser")
            .with_decorations(false)
            .with_undecorated_shadow(true)
            .with_min_inner_size(LogicalSize::new(640.0, 420.0))
            .with_inner_size(LogicalSize::new(1280.0, 800.0))
            .with_visible(false);
        let saved = self.store.window().unwrap_or(json!({}));
        // Ukuran hanya dipulihkan untuk jendela pertama; berikutnya memakai posisi bawaan supaya tidak menumpuk.
        if self.wins.is_empty() {
            if let (Some(w), Some(h)) = (saved["width"].as_f64(), saved["height"].as_f64()) {
                builder = builder.with_inner_size(LogicalSize::new(w, h));
            }
        }
        if let Some(adopt) = &adopt {
            builder = builder.with_position(adopt.at).with_inner_size(adopt.size);
        }
        // Uji otomatis membuka jendelanya di luar layar, supaya tidak mengganggu orang yang sedang memakai komputer.
        #[cfg(debug_assertions)]
        if std::env::var_os("FLOW_LUAR").is_some() {
            builder = builder.with_position(tao::dpi::PhysicalPosition::new(-9000, 0)).with_focused(false);
        }
        let picker = self.profiles.current == profiles::PICKER;
        if picker {
            builder = builder.with_inner_size(LogicalSize::new(980.0, 680.0));
        }
        let welcome = !picker && !private && !self.profiles.is_guest() && adopt.is_none() && self.store.settings["welcomed"] != true;
        if welcome {
            builder = builder.with_inner_size(LogicalSize::new(640.0, 520.0));
        }
        let window = builder.build(target).map_err(|e| e.to_string())?;
        taskbar::dress(&window, &self.profiles);
        if adopt.is_none() {
            center(&window, self.wins.len() as i32);
        }
        if self.wins.is_empty() && !picker && !welcome && saved["maximized"] == true {
            window.set_maximized(true);
        }
        // Jendela tampil dulu, mesin web menyusul, supaya terasa langsung terbuka.
        let dark = private || match self.theme() { wry::Theme::Light => false, wry::Theme::Dark => true, _ => window.theme() == Theme::Dark };
        window.set_background_color(Some(if dark { (15, 15, 15, 255) } else { (236, 236, 234, 255) }));
        window.set_visible(true);
        let locked = self.ctx.guard.borrow().locked;
        if !picker && !locked {
            let settings = &self.store.settings;
            let kind = if welcome { kerangka::Kind::Welcome } else { kerangka::Kind::Browser { side: match (settings["tabPosition"] == "samping", &settings["sideAuto"]) { (false, _) => 0, (_, Value::String(_)) => 6, (_, Value::Bool(true)) => 52, _ => settings["sideWidth"].as_i64().unwrap_or(210).clamp(150, 340) as i32 }, bookmarks: settings["bookmarkBarVisible"] == true, left: settings["homeLayout"] == "kiri" } };
            kerangka::draw(HWND(window.hwnd() as _), window.scale_factor(), dark, &kind);
        }
        let ready_tab = !picker && !locked && !welcome && adopt.is_none();
        let auto = self.restore || self.store.settings["restoreMode"] == "otomatis";

        let config = json!({"version": env!("CARGO_PKG_VERSION"), "exe": util::installed_exe().unwrap_or_default(), "isPrivate": private, "isGuest": self.profiles.is_guest(), "win": win, "locked": self.ctx.guard.borrow().locked, "openUrl": url, "adopt": adopt.map(|adopt| adopt.info), "certs": self.ctx.certs.borrow().iter().collect::<Vec<_>>(), "welcome": welcome, "look": {"theme": self.store.settings["theme"], "language": bahasa::code()}, "restore": std::mem::take(&mut self.restore)});
        let page = if picker { "http://pufu.localhost/picker.html" } else { "http://pufu.localhost/index.html" };
        let (ctx, icons) = (self.ctx.clone(), self.ctx.dir.clone());
        let env = self.ctx.env.get().cloned().ok_or("mesin web belum siap")?;
        // Tab pertama dibuat dan dimuat SEBELUM UI, karena halamannya yang ditunggu orang. UI mengambil alih lewat "create" dengan id yang sama (App.tabSeq).
        let first = if ready_tab { self.open_first(win, &window, url, private, auto, &saved) } else { None };
        let shell = WebViewBuilder::new()
            .with_environment(env)
            .with_visible(first.is_none())
            .with_profile_name("shell")
            .with_theme(match text(&self.store.settings, "theme") { "light" => wry::Theme::Light, "dark" => wry::Theme::Dark, _ => wry::Theme::Auto })
            .with_browser_accelerator_keys(false)
            .with_default_context_menus(false)
            .with_devtools(cfg!(debug_assertions))
            .with_custom_protocol("pufu".into(), move |_, request| {
                let path = request.uri().path();
                if let Some(id) = path.strip_prefix("/ikon-extension/") {
                    return Extensions::new(icons.join("Extensions")).icon(id).map_or_else(|| serve("", true), |icon| Response::new(Cow::Owned(icon)));
                }
                path.strip_prefix("/ikon/").map_or_else(|| serve(path, true), |host| ikon::serve(&icons, host, request.uri().query() == Some("ambil")))
            })
            .with_navigation_handler(move |url| url == page)
            .with_initialization_script(format!("window.PUFU_CONFIG = {config};"))
            .with_ipc_handler(move |request| ctx.send(Ev::Shell(win, request.body().clone())))
            .with_url(page)
            .build(&window)
            .map_err(|e| e.to_string())?;
        unsafe {
            if let Ok(settings) = shell.webview().Settings().and_then(|s| s.cast::<ICoreWebView2Settings9>()) {
                let _ = settings.SetIsNonClientRegionSupportEnabled(true);
            }
        }
        let _ = shell.zoom(self.store.settings["uiScale"].as_f64().unwrap_or(100.0).clamp(75.0, 150.0) / 100.0);
        self.wins.insert(win, Win { window, shell, tabs: HashMap::new(), layout: Value::Null, private, closing: false, minimized: false, locked: self.ctx.guard.borrow().locked, leaving: HashMap::new(), find: None, early: Default::default(), hold: false });
        if let Some((id, tab, early)) = first {
            if let Some(w) = self.wins.get_mut(&win) {
                // UI dibuat belakangan, jadi jendelanya sempat berada di atas.
                let _ = unsafe { SetWindowPos(HWND(tab.view.hwnd().0 as _), Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) };
                let _ = w.shell.set_visible(true);
                w.early.replace(early);
                w.tabs.insert(id, tab);
            }
        }
        Ok(())
    }

    fn open_first(&mut self, win: u32, window: &Window, url: &str, private: bool, auto: bool, saved: &Value) -> Option<(String, Tab, Option<Early>)> {
        let (links, session) = if private { (vec![], json!({})) } else { (self.profiles.waiting_links(), self.store.session()) };
        let home = match text(&self.store.settings, "homepage") { "" => text(saved, "home"), own => own };
        let first = first_tab(url, &links, session["tabs"].as_array().map_or(&[], Vec::as_slice), auto, if private { "" } else { home });
        let (order, address) = first.unwrap_or((1, String::new()));
        let id = tab_id(win, order);
        let scripts = if private { vec![] } else { self.scripts.sources() };
        let tab = tab::create(&self.ctx, window, win, &id, "", private, 0, self.theme(), self.store.settings["forceDark"] == true, &scripts, None).ok()?;
        if address.is_empty() {
            return Some((id, tab, None));
        }
        // Halaman ini tidak boleh lolos dari saringan hanya karena dimuat lebih awal.
        if self.wins.is_empty() && self.store.settings["filterLists"] == true && self.store.settings["adblockEnabled"] == true {
            for _ in 0..30 {
                if self.take_filters() || !update::loading() { break }
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
        }
        // Letak terakhir halaman hanya dipakai kalau susunan jendelanya masih sama.
        let (inner, area) = (window.inner_size(), [0, 1, 2, 3].map(|i| saved["area"][i].as_i64().unwrap_or(-1)));
        let (width, height) = (inner.width as i64 - area[0] - area[2], inner.height as i64 - area[1] - area[3]);
        let place = (!area.contains(&-1) && width >= 100 && height >= 100 && saved["shape"] == shape(&self.store.settings, window.scale_factor()))
            .then(|| json!({"views": [{"id": id, "x": area[0], "y": area[1], "w": width, "h": height}], "holes": []}));
        if place.is_some() {
            let _ = tab.view.set_bounds(wry::Rect { position: PhysicalPosition::new(area[0] as i32, area[1] as i32).into(), size: PhysicalSize::new(width as u32, height as u32).into() });
            let (hwnd, controller) = (tab.view.hwnd().0 as isize, tab.view.controller());
            self.ctx.first.replace(Some(Box::new(move || unsafe {
                let _ = ShowWindow(HWND(hwnd as _), SW_SHOWNOACTIVATE);
                let _ = controller.SetIsVisible(true);
            })));
        }
        unsafe { tab.core.Navigate(&HSTRING::from(address.as_str())) }.ok()?;
        Some((id, tab, Some(Early { id: tab_id(win, order), url: address, news: vec![], place })))
    }

    fn take_filters(&mut self) -> bool {
        let Some(lists) = update::take_lists() else { return false };
        if self.store.settings["filterLists"] == true { self.ctx.adblock.borrow_mut().lists = Some(lists.into()) }
        true
    }

    fn sync_on(&self) -> bool {
        !self.profiles.is_guest() && sinkron::status(&self.profiles.dir())["on"] == true
    }

    fn sync(&self) {
        sinkron::run(self.profiles.dir(), sinkron::snapshot(&self.store), self.ctx.proxy.clone());
    }

    fn emit(&self, win: u32, channel: &str, payload: &Value) {
        if let Some(w) = self.wins.get(&win) {
            if let Some(early) = w.early.borrow_mut().as_mut().filter(|_| ["tab-event", "permission-request", "js-dialog", "open-url-in-new-tab", "home-command"].contains(&channel)) {
                early.news.push((channel.into(), payload.clone()));
                return;
            }
            let _ = w.shell.evaluate_script(&format!("window.pufuEmit&&pufuEmit({},{})", json!(channel), bahasa::reply(payload)));
        }
    }

    fn broadcast(&self, channel: &str, payload: &Value) {
        self.wins.keys().for_each(|win| self.emit(*win, channel, payload));
    }

    fn close(&mut self, win: u32) {
        if let Some(w) = self.wins.remove(&win) {
            if !self.restart && !self.wins.is_empty() && self.sessions.remove(&win).is_some() {
                self.save_sessions();
            }
            if !w.private {
                let maximized = w.window.is_maximized();
                let size = w.window.inner_size().to_logical::<f64>(w.window.scale_factor());
                let mut state = self.store.window().unwrap_or(json!({}));
                state["maximized"] = json!(maximized);
                if !maximized && w.window.fullscreen().is_none() {
                    state["width"] = json!(size.width);
                    state["height"] = json!(size.height);
                }
                // Letak halaman diingat, supaya lain kali halamannya bisa tampil sebelum UI siap.
                if let (false, false, None, Some([view])) = (w.minimized, w.layout["hidden"] == true, w.window.fullscreen(), w.layout["views"].as_array().map(Vec::as_slice)) {
                    let (n, inner) = (|key: &str| view[key].as_i64().unwrap_or(0), w.window.inner_size());
                    state["area"] = json!([n("x"), n("y"), inner.width as i64 - n("x") - n("w"), inner.height as i64 - n("y") - n("h")]);
                    state["shape"] = shape(&self.store.settings, w.window.scale_factor());
                }
                self.store.save_window(&state);
            }
            // Mesin web butuh sampai beberapa detik untuk berhenti. Tanpa ini, membuka lagi dalam jeda itu tidak memunculkan apa pun.
            // Profil tamu menunggu sampai foldernya selesai dihapus.
            if self.wins.is_empty() && !self.profiles.is_guest() {
                self.signal.take().into_iter().for_each(Profiles::release);
            }
        }
    }

    fn save_sessions(&self) {
        let tabs: Vec<Value> = self.sessions.values().flat_map(|tabs| tabs.as_array().cloned().unwrap_or_default()).collect();
        self.store.save_session(&json!(tabs));
    }

    /// Pindahkan tab hidup ke jendela lain. Halamannya tidak dimuat ulang, jadi video dan isian tetap jalan.
    /// `how`: "baru", "utama" (jendela paling awal), atau "lepas" (di bawah kursor setelah ditarik).
    fn move_tab(&mut self, target: &EventLoopWindowTarget<UserEvent>, win: u32, id: &str, info: &Value, how: &str) -> bool {
        use windows::Win32::UI::{Input::KeyboardAndMouse::{GetAsyncKeyState, VK_ESCAPE}, WindowsAndMessaging::{GetAncestor, GetCursorPos, WindowFromPoint, GA_ROOT}};
        let Some(source) = self.wins.get(&win) else { return false };
        let (private, scale) = (source.private, source.window.scale_factor());
        let size = if source.window.is_maximized() { LogicalSize::new(1100.0, 720.0).to_physical(scale) } else { source.window.inner_size() };
        let mut at = source.window.outer_position().map(|p| PhysicalPosition::new(p.x + 40, p.y + 40)).unwrap_or_default();
        let mut dest = None;
        if how == "utama" {
            dest = self.wins.iter().filter(|(other, w)| **other != win && w.private == private).map(|(other, _)| *other).min();
            if dest.is_none() {
                return false;
            }
        }
        if how == "lepas" {
            if unsafe { GetAsyncKeyState(VK_ESCAPE.0 as i32) } != 0 {
                return false;
            }
            let mut point = Default::default();
            let _ = unsafe { GetCursorPos(&mut point) };
            let root = unsafe { GetAncestor(WindowFromPoint(point), GA_ROOT) }.0 as isize;
            // Dilepas di deretan tab jendela lain berarti digabung ke sana.
            dest = self.wins.iter().find(|(other, w)| **other != win && w.private == private && w.window.hwnd() as isize == root && w.window.outer_position().is_ok_and(|p| point.y - p.y < (100.0 * scale) as i32)).map(|(other, _)| *other);
            at = PhysicalPosition::new(point.x - (120.0 * scale) as i32, point.y - (18.0 * scale) as i32);
        }
        if dest.is_none() && info["only"] == true {
            return false;
        }
        let live = source.tabs.contains_key(id);
        let url = text(info, "url");
        let to = match dest {
            Some(to) => to,
            None => {
                let adopt = Adopt { info: if live { info.clone() } else { Value::Null }, at, size };
                if self.new_window(target, private, url, Some(adopt)).is_err() {
                    return false;
                }
                self.seq
            }
        };
        if live {
            let Some(source) = self.wins.get_mut(&win) else { return false };
            source.find = None;
            let Some(mut tab) = source.tabs.remove(id) else { return false };
            let Some(next) = self.wins.get_mut(&to) else { return false };
            let _ = tab.view.set_visible(false);
            let _ = tab.view.reparent(next.window.hwnd());
            tab.shown = false;
            tab.home.set(to);
            next.tabs.insert(id.into(), tab);
            next.layout = Value::Null;
            self.downloads.iter_mut().filter(|d| d.owner == (win, id.to_string())).for_each(|d| d.owner.0 = to);
            if dest.is_some() {
                self.emit(to, "tab-adopted", info);
            }
        } else if dest.is_some() {
            self.emit(to, "open-url-in-new-tab", &json!({"url": url}));
        }
        if let Some(next) = self.wins.get(&to) {
            next.window.set_minimized(false);
            next.window.set_focus();
        }
        true
    }

    /// Letakkan tab yang terlihat di tempatnya, dan lubangi di tempat menu atau dialog tampil supaya tidak tertutup.
    /// Halaman pertama sudah ditampilkan mesinnya sendiri (`Ctx.first`); di sini keadaannya dicatat.
    fn show_early(&mut self, win: u32, tab: &str) {
        let Some(w) = self.wins.get_mut(&win).filter(|w| !w.hold) else { return };
        let Some(place) = w.early.borrow().as_ref().filter(|early| early.id == tab).and_then(|early| early.place.clone()) else { return };
        w.hold = true;
        self.layout(win, place);
    }

    fn layout(&mut self, win: u32, layout: Value) {
        let Some(w) = self.wins.get_mut(&win) else { return };
        if w.layout == layout {
            return;
        }
        let n = |value: &Value| value.as_f64().unwrap_or(0.0).round() as i32;
        for view in layout["views"].as_array().into_iter().flatten() {
            let Some(tab) = w.tabs.get(text(view, "id")) else { continue };
            let (left, top, width, height) = (n(&view["x"]), n(&view["y"]), n(&view["w"]).max(1), n(&view["h"]).max(1));
            let _ = tab.view.set_bounds(wry::Rect { position: PhysicalPosition::new(left, top).into(), size: PhysicalSize::new(width as u32, height as u32).into() });
            let hwnd = HWND(tab.view.hwnd().0 as _);
            unsafe {
                // Lubang dikirim dalam koordinat jendela; yang tidak menyentuh halaman ini dilewati.
                let holes: Vec<[i32; 5]> = layout["holes"].as_array().into_iter().flatten().map(|hole| { let [x, y, w, h, r] = [0, 1, 2, 3, 4].map(|i| n(&hole[i])); [x - left, y - top, w, h, r] })
                    .filter(|[x, y, w, h, _]| *x < width && *y < height && x + w > 0 && y + h > 0).collect();
                if holes.is_empty() {
                    SetWindowRgn(hwnd, None, true);
                } else {
                    let region = CreateRectRgn(0, 0, width, height);
                    for [x, y, w, h, r] in holes {
                        let cut = CreateRoundRectRgn(x, y, x + w + 1, y + h + 1, r * 2, r * 2);
                        CombineRgn(Some(region), Some(region), Some(cut), RGN_DIFF);
                        let _ = DeleteObject(cut.into());
                    }
                    SetWindowRgn(hwnd, Some(region), true);
                }
                let _ = EnableWindow(hwnd, layout["modal"] != true);
            }
        }
        w.layout = layout;
        w.show_tabs();
    }

    fn download_dir(&self) -> PathBuf {
        let chosen = PathBuf::from(text(&self.store.settings, "downloadDirectory"));
        if chosen.is_dir() { chosen } else { PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default()).join("Downloads") }
    }

    fn free_path(&self, name: &str) -> PathBuf {
        let (dir, name) = (self.download_dir(), Path::new(name));
        let (stem, ext) = (name.file_stem().unwrap_or_default().to_string_lossy().to_string(), name.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
        let taken = |path: &Path| path.exists() || self.downloads.iter().any(|d| d.path == path);
        (0..).map(|n| dir.join(if n == 0 { format!("{stem}{ext}") } else { format!("{stem} ({n}){ext}") })).find(|p| !taken(p)).unwrap()
    }

    fn list_downloads(&self) -> Value {
        let files = self.downloads.iter().rev().map(|d| unsafe {
            if let Some(job) = &d.fast {
                let (received, total) = (job.received(), job.total());
                return json!({"id": d.id, "name": d.path.file_name().unwrap_or_default().to_string_lossy(), "url": d.url, "state": d.ended.unwrap_or("progressing"), "paused": d.ended.is_none() && job.paused(), "received": received, "total": total, "percent": received * 100 / total, "startedAt": d.started, "lanes": job.lanes(), "note": d.note});
            }
            let op = &d.op;
            let state: COREWEBVIEW2_DOWNLOAD_STATE = value_of!(op.State);
            let (received, total): (i64, i64) = (value_of!(op.BytesReceived), value_of!(op.TotalBytesToReceive));
            let reason: COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON = value_of!(op.InterruptReason);
            let paused = reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED;
            let state = match state {
                COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED => "completed",
                COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS => "progressing",
                _ if paused => "progressing",
                _ if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED => "cancelled",
                _ => "interrupted",
            };
            json!({"id": d.id, "name": d.path.file_name().unwrap_or_default().to_string_lossy(), "url": d.url, "state": state, "paused": paused, "received": received, "total": total.max(0), "percent": if total > 0 { received * 100 / total } else { 0 }, "startedAt": d.started})
        });
        let mut all: Vec<Value> = files.chain(self.clips.iter().map(clip::Clip::json)).collect();
        all.sort_by_key(|item| std::cmp::Reverse(item["startedAt"].as_u64()));
        json!(all)
    }

    /// Tab mana saja yang unduhannya masih berjalan atau dijeda.
    fn downloading(&self) -> Vec<(u32, String)> {
        let states = self.list_downloads();
        states.as_array().into_iter().flatten().filter(|state| state["state"] == "progressing").filter_map(|state| self.downloads.iter().find(|d| state["id"] == d.id.as_str())).map(|d| d.owner.clone()).collect()
    }

    fn start_download(&mut self, owner: (u32, String), args: ICoreWebView2DownloadStartingEventArgs, deferral: ICoreWebView2Deferral) {
        unsafe {
            let suggested = PathBuf::from(text_of!(args.ResultFilePath));
            // "Simpan gambar sebagai" sudah menanyakan tempatnya. Tandanya: usulannya bukan di folder unduhan mesin web.
            let usual = self.wins.get(&owner.0).and_then(|w| w.tabs.get(&owner.1)).and_then(|tab| tab.core.cast::<ICoreWebView2_13>().ok()?.Profile().ok()).map(|profile| PathBuf::from(text_of!(profile.DefaultDownloadFolderPath)));
            let chosen = usual.is_some_and(|usual| suggested.parent().is_some_and(|parent| parent != usual));
            let mut path = if chosen { suggested } else { self.free_path(&suggested.file_name().unwrap_or_default().to_string_lossy()) };
            if !chosen && self.store.settings["askWhereToSave"] == true {
                match rfd::FileDialog::new().set_directory(self.download_dir()).set_file_name(path.file_name().unwrap_or_default().to_string_lossy()).save_file() {
                    Some(chosen) => path = chosen,
                    None => {
                        let _ = args.SetCancel(true);
                        let _ = deferral.Complete();
                        return;
                    }
                }
            }
            let _ = args.SetResultFilePath(&HSTRING::from(path.as_os_str()));
            if let Ok(op) = args.DownloadOperation() {
                let mut token = 0i64;
                let ctx = self.ctx.clone();
                let _ = op.add_StateChanged(&StateChangedEventHandler::create(Box::new(move |_, _| { ctx.send(Ev::DownloadTick); Ok(()) })), &mut token);
                let (ctx, mut last) = (self.ctx.clone(), 0);
                let _ = op.add_BytesReceivedChanged(&BytesReceivedChangedEventHandler::create(Box::new(move |_, _| {
                    if now_ms() - last > 250 {
                        last = now_ms();
                        ctx.send(Ev::DownloadTick);
                    }
                    Ok(())
                })), &mut token);
                let (id, url, total): (_, _, i64) = (format!("dl-{}", random_hex(4)), text_of!(op.Uri), value_of!(op.TotalBytesToReceive));
                self.try_fast(&owner, &id, &url, total);
                self.downloads.push(Download { id, path, url, op, started: now_ms(), owner, fast: None, ended: None, note: String::new() });
            }
            let _ = deferral.Complete();
        }
        self.broadcast("downloads-changed", &self.list_downloads());
    }

    /// Tanyakan apakah server mau melayani banyak jalur. Unduhan biasa tetap jalan selama menunggu jawabannya.
    fn try_fast(&self, owner: &(u32, String), id: &str, url: &str, total: i64) {
        let lanes = self.store.settings["downloadLanes"].as_u64().unwrap_or(8);
        let Some(tab) = self.wins.get(&owner.0).and_then(|w| w.tabs.get(&owner.1).or(w.leaving.get(&owner.1))) else { return };
        if lanes < 2 || total < cepat::MIN_SIZE as i64 || !is_http(url) { return }
        let (proxy, id, url) = (self.ctx.proxy.clone(), id.to_string(), url.to_string());
        unsafe {
            let agent = tab.core.Settings().and_then(|s| s.cast::<ICoreWebView2Settings2>()).map(|s| text_of!(s.UserAgent)).unwrap_or_default();
            let Ok(manager) = tab.core.cast::<ICoreWebView2_2>().and_then(|c| c.CookieManager()) else { return };
            let address = HSTRING::from(&url);
            let _ = manager.GetCookies(&address, &GetCookiesCompletedHandler::create(Box::new(move |_, list| {
                let mut cookies = vec![];
                if let Some(list) = list {
                    let count: u32 = value_of!(list.Count);
                    for index in 0..count {
                        let cookie = list.GetValueAtIndex(index)?;
                        cookies.push(format!("{}={}", text_of!(cookie.Name), text_of!(cookie.Value)));
                    }
                }
                let mut headers = vec![("User-Agent".to_string(), agent.clone()), ("Accept".into(), "*/*".into()), ("Accept-Encoding".into(), "identity".into())];
                if !cookies.is_empty() { headers.push(("Cookie".into(), cookies.join("; "))) }
                cepat::check(proxy.clone(), id.clone(), url.clone(), headers, total as u64);
                Ok(())
            })));
        }
    }

    fn fast_news(&mut self, id: &str, news: cepat::News) {
        let (proxy, lanes) = (self.ctx.proxy.clone(), self.store.settings["downloadLanes"].as_u64().unwrap_or(8) as usize);
        let Some(d) = self.downloads.iter_mut().find(|d| d.id == id) else { return };
        match (news, &d.fast) {
            (cepat::News::Ready(source), None) => unsafe {
                let op = d.op.clone();
                let (state, received, total): (COREWEBVIEW2_DOWNLOAD_STATE, i64, i64) = (value_of!(op.State), value_of!(op.BytesReceived), value_of!(op.TotalBytesToReceive));
                // Sudah hampir selesai atau dijeda pengguna: biarkan cara biasa.
                if state == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS && received < total / 2 && d.op.Pause().is_ok() {
                    let job = Arc::new(cepat::Job::new(source, lanes, &d.path));
                    job.run(proxy, id.into());
                    d.fast = Some(job);
                }
            },
            (cepat::News::Complete, Some(job)) => {
                let _ = unsafe { d.op.Cancel() };
                job.save(proxy, id.into(), d.path.clone());
            }
            (cepat::News::Saved(path), _) => (d.path, d.ended) = (path, Some("completed")),
            (cepat::News::Failed(error), Some(job)) => {
                let complete = job.received() == job.total();
                job.cancel();
                // Berkasnya sudah lengkap tapi ditolak atau tidak bisa disimpan: jangan diunduh ulang diam-diam.
                if complete { (d.ended, d.note) = (Some("interrupted"), error) } else {
                    d.fast = None;
                    let _ = unsafe { d.op.Resume() };
                }
            }
            _ => {}
        }
        self.ctx.send(Ev::DownloadTick);
    }

    fn download_action(&mut self, id: &str, action: &str) {
        if let Some(index) = self.clips.iter().position(|c| c.id == id) {
            let clip = &self.clips[index];
            match action {
                "cancel" => clip.cancel.store(true, std::sync::atomic::Ordering::Relaxed),
                "open" => shell_open(&clip.path.to_string_lossy(), ""),
                "show" => shell_open("explorer.exe", &format!("/select,\"{}\"", clip.path.display())),
                "pause" | "resume" => {}
                _ => { clip.cancel.store(true, std::sync::atomic::Ordering::Relaxed); self.clips.remove(index); }
            }
            self.ctx.send(Ev::DownloadTick);
            return;
        }
        let Some(index) = self.downloads.iter().position(|d| d.id == id) else { return };
        let d = &mut self.downloads[index];
        if let (Some(job), None) = (&d.fast, d.ended) {
            match action {
                "pause" => job.pause(),
                "resume" => job.resume(self.ctx.proxy.clone(), id.into()),
                "cancel" | "remove" => {
                    job.cancel();
                    let _ = unsafe { d.op.Cancel() };
                    d.ended = Some("cancelled");
                }
                _ => {}
            }
            self.ctx.send(Ev::DownloadTick);
            return;
        }
        unsafe {
            let _ = match action {
                "pause" => d.op.Pause(),
                "resume" => d.op.Resume(),
                "cancel" => d.op.Cancel(),
                "open" => { shell_open(&d.path.to_string_lossy(), ""); Ok(()) }
                "show" => { shell_open("explorer.exe", &format!("/select,\"{}\"", d.path.display())); Ok(()) }
                _ => { self.downloads.remove(index); Ok(()) }
            };
        }
        self.ctx.send(Ev::DownloadTick);
    }

    fn start_clip(&mut self, url: &str, kind: &str) -> Value {
        if !is_http(url) || url::Url::parse(url).is_err() {
            return json!({"error": "Tautan itu bukan alamat web."});
        }
        let clip = clip::Clip { id: format!("dl-{}", random_hex(4)), url: url.into(), name: tab::host(url), state: "progressing", percent: 0, path: PathBuf::new(), started: now_ms(), note: "Mencari video".into(), cancel: Default::default() };
        clip::start(self.ctx.proxy.clone(), self.profiles.root.clone(), &clip, kind.into(), self.download_dir());
        self.clips.push(clip);
        self.ctx.send(Ev::DownloadTick);
        json!({"ok": true})
    }

    /// Saran dari mesin pencari yang dipilih. Mati di jendela privat dan kalau pengguna mematikannya.
    fn web_suggest(&self, win: u32, tab: Option<String>, id: u64, query: &str) -> bool {
        let settings = &self.store.settings;
        let source = text(settings, "suggestEngine");
        let template = match if source.is_empty() { text(settings, "searchEngine") } else { source } {
            "google" => "https://suggestqueries.google.com/complete/search?client=firefox&ie=utf-8&oe=utf-8&hl=id&q=%s",
            "bing" => "https://www.bing.com/osjson.aspx?query=%s",
            "duckduckgo" => "https://duckduckgo.com/ac/?type=list&q=%s",
            "brave" => "https://search.brave.com/api/suggest?q=%s",
            "ecosia" => "https://ac.ecosia.org/autocomplete?type=list&q=%s",
            "yahoo" => "https://search.yahoo.com/sugg/gossip/gossip-us-ura/?output=fxjson&command=%s",
            _ => return false,
        };
        if settings["searchSuggest"] == false || self.wins.get(&win).is_none_or(|w| w.private) || query.trim().is_empty() || query.chars().count() > 100 {
            return false;
        }
        let (url, query, proxy) = (template.replace("%s", &url::form_urlencoded::byte_serialize(query.as_bytes()).collect::<String>()), query.to_string(), self.ctx.proxy.clone());
        std::thread::spawn(move || {
            let found: Value = net::get(&url, 256 * 1024).ok().and_then(|body| serde_json::from_slice(&body).ok()).unwrap_or(Value::Null);
            let list: Vec<&str> = found[1].as_array().into_iter().flatten().filter_map(Value::as_str).take(8).collect();
            let _ = proxy.send_event(UserEvent(Ev::Suggest { win, tab, id, query, list: json!(list) }));
        });
        true
    }

    /// Skrip berubah: daftarkan ulang di semua tab biasa. Halaman yang sedang terbuka perlu dimuat ulang.
    fn sync_scripts(&mut self) {
        let sources = self.scripts.sources();
        for w in self.wins.values_mut().filter(|w| !w.private) {
            for (id, tab) in w.tabs.iter_mut().filter(|(_, tab)| !tab.private) {
                tab.set_scripts(&self.ctx, id, &sources);
            }
        }
        self.broadcast("extensions-changed", &Value::Null);
    }

    fn script_message(&mut self, win: u32, tab: String, script: String, context: i64, body: Value) {
        let Some(item) = self.scripts.find(&script).filter(|item| item["enabled"] == true) else { return };
        let n = body["n"].clone();
        match text(&body, "c") {
            "values" => self.ctx.send(Ev::ScriptReply { win, tab, context, n, value: self.scripts.values(&script) }),
            "set" => self.scripts.set_value(&script, text(&body, "key"), Some(body["value"].clone())),
            "del" => self.scripts.set_value(&script, text(&body, "key"), None),
            "open" if is_http(text(&body, "url")) => self.emit(win, "open-url-in-new-tab", &json!({"url": body["url"], "background": body["background"]})),
            "toast" => self.emit(win, "script-toast", &json!({"text": text(&body, "text").chars().take(200).collect::<String>()})),
            "xhr" => {
                let Some(core) = self.wins.get(&win).and_then(|w| w.tabs.get(&tab)).map(|t| t.core.clone()) else { return };
                let page = tab::host(&unsafe { text_of!(core.Source) });
                let host = tab::host(text(&body, "url"));
                if !self.scripts.may_fetch(&script) || host.is_empty() {
                    self.ctx.send(Ev::ScriptReply { win, tab, context, n, value: json!({"error": "Skrip ini tidak punya izin GM_xmlhttpRequest."}) });
                } else if scripts::connects(item, &page, &host) {
                    self.script_fetch(win, tab, &script, context, body, page);
                } else {
                    let (id, name) = (random_hex(6), text(item, "name").to_string());
                    self.pending.insert(id.clone(), Pending::Script { win, tab, script, context, body, host: host.clone() });
                    self.focus_shell(win);
                    self.emit(win, "permission-request", &json!({"id": id, "permission": "script-connect", "origin": host, "originKey": name}));
                }
            }
            _ => {}
        }
    }

    fn script_fetch(&self, win: u32, tab: String, script: &str, context: i64, body: Value, page: String) {
        let Some(item) = self.scripts.find(script).cloned() else { return };
        let proxy = self.ctx.proxy.clone();
        std::thread::spawn(move || {
            use std::fmt::Write;
            let headers: Vec<(String, String)> = body["headers"].as_array().into_iter().flatten().filter_map(|h| Some((h[0].as_str()?.to_string(), h[1].as_str()?.to_string()))).collect();
            let method: String = text(&body, "method").chars().filter(char::is_ascii_alphabetic).collect::<String>().to_uppercase();
            let allow = |url: &url::Url| url.host_str().is_some_and(|host| scripts::connects(&item, &page, host));
            let value = match net::request(&method, text(&body, "url"), &headers, text(&body, "body").as_bytes(), 20 * 1024 * 1024, allow) {
                Ok(reply) => {
                    let mut encoded = String::new();
                    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
                    for part in reply.body.chunks(3) {
                        let bits = (part[0] as usize) << 16 | (*part.get(1).unwrap_or(&0) as usize) << 8 | *part.get(2).unwrap_or(&0) as usize;
                        for i in 0..4 {
                            let _ = encoded.write_char(if i <= part.len() { TABLE[bits >> (18 - 6 * i) & 63] as char } else { '=' });
                        }
                    }
                    json!({"status": reply.status, "url": reply.url, "headers": reply.headers, "body": encoded})
                }
                Err(error) => json!({"error": error}),
            };
            let _ = proxy.send_event(UserEvent(Ev::ScriptReply { win, tab, context, n: body["n"].clone(), value }));
        });
    }

    fn dialog(&mut self, win: u32, tab: String, args: ICoreWebView2ScriptDialogOpeningEventArgs, deferral: ICoreWebView2Deferral) {
        let last = self.wins.get(&win).and_then(|w| w.tabs.get(&tab)).map_or(0, |t| t.last_dialog);
        if last == u64::MAX {
            let _ = unsafe { deferral.Complete() };
            return;
        }
        unsafe {
            let kind: COREWEBVIEW2_SCRIPT_DIALOG_KIND = value_of!(args.Kind);
            let origin = tab::host(&text_of!(args.Uri));
            let (kind, title, message) = match kind {
                COREWEBVIEW2_SCRIPT_DIALOG_KIND_ALERT => ("alert", origin, text_of!(args.Message)),
                COREWEBVIEW2_SCRIPT_DIALOG_KIND_PROMPT => ("prompt", origin, text_of!(args.Message)),
                COREWEBVIEW2_SCRIPT_DIALOG_KIND_BEFOREUNLOAD => ("confirm", bahasa::t("Tinggalkan halaman ini?").into(), bahasa::t("Perubahan yang belum disimpan bisa hilang.").into()),
                _ => ("confirm", origin, text_of!(args.Message)),
            };
            let id = random_hex(6);
            let payload = json!({"id": id, "type": kind, "title": title, "message": message, "defaultValue": text_of!(args.DefaultText), "canBlock": now_ms().saturating_sub(last) < DIALOG_REPEAT_MS});
            self.pending.insert(id, Pending::Dialog(args, deferral, win, tab));
            self.focus_shell(win);
            self.emit(win, "js-dialog", &payload);
        }
    }

    fn permission(&mut self, win: u32, tab: &str, args: ICoreWebView2PermissionRequestedEventArgs, deferral: ICoreWebView2Deferral) {
        let private = self.wins.get(&win).is_none_or(|w| w.private || w.tabs.get(tab).is_some_and(|tab| tab.private));
        unsafe {
            if let Ok(args) = args.cast::<ICoreWebView2PermissionRequestedEventArgs3>() {
                let _ = args.SetSavesInProfile(false);
            }
            let kind: COREWEBVIEW2_PERMISSION_KIND = value_of!(args.PermissionKind);
            let name = match kind {
                COREWEBVIEW2_PERMISSION_KIND_MICROPHONE => "microphone",
                COREWEBVIEW2_PERMISSION_KIND_CAMERA => "camera",
                COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION => "geolocation",
                COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS => "notifications",
                COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ => "clipboard-read",
                COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES => "midi",
                COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS => "multiple-downloads",
                COREWEBVIEW2_PERMISSION_KIND_FILE_READ_WRITE => "file-access",
                COREWEBVIEW2_PERMISSION_KIND_LOCAL_FONTS => "local-fonts",
                COREWEBVIEW2_PERMISSION_KIND_WINDOW_MANAGEMENT => "window-management",
                _ => "sensors",
            };
            let origin = url::Url::parse(&text_of!(args.Uri)).map(|u| u.origin().ascii_serialization()).unwrap_or_default();
            let key = format!("{origin}|{name}");
            let saved = self.store.permissions();
            if let Some(answer) = saved[&key].as_str() {
                let _ = args.SetState(if answer == "allow" { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY });
                let _ = deferral.Complete();
                return;
            }
            let id = random_hex(6);
            self.pending.insert(id.clone(), Pending::Permission(args, deferral, private));
            self.focus_shell(win);
            self.emit(win, "permission-request", &json!({"id": id, "permission": name, "origin": origin, "originKey": key}));
        }
    }

    fn respond(&mut self, payload: &Value) {
        unsafe {
            match self.pending.remove(text(payload, "id")) {
                Some(Pending::Dialog(args, deferral, win, tab)) => {
                    let value = &payload["value"];
                    if let Some(answer) = value.as_str() {
                        let _ = args.SetResultText(&HSTRING::from(answer));
                    }
                    if value.is_string() || *value == true {
                        let _ = args.Accept();
                    }
                    if let Some(tab) = self.wins.get_mut(&win).and_then(|w| w.tabs.get_mut(&tab)) {
                        tab.last_dialog = if payload["block"] == true { u64::MAX } else { now_ms() };
                    }
                    let _ = deferral.Complete();
                }
                Some(Pending::Permission(args, deferral, private)) => {
                    let action = text(payload, "action");
                    let _ = args.SetState(if action == "deny" { COREWEBVIEW2_PERMISSION_STATE_DENY } else { COREWEBVIEW2_PERMISSION_STATE_ALLOW });
                    let _ = deferral.Complete();
                    if !private && action != "allow-once" {
                        let mut saved = self.store.permissions();
                        saved[text(payload, "originKey")] = json!(if action == "deny" { "deny" } else { "allow" });
                        self.store.save_permissions(&saved);
                    }
                }
                Some(Pending::Script { win, tab, script, context, body, host }) => {
                    let action = text(payload, "action");
                    if action == "deny" {
                        self.ctx.send(Ev::ScriptReply { win, tab, context, n: body["n"].clone(), value: json!({"error": "Ditolak pengguna."}) });
                        return;
                    }
                    if action != "allow-once" {
                        self.scripts.allow(&script, &host);
                    }
                    self.script_fetch(win, tab, &script, context, body, host);
                }
                Some(other) => { self.pending.insert(text(payload, "id").into(), other); }
                None => {}
            }
        }
    }

    /// Samakan semua jendela dengan keadaan kunci: sembunyikan halaman, dan tutup tab yang situsnya baru ditahan.
    fn apply_guard(&mut self) {
        let locked = self.ctx.guard.borrow().locked;
        for (win, w) in &mut self.wins {
            w.locked = locked;
            w.show_tabs();
            for (id, tab) in &w.tabs {
                let url = unsafe { let core = &tab.core; text_of!(core.Source) };
                let Some(reason) = self.ctx.guard.borrow().gate(&url) else { continue };
                let _ = tab.view.evaluate_script("document.querySelectorAll('video,audio').forEach((m)=>m.pause())");
                self.ctx.send(Ev::Tab(*win, id.clone(), "gate", json!({"url": url, "reason": reason})));
            }
        }
        let status = self.ctx.guard.borrow().status();
        self.broadcast("lock-changed", &status);
    }

    fn lock_now(&mut self) -> bool {
        let done = self.ctx.guard.borrow_mut().lock();
        if done {
            self.popup = None;
            self.vault.lock();
            self.broadcast("vault-changed", &self.vault.status());
            self.apply_guard();
            self.wins.keys().for_each(|win| self.focus_shell(*win));
        }
        done
    }

    fn focus_shell(&self, win: u32) {
        if let Some(w) = self.wins.get(&win) {
            let _ = w.shell.focus();
        }
    }

    /// Pesan dari halaman web. `source` berasal dari WebView2, bukan dari halaman, jadi asalnya bisa dipercaya.
    fn page_message(&mut self, win: u32, tab: &str, source: &str, body: &str) {
        let Ok(message) = serde_json::from_str::<Value>(body) else { return };
        let Some(w) = self.wins.get(&win) else { return };
        match text(&message, "t") {
            "open-profiles" if source.starts_with(HOME) => {
                self.focus_shell(win);
                self.emit(win, "browser-shortcut", &json!({"command": "profiles"}));
            }
            "suggest" if source.starts_with(HOME) => {
                let query = text(&message, "q").to_string();
                let found = json!({"q": query, "local": self.store.suggest(&query)});
                if let Some(tab) = w.tabs.get(tab) {
                    let _ = tab.view.evaluate_script(&format!("dispatchEvent(new CustomEvent('pufu-suggest',{{detail:{found}}}))"));
                }
                self.web_suggest(win, Some(tab.to_string()), 0, &query);
            }
            "forget" if source.starts_with(HOME) => {
                self.store.history.retain(|item| item["url"] != message["url"]);
                self.store.save_history();
            }
            "command" if source.starts_with(HOME) => self.emit(win, "home-command", &json!({"command": message["command"], "url": message["url"]})),
            "match" if is_http(source) => {
                self.emit(win, "tab-event", &json!({"tab": tab, "name": "password-field", "data": {}}));
                let Some(entry) = self.vault.only_match(source) else { return };
                let origin = url::Url::parse(source).map(|u| u.origin().ascii_serialization()).unwrap_or_default();
                // Alamat dicek lagi di dalam halaman: tab bisa sudah pindah situs saat skrip ini sampai.
                let script = format!("(()=>{{if(location.origin!=={})return;const p=[...document.querySelectorAll('input[type=password]')].find(i=>i.offsetParent!==null);if(!p||p.value)return;const f=[...(p.form||document).querySelectorAll('input')].filter(i=>['text','email','tel'].includes(i.type)&&i.offsetParent!==null);const b=f.filter(i=>i.compareDocumentPosition(p)&4);const set=(e,v)=>{{if(!e)return;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{{bubbles:true}}));e.dispatchEvent(new Event('change',{{bubbles:true}}))}};set(b.at(-1)||f[0],{});set(p,{})}})()", json!(origin), entry["username"], entry["password"]);
                if let Some(tab) = w.tabs.get(tab) {
                    let _ = tab.view.evaluate_script(&script);
                }
            }
            "capture" if is_http(source) && !w.private && w.tabs.get(tab).is_some_and(|tab| !tab.private) && self.vault.unlocked() => {
                let (username, password) = (text(&message, "username"), text(&message, "password"));
                let origin = url::Url::parse(source).map(|u| u.origin().ascii_serialization()).unwrap_or_default();
                let existing = self.vault.find(&origin, username);
                if password.is_empty() || existing.is_some_and(|e| e["password"] == password) {
                    return;
                }
                let token = random_hex(6);
                let offer = json!({"token": token, "host": vault::host_of(&origin), "username": username, "update": existing.is_some()});
                let data = json!({"origin": origin, "username": username, "password": password, "id": existing.map(|e| e["id"].clone())});
                // Satu tawaran saja, supaya halaman tidak bisa menumpuk permintaan.
                self.pending.retain(|_, p| !matches!(p, Pending::Password(_)));
                self.pending.insert(token, Pending::Password(data));
                self.emit(win, "vault-save-offer", &offer);
            }
            _ => {}
        }
    }

    fn save_password(&mut self, token: &str) -> bool {
        let Some(Pending::Password(data)) = self.pending.remove(token) else { return false };
        match data["id"].as_str() {
            Some(id) => self.vault.update(id, &json!({"password": data["password"]})),
            None => self.vault.add(&data).is_some(),
        }
    }

    fn profile_api(&self, win: u32) -> Option<ICoreWebView2Profile> {
        let w = self.wins.get(&win)?;
        let tab = w.tabs.values().find(|tab| tab.private == w.private && tab.slot == 0)?;
        unsafe { tab.core.cast::<ICoreWebView2_13>().ok()?.Profile().ok() }
    }

    fn clear_data(&mut self, win: u32, targets: &Value) {
        let has = |name: &str| targets.as_array().is_some_and(|t| t.iter().any(|v| v == name));
        if has("history") {
            self.store.history.clear();
            self.store.save_history();
            ikon::clear(&self.ctx.dir);
        }
        if has("permissions") {
            self.store.save_permissions(&json!({}));
        }
        let mut kinds = 0;
        for (name, kind) in [("cache", COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE), ("cookies", COREWEBVIEW2_BROWSING_DATA_KINDS_COOKIES), ("storage", COREWEBVIEW2_BROWSING_DATA_KINDS_ALL_DOM_STORAGE), ("history", COREWEBVIEW2_BROWSING_DATA_KINDS_BROWSING_HISTORY)] {
            if has(name) {
                kinds |= kind.0;
            }
        }
        if kinds == 0 {
            return;
        }
        let theme = self.theme();
        let Some(private) = self.wins.get(&win).map(|w| w.private) else { return };
        for slot in (0..=SLOTS).filter(|slot| *slot != 1 && (*slot == 0 || !private && self.ctx.dir.join(format!("WebView/EBWebView/WV2Profile_{}", tab::slot_name(*slot))).exists())) {
            let id = format!("{CLEARING}{slot}-{}", random_hex(3));
            let open = self.wins.values().flat_map(|w| w.tabs.values()).find(|tab| tab.private == private && tab.slot == slot).map(|tab| tab.core.clone());
            let core = match open {
                Some(core) => core,
                // Datanya hanya bisa dihapus lewat halaman yang memakai login itu, jadi dibuatkan satu yang tidak tampil.
                None => {
                    let Some(w) = self.wins.get_mut(&win) else { return };
                    let Ok(tab) = tab::create(&self.ctx, &w.window, win, &id, "", private, slot, theme, false, &[], None) else { continue };
                    let core = tab.core.clone();
                    w.leaving.insert(id.clone(), tab);
                    core
                }
            };
            let ctx = self.ctx.clone();
            let _ = unsafe {
                core.cast::<ICoreWebView2_13>().and_then(|c| c.Profile()).and_then(|p| p.cast::<ICoreWebView2Profile2>()).and_then(|p| p.ClearBrowsingData(COREWEBVIEW2_BROWSING_DATA_KINDS(kinds), &ClearBrowsingDataCompletedHandler::create(Box::new(move |_| {
                    ctx.send(Ev::Cleared(win, id.clone()));
                    Ok(())
                }))))
            };
        }
    }

    /// Nomor `slot` untuk memakai login profil lain. Mesinnya memakai folder dan setelan mesin profil itu, jadi bisa berjalan bersama jendelanya.
    fn borrow_login(&self, account: &str) -> Result<u8, String> {
        if account == self.profiles.current {
            return Ok(0);
        }
        let dir = self.profiles.lend(account).ok_or("Akun itu terkunci atau sudah dihapus.")?;
        let at = self.ctx.lent.borrow().iter().position(|(id, _)| id == account);
        let slot = |at: usize| tab::LENT + at as u8;
        if at.is_some_and(|at| self.wins.values().flat_map(|w| w.tabs.values()).any(|tab| tab.slot == slot(at))) {
            return Ok(slot(at.unwrap_or(0)));
        }
        // Setelannya bisa sudah berubah sejak terakhir dipakai, jadi mesinnya disiapkan lagi kalau tidak ada tab yang memakainya.
        let env = tab::engine(&dir.join("WebView"), engine_args(&Store::new(dir.clone()).settings), false).map_err(|e| e.to_string())?;
        let mut lent = self.ctx.lent.borrow_mut();
        match at {
            Some(at) => lent[at].1 = env,
            None => lent.push((account.into(), env)),
        }
        Ok(slot(at.unwrap_or(lent.len() - 1)))
    }

    fn tab_call(&mut self, win: u32, id: &str, action: &str, a: &Value) -> Value {
        let account = match a["slot"].as_str().filter(|_| action == "create").map(|account| self.borrow_login(account)) {
            Some(Ok(slot)) => Some(slot),
            Some(Err(error)) => return json!({"error": error}),
            None => None,
        };
        let (theme, dark) = (self.theme(), self.store.settings["forceDark"] == true);
        let busy = action == "close" && self.downloading().contains(&(win, id.to_string()));
        let opened = match self.pending.remove(text(a, "opened")) {
            Some(Pending::Opened(args, deferral)) => Some((args, deferral)),
            _ => None,
        };
        let Some(w) = self.wins.get_mut(&win) else { return Value::Null };
        if action == "create" {
            let private = w.private || a["private"] == true;
            let slot = if private { 0 } else { a["slot"].as_u64().filter(|slot| (2..=SLOTS as u64).contains(slot)).map(|slot| slot as u8).or(account).unwrap_or(0) };
            let scripts = if private { vec![] } else { self.scripts.sources() };
            let early = w.early.take();
            if early.is_some() { self.ctx.first.take(); }
            if let Some(early) = early.as_ref().filter(|early| early.id != id) {
                w.tabs.remove(&early.id);
                w.hold = false;
            }
            let made = match w.tabs.remove(id) {
                Some(tab) if opened.is_none() && tab.private == private && tab.slot == slot && early.as_ref().is_some_and(|early| early.id == id && early.url == text(a, "url")) => Ok(tab),
                Some(tab) if opened.is_none() && tab.private == private && tab.slot == slot => unsafe { tab.core.Navigate(&HSTRING::from(text(a, "url"))) }.map(|_| tab).map_err(|e| e.to_string()),
                _ => tab::create(&self.ctx, &w.window, win, id, if opened.is_some() { "" } else { text(a, "url") }, private, slot, theme, dark, &scripts, a["side"].as_str()),
            };
            return match made {
                Ok(tab) => {
                    if let Some((args, deferral)) = opened {
                        let _ = unsafe { args.SetNewWindow(&tab.core).and_then(|_| deferral.Complete()) };
                    }
                    w.tabs.insert(id.into(), tab);
                    if !private && slot == 0 && !std::mem::replace(&mut self.extensions_ready, true) {
                        self.ctx.send(Ev::Extensions(None));
                    }
                    if let Some(early) = early.filter(|early| early.id == id && early.url == text(a, "url")) {
                        early.news.iter().for_each(|(channel, news)| self.emit(win, channel, news));
                    }
                    let Some(w) = self.wins.get_mut(&win) else { return Value::Null };
                    // Beranda lain kali dimuat lebih dulu dengan alamat ini; isinya bergantung pada mesin pencari di UI.
                    if !private && text(a, "url").starts_with(HOME) {
                        let mut state = self.store.window().unwrap_or(json!({}));
                        if state["home"] != a["url"] {
                            state["home"] = a["url"].clone();
                            self.store.save_window(&state);
                        }
                    }
                    w.layout = Value::Null; // UI mungkin sudah mengirim posisi sebelum tab ini ada.
                    json!(true)
                }
                Err(_) if slot >= tab::LENT => json!({"error": "akun itu terbuka dengan setelan mesin yang berbeda. Tutup jendelanya, lalu coba lagi."}),
                Err(error) => json!({"error": error}),
            };
        }
        if action == "close" {
            if let Some(tab) = w.tabs.remove(id).filter(|_| busy) {
                let _ = tab.view.set_visible(false);
                let _ = unsafe { tab.core.Navigate(windows::core::w!("about:blank")) };
                w.leaving.insert(id.into(), tab);
            }
            return Value::Null;
        }
        let Some(tab) = w.tabs.get(id) else { return Value::Null };
        let core = &tab.core;
        unsafe {
            let _ = match action {
                "load" => core.Navigate(&HSTRING::from(text(a, "url"))).and_then(|_| { let _ = tab.view.focus(); Ok(()) }),
                "focus" => { let _ = tab.view.focus(); Ok(()) }
                "back" => core.GoBack(),
                "forward" => core.GoForward(),
                "reload" => core.Reload(),
                "hard-reload" => tab::devtools(core, "Page.reload", json!({"ignoreCache": true})),
                // Yang bersuara, baru mengirim data, atau boleh memberi kabar dan memakai kamera tetap jalan.
                "suspend" if tab::playing(core) || now_ms() < tab.sent.get() + UPLOAD_MS || self.store.stays_awake(&text_of!(core.Source)) => return json!(false),
                "suspend" => core.cast::<ICoreWebView2_3>().and_then(|c| c.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(()))))),
                "stop" => core.Stop(),
                "zoom" => tab.view.controller().SetZoomFactor(a["factor"].as_f64().unwrap_or(1.0).clamp(0.25, 5.0)),
                "mute" => core.cast::<ICoreWebView2_8>().and_then(|c| c.SetIsMuted(a["muted"] == true)),
                "devtools" => core.OpenDevToolsWindow(),
                "print" => core.cast::<ICoreWebView2_16>().and_then(|c| c.ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_BROWSER)),
                "side-active" => { let _ = tab.view.evaluate_script(&format!("dispatchEvent(new CustomEvent('pufu-aktif',{{detail:{}}}))", json!(text(a, "url")))); Ok(()) }
                "state" => {
                    let (back, forward): (windows::core::BOOL, windows::core::BOOL) = (value_of!(core.CanGoBack), value_of!(core.CanGoForward));
                    return json!({"url": text_of!(core.Source), "title": text_of!(core.DocumentTitle), "back": back.as_bool(), "forward": forward.as_bool()});
                }
                "home-profile" => {
                    let url = text_of!(core.Source);
                    if url.starts_with(HOME) {
                        let _ = tab.view.evaluate_script(&format!("dispatchEvent(new CustomEvent('pufu-profile',{{detail:{a}}}))"));
                    }
                    Ok(())
                }
                _ => Ok(()),
            };
        }
        Value::Null
    }

    fn find(&mut self, win: u32, id: &str, a: &Value) -> windows::core::Result<()> {
        let Some(w) = self.wins.get_mut(&win) else { return Ok(()) };
        let term = text(a, "text");
        unsafe {
            if let (Some(find), true) = (&w.find, a["next"] == true) {
                return if a["forward"] == false { find.FindPrevious() } else { find.FindNext() };
            }
            if let Some(find) = w.find.take() {
                find.Stop()?;
            }
            let Some(tab) = w.tabs.get(id) else { return Ok(()) };
            if term.is_empty() {
                return Ok(());
            }
            let options = self.ctx.env.get().unwrap().cast::<ICoreWebView2Environment15>()?.CreateFindOptions()?;
            options.SetFindTerm(&HSTRING::from(term))?;
            options.SetShouldHighlightAllMatches(true)?;
            options.SetSuppressDefaultFindDialog(true)?;
            let find = tab.core.cast::<ICoreWebView2_28>()?.Find()?;
            let report = |ctx: Rc<Ctx>, id: String, find: ICoreWebView2Find| move || {
                let (index, count): (i32, i32) = (value_of!(find.ActiveMatchIndex), value_of!(find.MatchCount));
                ctx.send(Ev::Tab(win, id.clone(), "found-in-page", json!({"result": {"activeMatchOrdinal": index.max(0), "matches": count.max(0)}})));
            };
            let mut token = 0i64;
            let run = report(self.ctx.clone(), id.into(), find.clone());
            find.add_MatchCountChanged(&FindMatchCountChangedEventHandler::create(Box::new(move |_, _| { run(); Ok(()) })), &mut token)?;
            let run = report(self.ctx.clone(), id.into(), find.clone());
            find.add_ActiveMatchIndexChanged(&FindActiveMatchIndexChangedEventHandler::create(Box::new(move |_, _| { run(); Ok(()) })), &mut token)?;
            find.Start(&options, &FindStartCompletedHandler::create(Box::new(|_| Ok(()))))?;
            w.find = Some(find);
        }
        Ok(())
    }

    /// Panggilan yang jawabannya datang belakangan. Mengembalikan false kalau gagal dimulai.
    fn later(&mut self, win: u32, id: u64, method: &str, a: &Value) -> windows::core::Result<()> {
        let ctx = self.ctx.clone();
        let tab = self.wins.get(&win).and_then(|w| w.tabs.get(a[0].as_str().unwrap_or(""))).map(|t| t.core.clone());
        let missing = || windows::core::Error::from(windows::Win32::Foundation::E_INVALIDARG);
        unsafe {
            match method {
                "tab.eval" => tab.ok_or_else(missing)?.ExecuteScript(&HSTRING::from(a[1].as_str().unwrap_or("")), &ExecuteScriptCompletedHandler::create(Box::new(move |_, result| {
                    ctx.send(Ev::Reply(win, id, serde_json::from_str(&result).unwrap_or(Value::Null)));
                    Ok(())
                }))),
                "tab.eval-async" => {
                    let params = json!({"expression": a[1], "awaitPromise": true, "returnByValue": true, "userGesture": true});
                    tab.ok_or_else(missing)?.CallDevToolsProtocolMethod(&HSTRING::from("Runtime.evaluate"), &HSTRING::from(params.to_string()), &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |_, result| {
                        let result: Value = serde_json::from_str(&result).unwrap_or(Value::Null);
                        let failed = !result["exceptionDetails"].is_null();
                        ctx.send(Ev::Reply(win, id, if failed { json!({"error": "gagal"}) } else { result["result"]["value"].clone() }));
                        Ok(())
                    })))
                }
                "page.capture" => {
                    let path = self.free_path(&format!("Tangkapan {}.png", a[1].as_str().unwrap_or("layar")));
                    let stream = SHCreateStreamOnFileEx(&HSTRING::from(path.as_os_str()), 0x1001, 0x80, true, None)?; // STGM_CREATE | STGM_WRITE
                    let name = path.file_name().unwrap_or_default().to_string_lossy().to_string();
                    tab.ok_or_else(missing)?.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream.clone(), &CapturePreviewCompletedHandler::create(Box::new(move |result| {
                        let _keep = &stream;
                        ctx.send(Ev::Reply(win, id, if result.is_ok() { json!(name) } else { Value::Null }));
                        Ok(())
                    })))
                }
                "agent.snapshot" => tab.ok_or_else(missing)?.CallDevToolsProtocolMethod(windows::core::w!("Page.captureScreenshot"), windows::core::w!(r#"{"format":"jpeg","quality":65}"#), &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |_, result| {
                    ctx.send(Ev::Reply(win, id, serde_json::from_str::<Value>(&result).map_or(Value::Null, |result| result["data"].clone())));
                    Ok(())
                }))),
                // Klik sungguhan di titik halaman. Perintahnya berurutan, jadi cukup menunggu yang terakhir.
                "agent.mouse" => {
                    let core = tab.ok_or_else(missing)?;
                    let at = |kind: &str| json!({"type": kind, "x": a[1], "y": a[2], "button": if kind == "mouseMoved" { "none" } else { "left" }, "clickCount": 1});
                    tab::devtools(&core, "Input.dispatchMouseEvent", at("mouseMoved"))?;
                    tab::devtools(&core, "Input.dispatchMouseEvent", at("mousePressed"))?;
                    core.CallDevToolsProtocolMethod(windows::core::w!("Input.dispatchMouseEvent"), &HSTRING::from(at("mouseReleased").to_string()), &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |result, _| {
                        ctx.send(Ev::Reply(win, id, json!(result.is_ok())));
                        Ok(())
                    })))
                }
                "page.savePage" => tab.ok_or_else(missing)?.cast::<ICoreWebView2_25>()?.ShowSaveAsUI(&ShowSaveAsUICompletedHandler::create(Box::new(move |result, status| {
                    ctx.send(Ev::Reply(win, id, json!({"saved": result.is_ok() && status == COREWEBVIEW2_SAVE_AS_UI_RESULT_SUCCESS})));
                    Ok(())
                }))),
                "site.cookies" | "site.clear" => {
                    let core = tab.ok_or_else(missing)?;
                    let source = text_of!(core.Source);
                    let origin = url::Url::parse(&source).map(|u| u.origin().ascii_serialization()).unwrap_or_default();
                    let (clear, site) = (method == "site.clear", core.clone());
                    core.CallDevToolsProtocolMethod(windows::core::w!("Network.getCookies"), &HSTRING::from(json!({"urls": [source]}).to_string()), &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |_, result| {
                        let found: Value = serde_json::from_str(&result).unwrap_or(Value::Null);
                        let list = found["cookies"].as_array().cloned().unwrap_or_default();
                        if clear {
                            for cookie in &list {
                                let _ = tab::devtools(&site, "Network.deleteCookies", json!({"name": cookie["name"], "domain": cookie["domain"], "path": cookie["path"]}));
                            }
                            let _ = tab::devtools(&site, "Storage.clearDataForOrigin", json!({"origin": origin, "storageTypes": "all"}));
                        }
                        let names: Vec<&Value> = list.iter().map(|cookie| &cookie["name"]).collect();
                        ctx.send(Ev::Reply(win, id, json!({"names": names})));
                        Ok(())
                    })))
                }
                "data.tabMemory" => {
                    let mut frames: HashMap<u32, String> = HashMap::new();
                    for (id, tab) in self.wins.get(&win).into_iter().flat_map(|w| &w.tabs) {
                        if let Ok(core) = tab.core.cast::<ICoreWebView2_20>() {
                            frames.insert(value_of!(core.FrameId), id.trim_start_matches("tab-").into());
                        }
                    }
                    self.ctx.env.get().ok_or_else(missing)?.cast::<ICoreWebView2Environment13>()?.GetProcessExtendedInfos(&GetProcessExtendedInfosCompletedHandler::create(Box::new(move |_, list| {
                        ctx.send(Ev::Reply(win, id, list.map_or(Value::Null, |list| memory(&list, &frames).unwrap_or(Value::Null))));
                        Ok(())
                    })))
                }
                _ => Err(missing()),
            }
        }
    }

    fn call(&mut self, target: &EventLoopWindowTarget<UserEvent>, win: u32, method: &str, a: &Value) -> Value {
        let first = a[0].as_str().unwrap_or("").to_string();
        if let Some(action) = method.strip_prefix("tab:") {
            return self.tab_call(win, &first, action, &a[1]);
        }
        match method {
            "window.minimize" | "window.toggleMaximize" | "window.toggleFullscreen" | "window.getState" | "window.resize" => {
                let Some(w) = self.wins.get(&win) else { return Value::Null };
                match method {
                    "window.minimize" => w.window.set_minimized(true),
                    "window.toggleMaximize" => w.window.set_maximized(!w.window.is_maximized()),
                    "window.toggleFullscreen" => w.window.set_fullscreen(if w.window.fullscreen().is_some() { None } else { Some(Fullscreen::Borderless(None)) }),
                    "window.resize" => {
                        let direction = match first.as_str() {
                            "n" => ResizeDirection::North, "s" => ResizeDirection::South, "w" => ResizeDirection::West, "nw" => ResizeDirection::NorthWest,
                            "ne" => ResizeDirection::NorthEast, "sw" => ResizeDirection::SouthWest, "se" => ResizeDirection::SouthEast, _ => ResizeDirection::East,
                        };
                        let _ = w.window.drag_resize_window(direction);
                    }
                    _ => return json!({"maximized": w.window.is_maximized()}),
                }
                Value::Null
            }
            // Sambutan selesai: jendela kecilnya menjadi ukuran biasa.
            "window.welcomed" => {
                if let Some(w) = self.wins.get(&win) {
                    w.window.set_inner_size(LogicalSize::new(1280.0, 800.0));
                    center(&w.window, 0);
                }
                Value::Null
            }
            // Jendela privat tidak menerima tautan dari program lain.
            "window.takeLinks" => if self.wins.get(&win).is_none_or(|w| w.private) { json!([]) } else { json!(self.profiles.take_links()) },
            "browser.isDefault" => json!(utama::is_default()),
            "browser.askDefault" => json!(utama::ask()),
            "window.close" => { self.close(win); Value::Null }
            "window.createNew" => json!(self.new_window(target, a[0]["private"] == true, text(&a[0], "url"), None).is_ok()),
            "window.moveTab" => json!(self.move_tab(target, win, &first, &a[1], a[2].as_str().unwrap_or(""))),
            "window.others" => { let private = self.wins.get(&win).is_some_and(|w| w.private); json!(self.wins.iter().any(|(id, w)| *id != win && w.private == private)) }
            // Esc yang pernah ditekan sebelum menarik tab tidak boleh dianggap membatalkan.
            "window.dragStart" => { unsafe { windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(0x1B) }; Value::Null }
            "layout" => {
                let Some(w) = self.wins.get_mut(&win) else { return Value::Null };
                if w.early.borrow().is_some() || (w.hold && a[0]["wait"] == true) { return Value::Null }
                w.hold = false;
                self.layout(win, a[0].clone());
                Value::Null
            }
            "theme.set" => {
                let theme = match first.as_str() { "light" => Some(Theme::Light), "dark" => Some(Theme::Dark), _ => None };
                self.store.settings["theme"] = a[0].clone();
                let web = self.theme();
                for w in self.wins.values() {
                    w.window.set_theme(theme);
                    let _ = w.shell.set_theme(web);
                    if let Some(tab) = w.tabs.values().next() {
                        let _ = tab.view.set_theme(web);
                    }
                }
                Value::Null
            }
            "settings.get" => self.store.settings.clone(),
            "settings.set" => {
                let (scale, dark) = (self.store.settings["uiScale"].clone(), self.store.settings["forceDark"].clone());
                self.store.set_settings(&a[0]);
                let settings = &self.store.settings;
                let lists = self.ctx.adblock.borrow_mut().lists.take().filter(|_| settings["filterLists"] == true);
                let missing = settings["filterLists"] == true && lists.is_none();
                let mut fresh = Adblock::new(settings);
                fresh.lists = lists;
                *self.ctx.adblock.borrow_mut() = fresh;
                if missing { update::filters(self.ctx.proxy.clone(), &self.profiles.root, true) }
                *self.ctx.shortcuts.borrow_mut() = tab::shortcuts(settings);
                if a[0].get("dnsServer").is_some() || a[0].get("dnsStrict").is_some() { net::dns::set(text(settings, "dnsServer"), settings["dnsStrict"] == true) }
                agen::serve(settings["agentAccess"] == true && !self.profiles.is_guest(), &self.profiles.dir(), &self.ctx.proxy);
                let blocked = guard::clean_all(&settings["blockedSites"]);
                let changed = self.ctx.guard.borrow().blocked != blocked;
                self.ctx.guard.borrow_mut().blocked = blocked;
                for (id, w) in &self.wins {
                    if settings["uiScale"] != scale {
                        let _ = w.shell.zoom(settings["uiScale"].as_f64().unwrap_or(100.0).clamp(75.0, 150.0) / 100.0);
                    }
                    if settings["forceDark"] != dark {
                        w.tabs.values().for_each(|tab| tab::force_dark(&tab.core, settings["forceDark"] == true));
                    }
                    if *id != win {
                        self.emit(*id, "settings-changed", settings);
                    }
                }
                if changed {
                    self.apply_guard();
                }
                Value::Null
            }
            "agent.reply" => { agen::reply(a[0].as_u64().unwrap_or(0), a[1].clone()); Value::Null }
            "bookmarks.list" => json!(self.store.bookmarks),
            "bookmarks.import" => json!(self.store.import_bookmarks(&a[0])),
            "bookmarks.order" => { self.store.order_bookmarks(&a[0]); Value::Null }
            "bookmarks.renameFolder" => {
                self.store.bookmarks.iter_mut().filter(|item| text(item, "folder") == first).for_each(|item| item["folder"] = json!(a[1].as_str().unwrap_or("")));
                self.store.save_bookmarks();
                Value::Null
            }
            "bookmarks.export" => rfd::FileDialog::new().set_directory(self.download_dir()).set_file_name("bookmark-flow.html").add_filter("HTML", &["html"]).save_file().map_or(Value::Null, |path| json!(std::fs::write(path, &first).is_ok())),
            "bookmarks.add" => { self.store.add_bookmark(&a[0]); Value::Null }
            "bookmarks.remove" | "bookmarks.removeByUrl" => {
                let key = if method.ends_with("Url") { "url" } else { "id" };
                self.store.bookmarks.retain(|item| item[key] != first.as_str());
                self.store.save_bookmarks();
                Value::Null
            }
            "bookmarks.update" => {
                if let Some(item) = self.store.bookmarks.iter_mut().find(|item| item["id"] == first.as_str()) {
                    for key in ["title", "url", "folder"] {
                        if a[1][key].is_string() {
                            item[key] = a[1][key].clone();
                        }
                    }
                }
                self.store.save_bookmarks();
                Value::Null
            }
            "sync.status" => if self.profiles.is_guest() { json!({"ready": false}) } else { sinkron::status(&self.profiles.dir()) },
            "sync.now" => { if self.sync_on() { self.sync() } Value::Null }
            "history.list" => json!(self.store.history),
            "history.add" => { if !self.wins.get(&win).is_none_or(|w| w.private) { self.store.add_history(&a[0]); } Value::Null }
            "history.remove" => { self.store.history.retain(|item| item["id"] != first.as_str()); self.store.save_history(); Value::Null }
            "history.removeUrl" => { self.store.history.retain(|item| item["url"] != first.as_str()); self.store.save_history(); Value::Null }
            "history.clear" => { self.store.history.clear(); self.store.save_history(); ikon::clear(&self.ctx.dir); Value::Null }
            "history.suggest" => json!(self.store.suggest(&first)),
            "clip.start" => self.start_clip(&first, a[1].as_str().unwrap_or("")),
            "clip.ready" => { let tool = clip::tool(&self.profiles.root); json!(tool.exists()) }
            "session.save" => { if !self.wins.get(&win).is_none_or(|w| w.private) { self.sessions.insert(win, a[0].clone()); self.save_sessions(); } Value::Null }
            // Hanya jendela pertama yang menawarkan tab lama.
            "session.load" => if self.wins.len() == 1 { self.store.session() } else { json!({"tabs": []}) },
            "profiles.list" => self.profiles.list(),
            "profiles.open" => json!(self.profiles.open(&first)),
            "profiles.create" => {
                let payload = if a[0].is_string() { json!({"name": a[0]}) } else { a[0].clone() };
                json!(self.profiles.create(&payload).is_some_and(|id| self.profiles.open(&id)))
            }
            "profiles.update" => json!(self.profiles.update(&first, &a[1])),
            "profiles.icon" => {
                let ok = taskbar::save(&self.profiles, &a[0]);
                self.wins.values().for_each(|w| taskbar::dress(&w.window, &self.profiles));
                json!(ok)
            }
            "profiles.remove" => json!(self.profiles.remove(&first)),
            "profiles.setPicker" => json!(self.profiles.set_picker(a[0] == true)),
            "downloads.list" => self.list_downloads(),
            "downloads.openFolder" => { shell_open(&self.download_dir().to_string_lossy(), ""); Value::Null }
            "downloads.action" => { self.download_action(&first, a[1].as_str().unwrap_or("")); Value::Null }
            "vault.status" => self.vault.status(),
            "vault.setup" | "vault.unlock" | "vault.lock" | "vault.changeMaster" => {
                let ok = match method {
                    "vault.setup" => !self.profiles.is_guest() && self.vault.setup(&first),
                    "vault.unlock" => self.vault.unlock(&first),
                    "vault.changeMaster" => self.vault.change_master(&first, a[1].as_str().unwrap_or("")),
                    _ => { self.vault.lock(); true }
                };
                self.broadcast("vault-changed", &self.vault.status());
                json!(ok)
            }
            "lock.status" => self.ctx.guard.borrow().status(),
            "lock.gate" => json!(self.ctx.guard.borrow().gate(&first)),
            "lock.now" => json!(self.lock_now()),
            "lock.idle" => {
                let limit = self.ctx.guard.borrow().idle_ms();
                // Menonton tanpa menyentuh apa pun tidak dihitung menganggur.
                let away = limit.is_some_and(|limit| idle_ms() >= limit) && !self.wins.values().flat_map(|w| w.tabs.values()).any(|tab| tab::playing(&tab.core));
                json!(away && self.lock_now())
            }
            "lock.setup" | "lock.change" | "lock.unlock" | "lock.site" | "lock.configure" | "lock.focus" | "lock.stopFocus" => {
                let second = a[1].as_str().unwrap_or("");
                let result = {
                    let mut guard = self.ctx.guard.borrow_mut();
                    match method {
                        "lock.setup" => if self.profiles.is_guest() { json!({"ok": false}) } else { guard.setup(&first) },
                        "lock.change" => guard.change(&first, second),
                        "lock.unlock" => guard.unlock(&first),
                        "lock.site" => guard.open_site(&first, second),
                        "lock.configure" => guard.configure(&a[0], second),
                        "lock.focus" => json!({"ok": guard.focus(a[0]["minutes"].as_u64().unwrap_or(25), a[0]["strict"] == true, &a[0]["sites"])}),
                        _ => json!({"ok": guard.stop_focus()}),
                    }
                };
                if result["ok"] == true {
                    self.apply_guard();
                }
                result
            }
            "vault.list" => json!(self.vault.list()),
            "vault.reveal" => json!(self.vault.reveal(&first)),
            "vault.add" => json!(self.vault.add(&a[0]).is_some()),
            "vault.update" => json!(self.vault.update(&first, &a[1])),
            "vault.remove" => json!(self.vault.remove(&first)),
            "vault.saveConfirm" => json!(self.save_password(&first)),
            "vault.saveDismiss" => { self.pending.remove(&first); Value::Null }
            "settings.pickFolder" => rfd::FileDialog::new().set_directory(self.download_dir()).pick_folder().map_or(Value::Null, |dir| json!(dir)),
            "settings.pickBackground" => rfd::FileDialog::new().set_title(bahasa::t("Pilih gambar latar beranda")).add_filter(bahasa::t("Gambar"), &["jpg", "jpeg", "png", "webp", "gif"]).pick_file()
                .map_or(json!(false), |file| json!(std::fs::copy(file, self.ctx.dir.join("latar")).is_ok())),
            "update.check" => { update::check(self.ctx.proxy.clone()); Value::Null }
            "update.state" => self.update.clone(),
            "update.restart" => { self.restart = true; let open: Vec<u32> = self.wins.keys().copied().collect(); open.into_iter().for_each(|win| self.close(win)); Value::Null }
            "extensions.list" => json!(self.extensions.list()),
            "extensions.installFolder" => rfd::FileDialog::new().set_title(bahasa::t("Pilih folder extension (berisi manifest.json)")).pick_folder().map_or(json!({"canceled": true}), |dir| { let result = self.extensions.install_folder(&dir); self.sync_extensions(); result }),
            "extensions.installCrx" => rfd::FileDialog::new().set_title(bahasa::t("Pilih berkas extension")).add_filter("Extension", &["crx", "zip"]).pick_file().map_or(json!({"canceled": true}), |file| { let result = self.extensions.install_package(&file); self.sync_extensions(); result }),
            "extensions.setEnabled" => { let ok = self.extensions.set(&first, "enabled", json!(a[1] == true)); self.sync_extensions(); json!(ok) }
            "extensions.remove" => { let ok = self.extensions.set(&first, "deleted", json!(true)); self.sync_extensions(); json!(ok) }
            "extensions.setPinned" => { let ok = self.extensions.set(&first, "toolbar", json!(a[1] == true)); self.broadcast("extensions-changed", &Value::Null); json!(ok) }
            "extensions.setSites" => { let ok = self.extensions.limit(&first, &a[1]); self.sync_extensions(); json!(ok) }
            "scripts.list" => json!(self.scripts.items),
            "scripts.code" => json!(self.scripts.code(&first)),
            "extensions.restart" => { let ok = self.extensions.set(&first, "restart", json!(true)); self.sync_extensions(); json!(ok) }
            "scripts.setEnabled" => { let ok = self.scripts.set(&first, "enabled", json!(a[1] == true)); self.sync_scripts(); json!(ok) }
            "scripts.forget" => { let ok = self.scripts.set(&first, "allowed", json!([])); self.broadcast("extensions-changed", &Value::Null); json!(ok) }
            "scripts.remove" => { let ok = self.scripts.remove(&first); self.sync_scripts(); json!(ok) }
            "scripts.put" => { let result = self.scripts.put(&first, a[1].as_str().unwrap_or(""), a[2].as_str().unwrap_or(""), a[3].as_str().unwrap_or("")); self.sync_scripts(); result }
            "extensions.popup" => { self.open_popup(target, win, &first, a[1].as_str().unwrap_or(""), a[2].as_i64().unwrap_or(0) as i32, a[3].as_i64().unwrap_or(0) as i32); Value::Null }
            "data.clear" => { self.clear_data(win, &a[0]); json!(true) }
            "data.adblockStats" => json!({"count": self.blocked}),
            "respond" => { self.respond(&a[0]); Value::Null }
            "certificates.allow" => {
                let host = tab::host(&first);
                if host.is_empty() {
                    return json!(false);
                }
                let fresh = self.ctx.certs.borrow_mut().insert(host);
                self.broadcast("certs-changed", &json!(self.ctx.certs.borrow().iter().collect::<Vec<_>>()));
                json!(fresh)
            }
            "site.permissions" => self.store.permissions(),
            "site.permit" => {
                let mut saved = self.store.permissions();
                match a[1].as_str() {
                    Some(answer @ ("allow" | "deny")) => saved[&first] = json!(answer),
                    _ => { saved.as_object_mut().map(|all| all.shift_remove(&first)); }
                }
                self.store.save_permissions(&saved);
                Value::Null
            }
            "tools.qr" => qr(&first),
            "tools.clipboard" => json!(util::clipboard()),
            "page.openExternal" => { open_external(&first); Value::Null }
            "find" => { let _ = self.find(win, &first, &a[1]); Value::Null }
            _ => Value::Null,
        }
    }

    fn event(&mut self, target: &EventLoopWindowTarget<UserEvent>, event: Ev) {
        match event {
            Ev::Shell(win, body) => {
                let Ok(message) = serde_json::from_str::<Value>(&body) else { return };
                let (id, method, a) = (message["id"].as_u64().unwrap_or(0), text(&message, "m").to_string(), message["a"].clone());
                if self.ctx.guard.borrow().locked && !Guard::allowed(&method) {
                    self.reply(win, id, &Value::Null);
                    return;
                }
                if matches!(method.as_str(), "tab.eval" | "tab.eval-async" | "page.capture" | "agent.snapshot" | "agent.mouse" | "page.savePage" | "data.tabMemory" | "site.cookies" | "site.clear") {
                    if self.later(win, id, &method, &a).is_err() {
                        self.reply(win, id, &Value::Null);
                    }
                    return;
                }
                if method == "history.suggestWeb" {
                    if !self.web_suggest(win, None, id, a[0].as_str().unwrap_or("")) {
                        self.reply(win, id, &json!([]));
                    }
                    return;
                }
                // Unduh skrip dari alamatnya, atau (kalau isinya dikirim) hanya pustaka @require-nya.
                if method == "scripts.fetch" {
                    let (url, code, proxy) = (a[0].as_str().unwrap_or("").to_string(), a[1].as_str().map(str::to_string), self.ctx.proxy.clone());
                    std::thread::spawn(move || {
                        let result = match code { Some(code) => scripts::requires(&code).map(|libraries| (code, libraries)), None => scripts::download(&url) };
                        let _ = proxy.send_event(UserEvent(Ev::ScriptFile { win, id, url, result }));
                    });
                    return;
                }
                if method == "tools.translate" {
                    let (texts, proxy) = (a[0].as_array().cloned().unwrap_or_default(), self.ctx.proxy.clone());
                    let to = match text(&self.store.settings, "translateTo") { "" => bahasa::code().to_string(), to => to.to_string() };
                    std::thread::spawn(move || {
                        let _ = proxy.send_event(UserEvent(Ev::Reply(win, id, translate(&texts, &to).map_or(Value::Null, Value::Array))));
                    });
                    return;
                }
                if method == "sync.login" || method == "sync.logout" {
                    let (dir, proxy, erase) = (self.profiles.dir(), self.ctx.proxy.clone(), a[0] == true);
                    if self.profiles.is_guest() { return }
                    std::thread::spawn(move || {
                        let result = if method == "sync.login" {
                            sinkron::login(dir.clone(), |url| { let _ = proxy.send_event(UserEvent(Ev::Emit(win, "open-url-in-new-tab", json!({"url": url})))); })
                        } else { sinkron::logout(&dir, erase) };
                        let on = method == "sync.login" && result.is_ok();
                        let answer = result.map_or_else(|error| json!({"error": error}), |_| sinkron::status(&dir));
                        let _ = proxy.send_event(UserEvent(Ev::Reply(win, id, answer)));
                        if on { let _ = proxy.send_event(UserEvent(Ev::SyncTick)); }
                    });
                    return;
                }
                if method == "tools.language" {
                    let (code, folder, proxy) = (a[0].as_str().unwrap_or("").to_string(), self.profiles.root.join("Bahasa"), self.ctx.proxy.clone());
                    std::thread::spawn(move || {
                        let answer = update::language(&code, &folder).map_or_else(|error| json!({"error": error}), |_| json!({}));
                        let _ = proxy.send_event(UserEvent(Ev::Reply(win, id, answer)));
                    });
                    return;
                }
                if method == "tools.dnsTest" {
                    let (server, proxy) = (net::dns::clean(a[0].as_str().unwrap_or("")), self.ctx.proxy.clone());
                    std::thread::spawn(move || {
                        let start = std::time::Instant::now();
                        let answer = match server.ok_or("Alamat harus diawali https://.".to_string()).and_then(|server| net::dns::ask(&server, "example.com").map(|_| server)) {
                            Ok(server) => json!({"server": server, "ms": start.elapsed().as_millis() as u64}),
                            Err(error) => json!({"error": error}),
                        };
                        let _ = proxy.send_event(UserEvent(Ev::Reply(win, id, answer)));
                    });
                    return;
                }
                if method == "extensions.installStore" {
                    self.install_store(win, id, a[0].as_str().unwrap_or(""));
                    return;
                }
                let result = self.call(target, win, &method, &a);
                self.reply(win, id, &result);
            }
            Ev::Page { win, tab, source, body } => self.page_message(win, &tab, &source, &body),
            Ev::Emit(win, channel, payload) => {
                if matches!(payload["command"].as_str(), Some("focus-omnibox" | "find" | "palette" | "profiles")) {
                    self.focus_shell(win);
                }
                self.emit(win, channel, &payload);
            }
            Ev::Tab(win, tab, name, data) => {
                if name == "did-navigate" { self.show_early(win, &tab) }
                self.emit(win, "tab-event", &json!({"tab": tab, "name": name, "data": data}))
            }
            Ev::Reply(win, id, value) => self.reply(win, id, &value),
            Ev::Dialog { win, tab, args, deferral } => self.dialog(win, tab, args, deferral),
            Ev::Permission { win, tab, args, deferral } => self.permission(win, &tab, args, deferral),
            Ev::Cleared(win, id) => if let Some(w) = self.wins.get_mut(&win) { w.leaving.remove(&id); },
            Ev::Opened { win, tab, url, background, args, deferral } => {
                if !self.wins.contains_key(&win) {
                    let _ = unsafe { deferral.Complete() };
                    return;
                }
                let id = random_hex(6);
                self.pending.insert(id.clone(), Pending::Opened(args, deferral));
                self.emit(win, "open-url-in-new-tab", &json!({"url": url, "background": background, "tab": tab, "opened": id}));
            }
            Ev::Download { win, tab, args, deferral } => self.start_download((win, tab), args, deferral),
            Ev::Fast(id, news) => self.fast_news(&id, news),
            Ev::DownloadTick => {
                let busy = self.downloading();
                for (win, w) in &mut self.wins {
                    w.leaving.retain(|id, _| id.starts_with(CLEARING) || busy.contains(&(*win, id.clone())));
                }
                self.broadcast("downloads-changed", &self.list_downloads());
            }
            Ev::Fullscreen(win, on) => {
                if let Some(w) = self.wins.get(&win) {
                    w.window.set_fullscreen(on.then_some(Fullscreen::Borderless(None)));
                }
                self.emit(win, "html-fullscreen", &json!(on));
            }
            Ev::SyncTick => if self.sync_on() { self.sync() },
            Ev::Synced(result) => {
                if let (sent, Some(merged)) = *result {
                    let changed = sinkron::apply(&mut self.store, &sent, &merged);
                    // Satu jendela saja yang menerapkan setelannya; settings.set mengabari jendela lain.
                    if let Some(win) = self.wins.keys().min().copied() { self.emit(win, "synced", &changed) }
                    sinkron::settle(&self.profiles.dir(), &self.store, &merged);
                }
                self.broadcast("sync-state", &sinkron::status(&self.profiles.dir()));
            }
            Ev::Blocked => {
                self.blocked += 1;
                self.broadcast("adblock-stats", &json!({"count": self.blocked}));
            }
            Ev::Side(who, path) => {
                // Permintaan yang sama bisa sampai dari beberapa tab; UI mengabaikan yang berulang.
                let Some(item) = self.extensions.items.iter().find(|item| item["enabled"] == true && !who.is_empty() && (item["sideKey"] == who.as_str() || item["id"] == who.as_str())) else { return };
                let shown = self.wins.iter().filter(|(_, w)| !w.private).max_by_key(|(id, w)| (w.window.is_focused(), **id)).map(|(id, _)| *id);
                if let Some(win) = shown {
                    self.emit(win, "side-open", &json!({"id": item["id"], "path": path}));
                }
            }
            Ev::Update(state) => {
                self.broadcast("update-state", &state);
                self.update = state;
            }
            Ev::UpdateTick => {
                if self.store.settings["autoUpdate"] == true { update::check(self.ctx.proxy.clone()) }
                if self.store.settings["filterLists"] == true && self.store.settings["adblockEnabled"] == true { update::filters(self.ctx.proxy.clone(), &self.profiles.root, true) }
            }
            Ev::Filters => { self.take_filters(); }
            // Fokus yang pindah ke isi popup sendiri bukan berarti popup ditinggal.
            Ev::PopupLeft(close) => {
                // Di uji luar layar, popup tidak pernah menjadi jendela terdepan.
                let outside = cfg!(debug_assertions) && std::env::var_os("FLOW_LUAR").is_some();
                if close || self.popup.as_ref().is_some_and(|popup| popup.window.is_visible() && !outside && unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() }.0 as isize != popup.window.hwnd() as isize) {
                    self.popup_left = self.popup.take().map(|popup| (popup.id, std::time::Instant::now()));
                }
            }
            Ev::PopupSize(width, height) => self.size_popup(width, height),
            Ev::Extensions(None) => self.sync_extensions(),
            Ev::Extensions(Some(loaded)) => self.apply_extensions(loaded),
            Ev::ExtensionAdded { id, runtime, error } => {
                self.extensions.set(&id, "runtimeId", json!(runtime));
                self.extensions.set(&id, "error", json!(error));
                self.broadcast("extensions-changed", &Value::Null);
                if error.is_empty() { self.broadcast("extension-live", &json!(id)) }
            }
            Ev::Clip(id, patch) => {
                clip::apply(&mut self.clips, &id, &patch);
                self.broadcast("downloads-changed", &self.list_downloads());
            }
            Ev::Suggest { win, tab: None, id, list, .. } => self.reply(win, id, &list),
            Ev::Suggest { win, tab: Some(tab), query, list, .. } => {
                if let Some(tab) = self.wins.get(&win).and_then(|w| w.tabs.get(&tab)).filter(|tab| unsafe { let core = &tab.core; text_of!(core.Source) }.starts_with(HOME)) {
                    let _ = tab.view.evaluate_script(&format!("dispatchEvent(new CustomEvent('pufu-suggest',{{detail:{}}}))", json!({"q": query, "web": list})));
                }
            }
            Ev::Script { win, tab, script, context, body } => self.script_message(win, tab, script, context, body),
            Ev::ScriptReply { win, tab, context, n, value } => {
                if let Some(tab) = self.wins.get(&win).and_then(|w| w.tabs.get(&tab)) {
                    let _ = tab::devtools(&tab.core, "Runtime.evaluate", json!({"expression": format!("pufuReply({n},{value})"), "contextId": context}));
                }
            }
            Ev::ScriptFile { win, id, url, result } => {
                let value = match result {
                    Ok((code, libraries)) => match scripts::parse(&code) {
                        Some(meta) => json!({"meta": meta, "code": code, "libraries": libraries, "url": url}),
                        None => json!({"error": "Berkas itu bukan skrip pengguna."}),
                    },
                    Err(error) => json!({"error": error}),
                };
                self.reply(win, id, &value);
            }
            Ev::Agent { id, tool, args } => match self.wins.iter().filter(|(_, w)| !w.private).map(|(id, _)| *id).min() {
                // Selalu jendela yang sama, supaya nomor tab agen tetap berlaku.
                Some(win) => self.emit(win, "agent", &json!({"id": id, "tool": tool, "args": args})),
                None => agen::reply(id, json!({"error": "Hanya jendela privat yang terbuka. Agen butuh jendela biasa."})),
            },
            Ev::Raise => {
                let best = |app: &Self| app.wins.iter().filter(|(_, w)| !w.private).max_by_key(|(id, w)| (w.window.is_focused(), **id)).map(|(id, _)| *id);
                // Hanya ada jendela privat: tautannya butuh jendela biasa, yang mengambilnya sendiri saat siap.
                if best(self).is_none() && !self.wins.is_empty() {
                    let _ = self.new_window(target, false, "", None);
                }
                if let Some(win) = best(self) {
                    if let Some(w) = self.wins.get(&win) {
                        w.window.set_minimized(false);
                        w.window.set_focus();
                    }
                    self.emit(win, "links-waiting", &Value::Null);
                }
            }
            Ev::Package { win, id, file, error } => {
                let result = match error {
                    None => self.extensions.install_package(&file),
                    Some(error) => json!({"error": format!("Unduhan dari Web Store gagal: {error}")}),
                };
                let _ = std::fs::remove_file(file);
                self.sync_extensions();
                self.reply(win, id, &result);
            }
        }
    }

    /// Samakan isi mesin web dengan daftar extension kita: pasang yang aktif, lepas yang mati atau dihapus.
    fn sync_extensions(&self) {
        let Some(tab) = self.wins.values().filter(|w| !w.private).flat_map(|w| w.tabs.values()).find(|tab| !tab.private && tab.slot == 0) else { return };
        let ctx = self.ctx.clone();
        let _ = unsafe {
            tab.core.cast::<ICoreWebView2_13>().and_then(|c| c.Profile()).and_then(|p| p.cast::<ICoreWebView2Profile7>()).and_then(|p| p.GetBrowserExtensions(&ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |_, list| {
                let list = list.map(|list| { let count: u32 = value_of!(list.Count); (0..count).filter_map(|i| list.GetValueAtIndex(i).ok()).collect() }).unwrap_or_default();
                ctx.send(Ev::Extensions(Some(list)));
                Ok(())
            }))))
        };
    }

    fn apply_extensions(&mut self, loaded: Vec<ICoreWebView2BrowserExtension>) {
        let Some(profile) = self.wins.iter().find(|(_, w)| !w.private && w.tabs.values().any(|tab| !tab.private && tab.slot == 0)).and_then(|(win, _)| self.profile_api(*win)).and_then(|p| p.cast::<ICoreWebView2Profile7>().ok()) else { return };
        for item in self.extensions.items.clone() {
            let id = text(&item, "id").to_string();
            let present = loaded.iter().find(|extension| unsafe { text_of!(extension.Id) } == text(&item, "runtimeId"));
            let wanted = item["enabled"] == true && item["deleted"] != true;
            unsafe {
                match present {
                    // Izin situs berubah: lepas dulu, lalu dimuat lagi dengan manifest yang baru.
                    Some(extension) if wanted && item["reload"] == true => {
                        self.extensions.set(&id, "reload", json!(false));
                        let ctx = self.ctx.clone();
                        let _ = extension.Remove(&BrowserExtensionRemoveCompletedHandler::create(Box::new(move |_| { ctx.send(Ev::Extensions(None)); Ok(()) })));
                    }
                    // Dimatikan saja, tidak dilepas: melepas menghapus data extension.
                    Some(extension) if !wanted && item["deleted"] != true => { let _ = extension.Enable(false, &BrowserExtensionEnableCompletedHandler::create(Box::new(|_| Ok(())))); }
                    Some(extension) if wanted && item["restart"] == true => {
                        self.extensions.set(&id, "restart", json!(false));
                        let ctx = self.ctx.clone();
                        let _ = extension.Enable(false, &BrowserExtensionEnableCompletedHandler::create(Box::new(move |_| { ctx.send(Ev::Extensions(None)); Ok(()) })));
                    }
                    Some(extension) if wanted && !value_of!(extension.IsEnabled).as_bool() => {
                        let (ctx, name, runtime) = (self.ctx.clone(), id.clone(), text_of!(extension.Id));
                        let _ = extension.Enable(true, &BrowserExtensionEnableCompletedHandler::create(Box::new(move |result| {
                            let error = result.err().map(|e| format!("Mesin web menolak extension ini ({}).", e.message())).unwrap_or_default();
                            ctx.send(Ev::ExtensionAdded { id: name, runtime, error });
                            Ok(())
                        })));
                    }
                    Some(extension) if !wanted => { let _ = extension.Remove(&BrowserExtensionRemoveCompletedHandler::create(Box::new(|_| Ok(())))); }
                    None if wanted => {
                        let (ctx, name) = (self.ctx.clone(), id.clone());
                        let path = HSTRING::from(self.extensions.path(&id).as_os_str());
                        let _ = profile.AddBrowserExtension(&path, &ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |result, extension| {
                            let runtime = extension.map(|extension| text_of!(extension.Id)).unwrap_or_default();
                            let error = result.err().map(|e| format!("Mesin web menolak extension ini ({}).", e.message())).unwrap_or_default();
                            ctx.send(Ev::ExtensionAdded { id: name, runtime, error });
                            Ok(())
                        })));
                    }
                    _ => {}
                }
            }
            if item["deleted"] == true {
                self.extensions.purge(&id);
            }
        }
        self.broadcast("extensions-changed", &Value::Null);
    }

    /// Popup extension: panel tanpa bingkai di bawah ikonnya, sebesar isinya, dan menutup saat ditinggal.
    /// `right` dan `bottom` adalah sudut kanan bawah ikon, dalam piksel layar dari pojok jendela.
    fn open_popup(&mut self, target: &EventLoopWindowTarget<UserEvent>, win: u32, id: &str, active: &str, right: i32, bottom: i32) {
        // Klik pada ikon yang popupnya terbuka sudah menutupnya lewat fokus; jangan dibuka lagi.
        if self.popup_left.take().is_some_and(|(last, at)| last == id && at.elapsed().as_millis() < 300) {
            return;
        }
        let list = self.extensions.list();
        let (Some(item), Some(w), Some(env)) = (list.iter().find(|item| item["id"] == id), self.wins.get(&win), self.ctx.env.get()) else { return };
        if text(item, "runtimeId").is_empty() || text(item, "popup").is_empty() {
            return;
        }
        let home = format!("chrome-extension://{}/", text(item, "runtimeId"));
        let url = format!("{home}{}", text(item, "popup").trim_start_matches('/'));
        let Ok(window) = WindowBuilder::new().with_title(text(item, "name")).with_decorations(false).with_undecorated_shadow(true).with_resizable(false).with_visible(false).with_inner_size(LogicalSize::new(360.0, 420.0)).with_owner_window(w.window.hwnd()).build(target) else { return };
        unsafe {
            let round = DWMWCP_ROUND;
            let _ = DwmSetWindowAttribute(HWND(window.hwnd() as _), DWMWA_WINDOW_CORNER_PREFERENCE, &round as *const _ as _, size_of_val(&round) as u32);
        }
        let (ctx, runtime, own) = (self.ctx.clone(), id.to_string(), home.clone());
        let open = move |ctx: &Ctx, url: &str| {
            if is_http(url) || url.starts_with(&home) {
                ctx.send(Ev::Emit(win, "open-url-in-new-tab", json!({"url": url})));
                ctx.send(Ev::PopupLeft(true));
            }
        };
        let (links, open_link, ready) = (self.ctx.clone(), open.clone(), self.ctx.clone());
        let view = WebViewBuilder::new().with_environment(env.clone()).with_theme(self.theme())
            .with_initialization_script(tab::side_script(active)).with_initialization_script(include_str!("popup.js"))
            .with_new_window_req_handler(move |url, _| { open_link(&links, &url); wry::NewWindowResponse::Deny })
            // Isi yang tidak pernah melapor ukurannya tetap ditampilkan.
            .with_on_page_load_handler(move |event, _| if matches!(event, wry::PageLoadEvent::Finished) { ready.send(Ev::PopupSize(0.0, 0.0)) })
            .with_ipc_handler(move |request| {
                if !request.uri().to_string().starts_with(&own) { return }
                let body: Value = serde_json::from_str(request.body()).unwrap_or_default();
                if let Some(path) = body["side"].as_str() {
                    ctx.send(Ev::Side(runtime.clone(), path.into()));
                    ctx.send(Ev::PopupLeft(true));
                } else if let Some(url) = body["open"].as_str() {
                    open(&ctx, url);
                } else if let (Some(width), Some(height)) = (body["size"][0].as_f64(), body["size"][1].as_f64()) {
                    ctx.send(Ev::PopupSize(width, height));
                }
            });
        if let Ok(view) = view.with_url(url).build(&window) {
            let (left, closed, mut token) = (self.ctx.clone(), self.ctx.clone(), 0);
            unsafe {
                let _ = view.controller().add_LostFocus(&FocusChangedEventHandler::create(Box::new(move |_, _| { left.send(Ev::PopupLeft(false)); Ok(()) })), &mut token);
                let _ = view.webview().add_WindowCloseRequested(&WindowCloseRequestedEventHandler::create(Box::new(move |_, _| { closed.send(Ev::PopupLeft(true)); Ok(()) })), &mut token);
            }
            self.popup = Some(Popup { window, view, id: id.into(), win, right, bottom });
        }
    }

    fn size_popup(&self, width: f64, height: f64) {
        let Some(popup) = &self.popup else { return };
        let Some(w) = self.wins.get(&popup.win) else { return };
        let (scale, origin) = (popup.window.scale_factor(), w.window.inner_position().unwrap_or_default());
        let top = origin.y + popup.bottom + (6.0 * scale) as i32;
        let floor = w.window.current_monitor().map_or(i32::MAX, |m| m.position().y + m.size().height as i32);
        if width > 0.0 {
            let room = (f64::from(floor.saturating_sub(top)) / scale - 12.0).clamp(200.0, 600.0);
            popup.window.set_inner_size(LogicalSize::new(width.clamp(25.0, 815.0), height.clamp(25.0, room)));
        } else if popup.window.is_visible() {
            return;
        }
        let right = origin.x + popup.right;
        popup.window.set_outer_position(PhysicalPosition::new((right - popup.window.outer_size().width as i32).max(origin.x + 8), top));
        if !popup.window.is_visible() {
            popup.window.set_visible(true);
            let _ = popup.view.focus();
        }
    }

    fn install_store(&self, win: u32, id: u64, url: &str) {
        let Some(extension) = extensions::store_id(url).map(str::to_string) else {
            self.reply(win, id, &json!({"error": "Tautan itu bukan halaman extension Chrome Web Store."}));
            return;
        };
        let version = unsafe {
            let env = self.ctx.env.get().unwrap();
            text_of!(env.BrowserVersionString)
        };
        let file = std::env::temp_dir().join(format!("pufutara-{}.crx", random_hex(6)));
        let proxy = self.ctx.proxy.clone();
        std::thread::spawn(move || {
            let error = extensions::download(&extension, version.split(' ').next().unwrap_or("120"), &file).err();
            let _ = proxy.send_event(UserEvent(Ev::Package { win, id, file, error }));
        });
    }

    fn reply(&self, win: u32, id: u64, value: &Value) {
        if let Some(w) = self.wins.get(&win) {
            let _ = w.shell.evaluate_script(&format!("pufuReply({id},{})", bahasa::reply(value)));
        }
    }

    fn window_event(&mut self, id: WindowId, event: WindowEvent) {
        if self.popup.as_ref().is_some_and(|popup| popup.window.id() == id) {
            if matches!(event, WindowEvent::CloseRequested | WindowEvent::Focused(false)) {
                self.ctx.send(Ev::PopupLeft(matches!(event, WindowEvent::CloseRequested)));
            }
            return;
        }
        let Some((&win, w)) = self.wins.iter_mut().find(|(_, w)| w.window.id() == id) else { return };
        match event {
            WindowEvent::CloseRequested => {
                // Beri UI kesempatan menyimpan daftar tab. Permintaan kedua menutup paksa kalau UI macet.
                if std::mem::replace(&mut w.closing, true) { self.close(win) } else { self.emit(win, "close-requested", &Value::Null) }
            }
            WindowEvent::Destroyed => { self.wins.remove(&win); }
            WindowEvent::Resized(_) => {
                let state = json!({"maximized": w.window.is_maximized(), "fullscreen": w.window.fullscreen().is_some()});
                let minimized = w.window.is_minimized();
                if let Some(w) = self.wins.get_mut(&win).filter(|w| w.minimized != minimized) {
                    w.minimized = minimized;
                    let _ = w.shell.set_visible(!minimized);
                    w.show_tabs();
                }
                self.emit(win, "window-state-changed", &state);
            }
            _ => {}
        }
    }
}

/// Taruh jendela di tengah area kerja layarnya (tanpa bilah tugas). Jendela berikutnya bergeser sedikit supaya yang lama tetap terlihat.
fn center(window: &Window, order: i32) {
    #[cfg(debug_assertions)]
    if std::env::var_os("FLOW_LUAR").is_some() {
        window.set_outer_position(tao::dpi::PhysicalPosition::new(-9000, 0));
        return;
    }
    use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    if !unsafe { GetMonitorInfoW(MonitorFromWindow(windows::Win32::Foundation::HWND(window.hwnd() as _), MONITOR_DEFAULTTONEAREST), &mut info) }.as_bool() {
        return;
    }
    let area = info.rcWork;
    let (width, height, size) = (area.right - area.left, area.bottom - area.top, window.outer_size());
    let (w, h) = ((size.width as i32).min(width), (size.height as i32).min(height));
    if (w, h) != (size.width as i32, size.height as i32) {
        window.set_inner_size(PhysicalSize::new(w as u32, h as u32));
    }
    let shift = order % 6 * 28;
    window.set_outer_position(PhysicalPosition::new((area.left + (width - w) / 2 + shift).min(area.right - w), (area.top + (height - h) / 2 + shift).min(area.bottom - h)));
}

struct Adopt {
    info: Value,
    at: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
}

/// Kode QR sebagai jalur SVG, satu kotak per titik gelap.
fn qr(text: &str) -> Value {
    let Ok(code) = qrcodegen::QrCode::encode_text(text, qrcodegen::QrCodeEcc::Medium) else { return Value::Null };
    let size = code.size();
    let path: String = (0..size).flat_map(|y| (0..size).map(move |x| (x, y))).filter(|(x, y)| code.get_module(*x, *y)).map(|(x, y)| format!("M{x} {y}h1v1h-1z")).collect();
    json!({"size": size, "path": path})
}

fn memory(list: &ICoreWebView2ProcessExtendedInfoCollection, frames: &HashMap<u32, String>) -> windows::core::Result<Value> {
    use windows::Win32::{Foundation::CloseHandle, System::{ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS}, SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX}, Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION}}};
    let usage = |pid: u32| unsafe {
        let mut counters = PROCESS_MEMORY_COUNTERS::default();
        if let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let _ = GetProcessMemoryInfo(process, &mut counters, size_of::<PROCESS_MEMORY_COUNTERS>() as u32);
            let _ = CloseHandle(process);
        }
        counters.PagefileUsage as u64 / 1024
    };
    let app = usage(std::process::id());
    let mut computer = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    let _ = unsafe { GlobalMemoryStatusEx(&mut computer) };
    let (mut total, mut tabs) = (app, json!({}));
    unsafe {
        let count: u32 = value_of!(list.Count);
        for index in 0..count {
            let item = list.GetValueAtIndex(index)?;
            let info = item.ProcessInfo()?;
            let pid: i32 = value_of!(info.ProcessId);
            let kb = usage(pid as u32);
            total += kb;
            let frame = item.AssociatedFrameInfos()?.GetIterator()?;
            let mut more: windows::core::BOOL = value_of!(frame.HasCurrent);
            while more.as_bool() {
                if let Ok(current) = frame.GetCurrent()?.cast::<ICoreWebView2FrameInfo2>() {
                    if let Some(tab) = frames.get(&value_of!(current.FrameId)) {
                        tabs[tab] = json!(kb);
                    }
                }
                more = value_of!(frame.MoveNext);
            }
        }
    }
    Ok(json!({"total": total, "app": app, "computer": computer.ullTotalPhys / 1024, "tabs": tabs}))
}

/// Lama komputer tidak disentuh, di program mana pun.
fn idle_ms() -> u64 {
    use windows::Win32::{System::SystemInformation::GetTickCount, UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO}};
    let mut info = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe { if GetLastInputInfo(&mut info).as_bool() { GetTickCount().wrapping_sub(info.dwTime) as u64 } else { 0 } }
}

fn shell_open(file: &str, parameters: &str) {
    unsafe { ShellExecuteW(None, None, &HSTRING::from(file), &HSTRING::from(parameters), None, SW_SHOWNORMAL) };
}

fn open_external(url: &str) {
    let allowed = ["http", "https", "mailto", "tel", "webcal", "magnet"];
    if url::Url::parse(url).is_ok_and(|u| allowed.contains(&u.scheme())) {
        shell_open(url, "");
    }
}

/// shortcut: alamat gratis Google tanpa kunci, bisa berubah sewaktu-waktu. Kalau mati, pindah ke layanan yang berkunci.
fn translate(texts: &[Value], to: &str) -> Option<Vec<Value>> {
    let mut body = url::form_urlencoded::Serializer::new(String::new());
    body.append_pair("tl", to);
    texts.iter().filter_map(Value::as_str).for_each(|text| { body.append_pair("q", text); });
    let headers = [("Content-Type".to_string(), "application/x-www-form-urlencoded;charset=UTF-8".to_string())];
    let reply = net::request("POST", "https://translate.googleapis.com/translate_a/t?client=gtx&sl=auto&format=html", &headers, body.finish().as_bytes(), 4 << 20, |_| true).ok().filter(|reply| reply.status == 200)?;
    let Ok(Value::Array(list)) = serde_json::from_slice(&reply.body) else { return None };
    // Dengan bahasa asal otomatis, tiap jawaban berbentuk [terjemahan, bahasa]. Teks yang sudah berbahasa tujuan dibiarkan.
    (list.len() == texts.len()).then(|| list.into_iter().zip(texts).map(|(item, text)| if item[1] == to { text.clone() } else if item.is_array() { item[0].clone() } else { item }).collect())
}

/// DNS mesin web dibaca dari `Local State` saat mesinnya menyala. Flag baris perintahnya sudah tidak dipatuhi.
fn engine_dns(dir: &Path, settings: &Value) {
    let file = dir.join("Local State");
    let server = text(settings, "dnsServer");
    let wanted = if server.is_empty() { Value::Null } else { json!({"mode": if settings["dnsStrict"] == true { "secure" } else { "automatic" }, "templates": server}) };
    let read = || if file.exists() { util::read_json(&file) } else { Some(json!({})) };
    if read().is_none_or(|state| state["dns_over_https"] == wanted) { return }
    // Mesin dari sebelum dibuka ulang menulis berkas ini saat berhenti, jadi tunggu sampai kuncinya dilepas.
    for _ in 0..100 {
        if !dir.join("lockfile").exists() { break }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let Some(Value::Object(mut state)) = read() else { return };
    if wanted.is_null() { state.remove("dns_over_https"); } else { state.insert("dns_over_https".into(), wanted); }
    let _ = util::write_json(&file, &Value::Object(state));
}

fn main() {
    // Dipanggil installer: muncul di daftar browser Windows tanpa membuka jendela.
    if util::flags().any(|flag| flag == "--daftar") {
        utama::register();
        return;
    }
    let profiles = Profiles::start();
    if util::flags().any(|flag| flag == "--mcp") {
        agen::run(&profiles);
        return;
    }
    let Some(signal) = profiles.claim() else { return };
    if profiles.is_guest() {
        profiles.wipe_guest();
    }
    profiles.mark_used();
    taskbar::separate(&profiles);
    utama::rename_shortcuts();
    // Titipan lama yang tidak sempat dibuka dibuang; yang baru datang lewat jendelanya sendiri.
    profiles.take_links();
    if let Some(link) = util::target() {
        profiles.leave_link(&link);
    }

    let mut events = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = events.create_proxy();
    let raw = signal.0 as isize;
    std::thread::spawn(move || {
        use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};
        while unsafe { WaitForSingleObject(HANDLE(raw as _), INFINITE) }.0 == 0 {
            if proxy.send_event(UserEvent(Ev::Raise)).is_err() {
                return;
            }
        }
    });

    let dir = profiles.dir();
    let mut store = Store::new(dir.clone());
    // Versi portabel tidak menawarkan diri menjadi browser utama: alamat exe-nya bisa hilang bersama flashdisknya.
    if util::portable().is_some() {
        store.settings["askDefault"] = json!(false);
    }
    // Profil yang belum memilih bahasa, juga tamu dan pemilih profil, ikut profil utama. Pemasangan baru mulai dalam bahasa Inggris; pengguna lama tetap Indonesia.
    if text(&store.settings, "language").is_empty() {
        let main = util::read_json(&profiles.root.join("Default").join("settings.json")).unwrap_or_default();
        store.settings["language"] = json!(match text(&main, "language") { code if bahasa::known(code) => code, _ if main["welcomed"] == true => "id", _ => "en" });
    }
    let (language, languages) = (text(&store.settings, "language").to_string(), profiles.root.join("Bahasa"));
    if bahasa::start(&language, &languages) {
        std::thread::spawn(move || update::language(&language, &languages));
    }
    net::dns::set(text(&store.settings, "dnsServer"), store.settings["dnsStrict"] == true);
    engine_dns(&dir.join("WebView").join("EBWebView"), &store.settings);
    let ctx = Rc::new(Ctx { proxy: events.create_proxy(), env: OnceCell::new(), lent: RefCell::default(), adblock: RefCell::new(Adblock::new(&store.settings)), guard: RefCell::new(Guard::new(dir.join("locks.json"))), certs: RefCell::default(), first: RefCell::default(), shortcuts: RefCell::new(tab::shortcuts(&store.settings)), dir: dir.clone() });
    let mut app = App {
        ctx, store,
        vault: Vault::new(dir.join("vault.json")),
        extensions: Extensions::new(dir.join("Extensions")),
        scripts: Scripts::new(dir.join("Scripts")),
        profiles, wins: HashMap::new(), downloads: vec![], clips: vec![], pending: HashMap::new(), seq: 0, blocked: 0, popup: None, popup_left: None, extensions_ready: false, update: json!({}), restart: false,
        restore: util::flags().any(|a| a == "--pulihkan"), sessions: BTreeMap::new(), signal: Some(signal),
    };
    app.ctx.guard.borrow_mut().blocked = guard::clean_all(&app.store.settings["blockedSites"]);
    app.extensions.upgrade();
    // Mesin web butuh paling lama untuk menyala, jadi dimulai selagi jendelanya masih dibuat.
    if let Ok(env) = tab::engine(&dir.join("WebView"), engine_args(&app.store.settings), true) {
        let _ = app.ctx.env.set(env);
    }
    // Sebelum jendela: halaman pertama dimuat sangat awal dan harus sudah kena saringan.
    if app.profiles.current != profiles::PICKER && app.store.settings["filterLists"] == true && app.store.settings["adblockEnabled"] == true { update::filters(app.ctx.proxy.clone(), &app.profiles.root, false) }
    if let Err(error) = app.new_window(&events, false, "", None) {
        let refused = error.contains("0x8007139F");
        // Mesin lama masih jalan dengan setelan lama. Sekali saja: hentikan, lalu mulai dari proses baru yang bersih.
        if refused && !util::flags().any(|a| a == "--ulang") && app.profiles.free_engine() {
            app.signal.take().into_iter().for_each(Profiles::release);
            let _ = std::env::current_exe().and_then(|exe| std::process::Command::new(exe).arg("--ulang").args(std::env::args_os().skip(1)).spawn());
            return;
        }
        let hint = if !refused { "Flow tidak bisa dibuka. Pastikan Microsoft Edge WebView2 Runtime terpasang." }
            else if app.profiles.others_open() { "Login akun ini sedang dipakai di tab akun lain dengan setelan mesin yang berbeda. Tutup tab itu, lalu buka Flow lagi." }
            else { "Mesin web Flow yang lama belum berhenti. Mulai ulang komputer, lalu buka Flow lagi." };
        rfd::MessageDialog::new().set_title("Flow Browser").set_description(format!("{}\n\n{error}", bahasa::t(hint))).show();
        return;
    }
    tab::cool();
    if app.profiles.current != profiles::PICKER {
        agen::serve(app.store.settings["agentAccess"] == true && !app.profiles.is_guest(), &app.profiles.dir(), &app.ctx.proxy);
        update::schedule(app.ctx.proxy.clone());
        if !app.profiles.is_guest() { sinkron::schedule(app.ctx.proxy.clone()) }
    }
    events.run_return(|event, target, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(UserEvent(event)) => app.event(target, event),
            Event::WindowEvent { window_id, event, .. } => app.window_event(window_id, event),
            _ => {}
        }
        if app.wins.is_empty() {
            *flow = ControlFlow::Exit;
        }
    });
    app.downloads.iter().filter(|d| d.ended.is_none()).filter_map(|d| d.fast.as_ref()).for_each(|job| job.cancel());
    agen::serve(false, &app.profiles.dir(), &app.ctx.proxy);
    let App { profiles, ctx, restart, signal, .. } = app;
    drop(ctx);
    signal.into_iter().for_each(Profiles::release);
    if restart {
        profiles.restart();
        return;
    }
    if profiles.is_guest() {
        profiles.wipe_guest();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tab_pertama_ditebak() {
        let tabs = [json!({"url": "https://a.id/", "active": false}), json!({"url": "https://b.id/", "active": true})];
        let link = ["https://c.id/".to_string()];
        let hasil = |order: usize, url: &str| Some((order, url.to_string()));
        assert_eq!(first_tab("", &[], &tabs, true, "http://rumah/"), hasil(2, "https://b.id/"));
        assert_eq!(first_tab("", &link, &tabs, true, "http://rumah/"), hasil(3, "https://c.id/"));
        assert_eq!(first_tab("", &link, &tabs, false, ""), hasil(1, "https://c.id/"));
        assert_eq!(first_tab("", &[], &tabs, false, "http://rumah/"), hasil(1, "http://rumah/"));
        assert_eq!(first_tab("https://d.id/", &[], &[], true, "http://rumah/"), hasil(1, "https://d.id/"));
        assert_eq!(first_tab("", &[], &[], false, ""), None);
        assert_eq!(first_tab("", &[], &[json!({"url": "flow://settings", "active": true})], true, "http://rumah/"), None);
    }

    /// Butuh internet: `build.bat test -- --ignored`.
    #[test]
    #[ignore]
    fn translates_in_order() {
        // Semua kode di TRANSLATE_LANGUAGES (ui/tools.js) harus dikenal layanannya.
        let list = include_str!("../ui/tools.js").split_once("const TRANSLATE_LANGUAGES = {").unwrap().1.split_once("};").unwrap().0;
        let codes: Vec<&str> = list.split(", ").filter_map(|item| item.split_once(": ")).map(|(code, _)| code.trim().trim_matches('\'')).collect();
        assert_eq!(codes.len(), 22);
        for code in codes {
            let water = translate(&[json!("Good night, my friend"), json!("I drink water every morning")], code).unwrap_or_else(|| panic!("{code}"));
            assert_eq!(water.len(), 2);
            assert_eq!(water[1] == "I drink water every morning", code == "en", "{code}");
        }
    }
}
