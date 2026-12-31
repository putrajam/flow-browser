//! Satu tab = satu WebView2 asli yang ditaruh di atas UI. Semua kejadiannya diteruskan ke loop utama.
use crate::{adblock::Adblock, guard::Guard, saringan, util::is_http};
use serde_json::{json, Value};
use std::{cell::{Cell, OnceCell, RefCell}, collections::HashSet, rc::Rc, result::Result};
use tao::{event_loop::EventLoopProxy, window::Window};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::core::{Interface, BOOL, HSTRING};
use windows::Win32::Globalization::{GetUserDefaultUILanguage, LCIDToLocaleName, LOCALE_ALLOW_NEUTRAL_NAMES};
use wry::{WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

pub const HOME: &str = "http://pufu.localhost/home.html";

pub enum Ev {
    Shell(u32, String),
    Page { win: u32, tab: String, source: String, body: String },
    Emit(u32, &'static str, Value),
    Tab(u32, String, &'static str, Value),
    Reply(u32, u64, Value),
    Dialog { win: u32, tab: String, args: ICoreWebView2ScriptDialogOpeningEventArgs, deferral: ICoreWebView2Deferral },
    Permission { win: u32, tab: String, args: ICoreWebView2PermissionRequestedEventArgs, deferral: ICoreWebView2Deferral },
    Download { win: u32, tab: String, args: ICoreWebView2DownloadStartingEventArgs, deferral: ICoreWebView2Deferral },
    DownloadTick,
    /// Perintah dari agen AI (agen.rs), dijawab lewat RPC agent.reply.
    Agent { id: u64, tool: String, args: Value },
    Fullscreen(u32, bool),
    Blocked,
    Raise,
    /// Halaman membuka tab baru. Pembukanya menunggu sampai tab itu siap, supaya keduanya bisa saling mengirim pesan.
    /// Data login yang tabnya tidak terbuka selesai dihapus.
    Cleared(u32, String),
    Opened { win: u32, tab: String, url: String, background: bool, args: ICoreWebView2NewWindowRequestedEventArgs, deferral: ICoreWebView2Deferral },
    /// Kabar dari pengunduh video.
    Clip(String, Value),
    /// Kabar dari unduhan cepat.
    Fast(String, crate::cepat::News),
    /// Saran pencarian dari internet. tab None berarti untuk kotak alamat.
    Suggest { win: u32, tab: Option<String>, id: u64, query: String, list: Value },
    /// Permintaan skrip pengguna. `context` adalah dunia JavaScript asalnya.
    Script { win: u32, tab: String, script: String, context: i64, body: Value },
    ScriptReply { win: u32, tab: String, context: i64, n: Value, value: Value },
    ScriptFile { win: u32, id: u64, url: String, result: Result<(String, String), String> },
    /// Extension minta panel sampingnya dibuka: kunci atau id extension itu, lalu halaman di dalamnya.
    Side(String, String),
    Update(Value),
    UpdateTick,
    /// Daftar iklan selesai dibaca di latar.
    Filters,
    SyncTick,
    /// Yang dikirim, dan hasil gabungannya kalau berhasil.
    Synced(Box<(Value, Option<Value>)>),
    /// true: popup minta ditutup sendiri; false: popup kehilangan fokus.
    PopupLeft(bool),
    /// Ukuran isi popup; nol berarti halamannya selesai dimuat tanpa melapor.
    PopupSize(f64, f64),
    /// None: daftar dari mesin web belum ditanyakan.
    Extensions(Option<Vec<ICoreWebView2BrowserExtension>>),
    ExtensionAdded { id: String, runtime: String, error: String },
    Package { win: u32, id: u64, file: std::path::PathBuf, error: Option<String> },
}

pub struct UserEvent(pub Ev);
// Objek COM di dalamnya hanya dibuat dan dipakai di thread utama. Thread lain hanya mengirim Raise dan Package.
unsafe impl Send for UserEvent {}

pub struct Ctx {
    pub proxy: EventLoopProxy<UserEvent>,
    pub env: OnceCell<ICoreWebView2Environment>,
    /// Mesin web milik profil lain yang loginnya dipakai di tab sini. Urutannya menjadi nomor `slot` mulai `LENT`, jadi tidak pernah dihapus.
    pub lent: RefCell<Vec<(String, ICoreWebView2Environment)>>,
    pub adblock: RefCell<Adblock>,
    pub guard: RefCell<Guard>,
    pub certs: RefCell<HashSet<String>>,
    /// Pintasan buatan pengguna: perintah dan kombinasinya.
    pub shortcuts: RefCell<Vec<(String, String)>>,
    pub dir: std::path::PathBuf,
    /// Menampilkan tab pertama begitu isinya datang, juga selagi UI masih dibuat.
    pub first: RefCell<Option<Box<dyn FnOnce()>>>,
}

impl Ctx {
    pub fn send(&self, event: Ev) {
        let _ = self.proxy.send_event(UserEvent(event));
    }
}

#[macro_export]
macro_rules! text_of {
    ($object:ident . $method:ident) => {{
        let mut value = windows::core::PWSTR::null();
        let _ = $object.$method(&mut value);
        webview2_com::take_pwstr(value)
    }};
}

#[macro_export]
macro_rules! value_of {
    ($object:ident . $method:ident) => {{
        let mut value = Default::default();
        let _ = $object.$method(&mut value);
        value
    }};
}

/// Kode galat WebView2 disamakan dengan kode Chromium yang sudah dikenal layar error di UI.
fn error_code(status: COREWEBVIEW2_WEB_ERROR_STATUS) -> i32 {
    match status.0 {
        1..=5 => -200,
        6 => -109,
        7 => -118,
        9 | 14 => -3,
        10 => -101,
        11 => -106,
        12 => -102,
        13 => -105,
        _ => -2,
    }
}

pub fn host(url: &str) -> String {
    url::Url::parse(url).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default()
}

/// Pintasan yang ditekan saat fokus ada di halaman web. Pasangannya di UI: commandFromEvent (script.js).
fn command(key: u32, ctrl: bool, shift: bool, alt: bool) -> Option<String> {
    let pick = |a: &str, b: &str| Some(if shift { a } else { b }.to_string());
    if alt && !ctrl {
        return match key {
            0x25 => Some("back".into()),
            0x27 => Some("forward".into()),
            0x24 => Some("home".into()),
            0x54 => Some("translate".into()),
            0x41 => Some("tools".into()),
            _ => None,
        };
    }
    if alt {
        return None; // AltGr dipakai mengetik simbol.
    }
    if !ctrl {
        return match key {
            0x74 => Some("reload".into()),
            0x7A => Some("fullscreen".into()),
            0x7B => Some("devtools".into()),
            0x75 => Some("focus-omnibox".into()),
            0x72 => pick("find-previous", "find-next"),
            0x1B if shift => Some("tasks".into()),
            _ => None,
        };
    }
    match (char::from_u32(key).unwrap_or(' '), shift) {
        ('A', true) => Some("palette".into()),
        ('M', true) => Some("profiles".into()),
        ('E', true) => Some("reader".into()),
        ('S', _) => pick("screenshot", "save-page"),
        ('P', _) => pick("pip", "print"),
        ('T', _) => pick("reopen-tab", "new-tab"),
        ('N', _) => pick("new-private-window", "new-window"),
        ('W', _) => Some("close-tab".into()),
        ('\t', _) => pick("prev-tab", "next-tab"),
        ('1'..='8', false) => Some(format!("select-tab-{}", key - 0x30)),
        ('9', false) => Some("select-last-tab".into()),
        ('0', false) => Some("zoom-reset".into()),
        ('L', true) => Some("lock-now".into()),
        ('K', true) => Some("wind-tab".into()),
        ('L' | 'K', false) => Some("focus-omnibox".into()),
        ('R', _) => pick("hard-reload", "reload"),
        ('F' | 'G', _) => pick("find-previous", "find"),
        ('D', _) => pick("split", "bookmark"),
        ('O', true) => Some("bookmarks".into()),
        ('H', false) => Some("history".into()),
        ('J', false) => Some("downloads".into()),
        ('U', false) => Some("view-source".into()),
        ('B', true) => Some("bookmark-bar".into()),
        ('I', true) => Some("devtools".into()),
        ('.', true) => Some("clear-data".into()), // VK_DELETE
        _ => match key {
            0xBB | 0x6B => Some("zoom-in".into()),
            0xBD | 0x6D => Some("zoom-out".into()),
            0x60 => Some("zoom-reset".into()),
            0xBF => Some("shortcuts".into()),
            _ => None,
        },
    }
}

pub fn shortcuts(settings: &Value) -> Vec<(String, String)> {
    settings["shortcuts"].as_object().into_iter().flatten().map(|(command, combo)| (command.clone(), combo.as_str().unwrap_or("").to_string())).collect()
}

/// Pintasan buatan pengguna didahulukan; bawaan sebuah perintah mati kalau perintah itu sudah diberi pintasan lain. Pasangannya: shortcuts.js.
fn command_for(own: &[(String, String)], key: u32, ctrl: bool, shift: bool, alt: bool) -> Option<String> {
    let combo = format!("{}:{key}", ctrl as u8 * 4 + shift as u8 * 2 + alt as u8);
    own.iter().find(|(_, keys)| *keys == combo).map(|(command, _)| command.clone())
        .or_else(|| command(key, ctrl, shift, alt).filter(|usual| !own.iter().any(|(command, _)| command == usual)))
}

fn request_kind(kind: COREWEBVIEW2_WEB_RESOURCE_CONTEXT) -> u16 {
    match kind {
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE => saringan::IMAGE,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT => saringan::SCRIPT,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET => saringan::STYLE,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH | COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST | COREWEBVIEW2_WEB_RESOURCE_CONTEXT_EVENT_SOURCE => saringan::FETCH,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA => saringan::MEDIA,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT => saringan::FONT,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_PING => saringan::PING,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_WEBSOCKET => saringan::SOCKET,
        _ => saringan::OTHER,
    }
}

/// Skrip yang menyembunyikan sisa iklan di halaman ini, atau None kalau tidak ada yang perlu disembunyikan.
fn hide_ads(block: &Adblock, page: &str) -> Option<String> {
    let host = saringan::host_of(page)?.to_ascii_lowercase();
    if !block.works_on(page) { return None }
    let css: String = block.lists.as_ref()?.hidden(&host).iter().map(|selector| format!("{selector}{{display:none!important}}\n")).collect();
    let youtube = host == "youtube.com" || host.ends_with(".youtube.com");
    // Lembar gaya buatan tidak terhalang aturan CSP halaman; pemilih yang tidak dikenal dilewati satu per satu oleh mesin web.
    (youtube || !css.is_empty()).then(|| format!("{}{{const s=new CSSStyleSheet();s.replaceSync({});document.adoptedStyleSheets=[...document.adoptedStyleSheets,s]}}", if youtube { include_str!("youtube.js") } else { "" }, json!(css)))
}

const SIDE: &str = "http://pufu.localhost/sisi?k=*";

/// Skrip untuk halaman extension di panel samping dan popup. `active` adalah alamat tab yang sedang dilihat.
pub fn side_script(active: &str) -> String {
    include_str!("sisi.js").replace("PUFU_AKTIF", &json!(active).to_string())
}

pub struct Tab {
    /// Tidak meninggalkan riwayat, sandi, atau izin; bisa juga berada di jendela biasa (Tab Angin).
    pub private: bool,
    /// Login ke berapa (2 dan seterusnya punya cookie sendiri di profil yang sama); 0 = login utama.
    pub slot: u8,
    pub view: WebView,
    pub core: ICoreWebView2,
    pub last_dialog: u64,
    pub shown: bool,
    /// Jendela pemilik tab. Berubah saat tab dilepas atau dipindah, tanpa memuat ulang halamannya.
    pub home: Rc<Cell<u32>>,
    /// Kapan halaman ini terakhir mengirim data ke server. Yang sedang mengunggah tidak ditidurkan.
    pub sent: Rc<Cell<u64>>,
    scripts: Rc<RefCell<Vec<String>>>,
    listening: bool,
}

thread_local! { static SPARE: Cell<Option<ICoreWebView2Controller>> = const { Cell::new(None) }; }

pub fn cool() {
    if let Some(spare) = SPARE.take() { let _ = unsafe { spare.Close() }; }
}

/// Mesin web untuk satu proses. Semua WebView2 di proses ini memakai argumen yang sama.
pub fn engine(dir: &std::path::Path, args: String, warm: bool) -> Result<ICoreWebView2Environment, webview2_com::Error> {
    let (tx, rx) = std::sync::mpsc::channel();
    let options = CoreWebView2EnvironmentOptions::default();
    unsafe {
        // Dipanggil sebelum jendela pertama ada, padahal biasanya jendela itulah yang menyiapkan COM.
        let _ = windows::Win32::System::Ole::OleInitialize(None);
        options.set_additional_browser_arguments(args);
        options.set_are_browser_extensions_enabled(true);
        let mut language = [0; 85];
        // Bahasa tampilan Windows, bukan format wilayahnya.
        LCIDToLocaleName(GetUserDefaultUILanguage() as u32, Some(&mut language), LOCALE_ALLOW_NEUTRAL_NAMES);
        options.set_language(String::from_utf16_lossy(&language).trim_end_matches('\0').into());
        CreateCoreWebView2EnvironmentWithOptions(None, &HSTRING::from(dir), &ICoreWebView2EnvironmentOptions::from(options), &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |code, env| {
            let _ = tx.send(code.and_then(|_| env.ok_or_else(|| windows::core::Error::from(windows::Win32::Foundation::E_POINTER))));
            Ok(())
        }))).map_err(webview2_com::Error::WindowsError)?;
    }
    let env = webview2_com::wait_with_pump(rx)?.map_err(webview2_com::Error::WindowsError)?;
    if !warm {
        return Ok(env);
    }
    // Membuat env saja belum menyalakan prosesnya. Permintaan pertama ini yang menyalakan. Hasilnya ditutup `cool` sesudah tab pertama ada, supaya mesinnya tidak sempat berhenti.
    unsafe {
        let _ = env.CreateCoreWebView2Controller(windows::Win32::UI::WindowsAndMessaging::HWND_MESSAGE, &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(|_, spare| {
            SPARE.set(spare);
            Ok(())
        })));
    }
    Ok(env)
}

/// Nomor `slot` pertama untuk login profil lain (`Ctx.lent`).
pub const LENT: u8 = 10;

/// Nama profil mesin web. Foldernya di EBWebView diberi awalan WV2Profile_ oleh mesin.
pub fn slot_name(slot: u8) -> String {
    format!("login-{slot}")
}

#[allow(clippy::too_many_arguments)]
pub fn create(ctx: &Rc<Ctx>, window: &Window, win: u32, id: &str, url: &str, private: bool, slot: u8, theme: wry::Theme, dark: bool, scripts: &[(String, bool, String)], side: Option<&str>) -> Result<Tab, String> {
    let env = match slot.checked_sub(LENT) {
        Some(at) => ctx.lent.borrow().get(at as usize).map(|(_, env)| env.clone()),
        None => ctx.env.get().cloned(),
    }.ok_or("mesin web belum siap")?;
    let home = Rc::new(Cell::new(win));
    let (page_ctx, page_tab, page_home, dir) = (ctx.clone(), id.to_string(), home.clone(), ctx.dir.clone());
    let quiet = Rc::new(Cell::new(0u64));
    let page_quiet = quiet.clone();
    let sent = Rc::new(Cell::new(0u64));
    let mut builder = WebViewBuilder::new();
    if let Some(active) = side {
        builder = builder.with_initialization_script(side_script(active));
    }
    if (1..LENT).contains(&slot) {
        builder = builder.with_profile_name(slot_name(slot));
    }
    let view = builder
        .with_environment(env.clone())
        .with_incognito(private)
        .with_visible(false)
        .with_focused(false)
        .with_theme(theme)
        .with_devtools(true)
        .with_browser_accelerator_keys(false)
        .with_custom_protocol("pufu".into(), move |_, request| {
            // Gambar latar milik pengguna hanya untuk beranda, bukan untuk situs lain.
            let own = request.headers().get("referer").is_some_and(|r| r.as_bytes().starts_with(b"http://pufu.localhost/"));
            if request.uri().path() == "/latar" && own {
                return crate::background(&dir);
            }
            if let Some(host) = request.uri().path().strip_prefix("/ikon/").filter(|_| own) {
                return crate::ikon::serve(&dir, host, !private && request.uri().query() == Some("ambil"));
            }
            crate::serve(request.uri().path(), false)
        })
        .with_initialization_script_for_main_only(include_str!("page.js"), true)
        .with_ipc_handler(move |request| if request.body() == "latar" { page_quiet.set(crate::util::now_ms()) } else { page_ctx.send(Ev::Page { win: page_home.get(), tab: page_tab.clone(), source: request.uri().to_string(), body: request.body().clone() }) })
        .build_as_child(window)
        .map_err(|e| e.to_string())?;
    let core = view.webview();
    unsafe { attach(ctx, &env, &view, &core, &home, &quiet, &sent, private, id) }.map_err(|e| e.to_string())?;
    if dark {
        force_dark(&core, true);
    }
    let mut tab = Tab { private, slot, view, core, last_dialog: 0, shown: false, home, sent, scripts: Rc::default(), listening: false };
    tab.set_scripts(ctx, id, scripts);
    // Alamat kosong: tab ini diisi mesin web sendiri, sebagai jendela yang dibuka sebuah halaman.
    if !url.is_empty() {
        unsafe { tab.core.Navigate(&HSTRING::from(url)) }.map_err(|e| e.to_string())?;
    }
    Ok(tab)
}

impl Tab {
    /// Daftarkan skrip pengguna untuk halaman berikutnya. Tab tanpa skrip tidak memakai apa pun dari sini.
    pub fn set_scripts(&mut self, ctx: &Rc<Ctx>, id: &str, scripts: &[(String, bool, String)]) {
        for old in self.scripts.borrow_mut().drain(..) {
            let _ = devtools(&self.core, "Page.removeScriptToEvaluateOnNewDocument", json!({"identifier": old}));
        }
        if scripts.is_empty() {
            return;
        }
        if !std::mem::replace(&mut self.listening, true) {
            let _ = devtools(&self.core, "Page.enable", json!({}));
            let _ = devtools(&self.core, "Runtime.enable", json!({}));
            let (ctx, tab, win, mut token) = (ctx.clone(), id.to_string(), self.home.clone(), 0i64);
            let _ = unsafe { self.core.GetDevToolsProtocolEventReceiver(windows::core::w!("Runtime.bindingCalled")).and_then(|receiver| receiver.add_DevToolsProtocolEventReceived(&DevToolsProtocolEventReceivedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let event: Value = serde_json::from_str(&text_of!(args.ParameterObjectAsJson)).unwrap_or(Value::Null);
                // Jembatan hanya ada di dunia skrip itu sendiri, jadi namanya cukup untuk mengenali pengirimnya.
                if let Some(script) = event["name"].as_str().and_then(|name| name.strip_prefix("pufuGM_")) {
                    let body = serde_json::from_str(event["payload"].as_str().unwrap_or("")).unwrap_or(Value::Null);
                    ctx.send(Ev::Script { win: win.get(), tab: tab.clone(), script: script.into(), context: event["executionContextId"].as_i64().unwrap_or(0), body });
                }
                Ok(())
            })), &mut token)) };
        }
        for (script, isolated, source) in scripts {
            let mut params = json!({"source": source});
            if *isolated {
                params["worldName"] = json!(format!("pufu-{script}"));
                let _ = devtools(&self.core, "Runtime.addBinding", json!({"name": format!("pufuGM_{script}"), "executionContextName": format!("pufu-{script}")}));
            }
            let ids = self.scripts.clone();
            let _ = unsafe { self.core.CallDevToolsProtocolMethod(windows::core::w!("Page.addScriptToEvaluateOnNewDocument"), &HSTRING::from(params.to_string()), &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |_, result| {
                if let Some(id) = serde_json::from_str::<Value>(&result).ok().and_then(|r| r["identifier"].as_str().map(str::to_string)) {
                    ids.borrow_mut().push(id);
                }
                Ok(())
            }))) };
        }
    }
}

/// Isi aliran, paling banyak 256 KB.
unsafe fn read_stream(stream: &windows::Win32::System::Com::IStream) -> Vec<u8> {
    let (mut all, mut part) = (Vec::new(), [0u8; 8192]);
    while all.len() < 256 * 1024 {
        let mut got = 0u32;
        if stream.Read(part.as_mut_ptr().cast(), part.len() as u32, Some(&mut got)).is_err() || got == 0 {
            break;
        }
        all.extend_from_slice(&part[..got as usize]);
    }
    all
}

pub fn playing(core: &ICoreWebView2) -> bool {
    let mut on = windows::core::BOOL::default();
    core.cast::<ICoreWebView2_8>().is_ok_and(|c| unsafe { c.IsDocumentPlayingAudio(&mut on) }.is_ok()) && on.as_bool()
}

pub fn devtools(core: &ICoreWebView2, method: &str, params: Value) -> windows::core::Result<()> {
    unsafe { core.CallDevToolsProtocolMethod(&HSTRING::from(method), &HSTRING::from(params.to_string()), &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(|_, _| Ok(())))) }
}

/// Gelapkan situs yang tidak punya mode gelap.
pub fn force_dark(core: &ICoreWebView2, on: bool) {
    let _ = devtools(core, "Emulation.setAutoDarkModeOverride", if on { json!({"enabled": true}) } else { json!({}) });
}

#[allow(clippy::too_many_arguments)]
unsafe fn attach(ctx: &Rc<Ctx>, env: &ICoreWebView2Environment, view: &WebView, core: &ICoreWebView2, home: &Rc<Cell<u32>>, quiet: &Rc<Cell<u64>>, sent: &Rc<Cell<u64>>, private: bool, id: &str) -> windows::core::Result<()> {
    let settings = core.Settings()?;
    settings.SetIsStatusBarEnabled(false)?;
    settings.SetAreDefaultScriptDialogsEnabled(false)?;
    settings.SetIsBuiltInErrorPageEnabled(false)?;
    // Cubitan touchpad ada dua macam: yang baru memperbesar isi halaman, yang lama terkirim sebagai Ctrl+gulir.
    settings.SetIsZoomControlEnabled(true)?;
    if let Ok(settings) = settings.cast::<ICoreWebView2Settings5>() { settings.SetIsPinchZoomEnabled(true)? }
    let mut token = 0i64;
    let emit = {
        let (ctx, id, win) = (ctx.clone(), id.to_string(), home.clone());
        move |name: &'static str, data: Value| ctx.send(Ev::Tab(win.get(), id.clone(), name, data))
    };

    let (send, shared, win) = (emit.clone(), ctx.clone(), home.clone());
    core.add_NavigationStarting(&NavigationStartingEventHandler::create(Box::new(move |_, args| {
        if let Some(args) = args {
            let url = text_of!(args.Uri);
            // Tautan .user.js ditawarkan untuk dipasang, bukan ditampilkan sebagai teks.
            if is_http(&url) && url::Url::parse(&url).is_ok_and(|u| u.path().ends_with(".user.js")) {
                args.SetCancel(true)?;
                shared.send(Ev::Emit(win.get(), "script-offer", json!({"url": url})));
                return Ok(());
            }
            // Situs terkunci dan mode fokus: dibatalkan, termasuk saat dialihkan dari situs lain.
            if let Some(reason) = shared.guard.borrow().gate(&url) {
                args.SetCancel(true)?;
                send("gate", json!({"url": url, "reason": reason}));
                return Ok(());
            }
        }
        send("did-start-loading", json!({}));
        Ok(())
    })), &mut token)?;

    // Bingkai iklan. Halaman yang dibuka pengguna sendiri tidak pernah disaring.
    let shared = ctx.clone();
    core.add_FrameNavigationStarting(&NavigationStartingEventHandler::create(Box::new(move |core, args| {
        if let (Some(core), Some(args)) = (core, args) {
            if shared.adblock.borrow().blocks(&text_of!(args.Uri), &text_of!(core.Source), saringan::FRAME) {
                args.SetCancel(true)?;
                shared.send(Ev::Blocked);
            }
        }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    core.add_SourceChanged(&SourceChangedEventHandler::create(Box::new(move |core, args| {
        if let (Some(core), Some(args)) = (core, args) {
            let new: BOOL = value_of!(args.IsNewDocument);
            if !new.as_bool() {
                send("did-navigate-in-page", json!({"url": text_of!(core.Source), "isMainFrame": true}));
            }
        }
        Ok(())
    })), &mut token)?;

    let (send, shared) = (emit.clone(), ctx.clone());
    core.add_ContentLoading(&ContentLoadingEventHandler::create(Box::new(move |core, args| {
        if let (Some(core), Some(args)) = (core, args) {
            let failed: BOOL = value_of!(args.IsErrorPage);
            if !failed.as_bool() {
                let url = text_of!(core.Source);
                if let Some(script) = hide_ads(&shared.adblock.borrow(), &url) {
                    core.ExecuteScript(&HSTRING::from(script), None)?;
                }
                if let Some(show) = shared.first.take() { show() }
                send("did-navigate", json!({"url": url}));
            }
        }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    core.cast::<ICoreWebView2_2>()?.add_DOMContentLoaded(&DOMContentLoadedEventHandler::create(Box::new(move |_, _| {
        send("dom-ready", json!({}));
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    core.add_NavigationCompleted(&NavigationCompletedEventHandler::create(Box::new(move |core, args| {
        if let (Some(core), Some(args)) = (core, args) {
            let url = text_of!(core.Source);
            let ok: BOOL = value_of!(args.IsSuccess);
            let status = args.cast::<ICoreWebView2NavigationCompletedEventArgs2>().map(|args| { let code: i32 = value_of!(args.HttpStatusCode); code }).unwrap_or(0);
            if ok.as_bool() {
                send("did-finish-load", json!({}));
            } else if status >= 400 {
                send("http-error", json!({"url": url, "code": status}));
            } else {
                let error: COREWEBVIEW2_WEB_ERROR_STATUS = value_of!(args.WebErrorStatus);
                send("did-fail-load", json!({"errorCode": error_code(error), "errorDescription": crate::bahasa::t("Gagal memuat"), "validatedURL": url, "isMainFrame": true}));
            }
            send("did-stop-loading", json!({}));
        }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    core.add_DocumentTitleChanged(&DocumentTitleChangedEventHandler::create(Box::new(move |core, _| {
        if let Some(core) = core {
            send("page-title-updated", json!({"title": text_of!(core.DocumentTitle)}));
        }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    core.add_HistoryChanged(&HistoryChangedEventHandler::create(Box::new(move |core, _| {
        if let Some(core) = core {
            let (back, forward): (BOOL, BOOL) = (value_of!(core.CanGoBack), value_of!(core.CanGoForward));
            send("nav-state", json!({"back": back.as_bool(), "forward": forward.as_bool()}));
        }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    core.add_ProcessFailed(&ProcessFailedEventHandler::create(Box::new(move |_, args| {
        if let Some(args) = args {
            let kind: COREWEBVIEW2_PROCESS_FAILED_KIND = value_of!(args.ProcessFailedKind);
            if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                send("render-process-gone", json!({}));
            }
        }
        Ok(())
    })), &mut token)?;

    let (shared, win) = (ctx.clone(), home.clone());
    core.add_ContainsFullScreenElementChanged(&ContainsFullScreenElementChangedEventHandler::create(Box::new(move |core, _| {
        if let Some(core) = core {
            let on: BOOL = value_of!(core.ContainsFullScreenElement);
            shared.send(Ev::Fullscreen(win.get(), on.as_bool()));
        }
        Ok(())
    })), &mut token)?;

    let (shared, tab, win) = (ctx.clone(), id.to_string(), home.clone());
    core.add_WindowCloseRequested(&WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
        shared.send(Ev::Tab(win.get(), tab.clone(), "window-close", json!({})));
        Ok(())
    })), &mut token)?;

    let (shared, opener, win) = (ctx.clone(), id.to_string(), home.clone());
    let quiet = quiet.clone();
    core.add_NewWindowRequested(&NewWindowRequestedEventHandler::create(Box::new(move |core, args| {
        let Some(args) = args else { return Ok(()) };
        let sized: BOOL = args.WindowFeatures().map(|f| value_of!(f.HasSize)).unwrap_or_default();
        let asked: BOOL = value_of!(args.IsUserInitiated);
        let url = text_of!(args.Uri);
        let gated = shared.guard.borrow().gate(&url).is_some();
        // Banyak tombol login membuka jendela kosong dulu, baru diisi alamatnya.
        let blank = url.is_empty() || ["about:blank", "blob:", "data:"].iter().any(|start| url.starts_with(start));
        args.SetHandled(true)?;
        if !is_http(&url) && !blank {
            return Ok(());
        }
        if core.is_some_and(|core| shared.adblock.borrow().blocks(&url, &text_of!(core.Source), saringan::POPUP)) {
            shared.send(Ev::Blocked);
            return Ok(());
        }
        if !asked.as_bool() && !gated {
            shared.send(Ev::Emit(win.get(), "popup-held", json!({"url": url, "tab": opener})));
            return Ok(());
        }
        // Jendela kecil berukuran (umumnya login Google dan sejenisnya) tetap jendela asli yang terhubung ke pembukanya.
        // wry sudah menandainya "ditangani", jadi tandanya harus dicabut; tanpa itu window.open selalu memberi null.
        if sized.as_bool() && !gated {
            return args.SetHandled(false);
        }
        {
            // Klik di dalam frame tidak terlihat oleh page.js, jadi tombol Ctrl juga dilihat langsung.
            let held = |key: windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY| unsafe { windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(key.0 as i32) } < 0;
            let ctrl = held(windows::Win32::UI::Input::KeyboardAndMouse::VK_CONTROL) && !held(windows::Win32::UI::Input::KeyboardAndMouse::VK_SHIFT);
            let background = crate::util::now_ms().saturating_sub(quiet.replace(0)) < 1000 || ctrl;
            if gated {
                shared.send(Ev::Emit(win.get(), "open-url-in-new-tab", json!({"url": url, "background": background, "tab": opener})));
            } else {
                let deferral = args.GetDeferral()?;
                shared.send(Ev::Opened { win: win.get(), tab: opener.clone(), url, background, args, deferral });
            }
        }
        Ok(())
    })), &mut token)?;

    let (shared, tab, win) = (ctx.clone(), id.to_string(), home.clone());
    core.add_ScriptDialogOpening(&ScriptDialogOpeningEventHandler::create(Box::new(move |_, args| {
        if let Some(args) = args {
            let deferral = args.GetDeferral()?;
            shared.send(Ev::Dialog { win: win.get(), tab: tab.clone(), args, deferral });
        }
        Ok(())
    })), &mut token)?;

    let (shared, tab, win) = (ctx.clone(), id.to_string(), home.clone());
    core.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(move |_, args| {
        if let Some(args) = args {
            let kind: COREWEBVIEW2_PERMISSION_KIND = value_of!(args.PermissionKind);
            if kind != COREWEBVIEW2_PERMISSION_KIND_AUTOPLAY {
                let deferral = args.GetDeferral()?;
                shared.send(Ev::Permission { win: win.get(), tab: tab.clone(), args, deferral });
            }
        }
        Ok(())
    })), &mut token)?;

    if let Ok(core4) = core.cast::<ICoreWebView2_4>() {
        let (shared, tab, win) = (ctx.clone(), id.to_string(), home.clone());
        core4.add_DownloadStarting(&DownloadStartingEventHandler::create(Box::new(move |_, args| {
            if let Some(args) = args {
                let deferral = args.GetDeferral()?;
                args.SetHandled(true)?;
                shared.send(Ev::Download { win: win.get(), tab: tab.clone(), args, deferral });
                shared.send(Ev::Tab(win.get(), tab.clone(), "download-started", json!({})));
            }
            Ok(())
        })), &mut token)?;
    }

    if let Ok(core12) = core.cast::<ICoreWebView2_12>() {
        let send = emit.clone();
        core12.add_StatusBarTextChanged(&StatusBarTextChangedEventHandler::create(Box::new(move |core, _| {
            if let Some(core) = core.and_then(|c| c.cast::<ICoreWebView2_12>().ok()) {
                send("update-target-url", json!({"url": text_of!(core.StatusBarText)}));
            }
            Ok(())
        })), &mut token)?;
    }

    if let Ok(core14) = core.cast::<ICoreWebView2_14>() {
        let shared = ctx.clone();
        core14.add_ServerCertificateErrorDetected(&ServerCertificateErrorDetectedEventHandler::create(Box::new(move |_, args| {
            if let Some(args) = args {
                let allowed = shared.certs.borrow().contains(&host(&text_of!(args.RequestUri)));
                args.SetAction(if allowed { COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_ALWAYS_ALLOW } else { COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL })?;
            }
            Ok(())
        })), &mut token)?;
    }

    if let Ok(core15) = core.cast::<ICoreWebView2_15>() {
        let (send, dir) = (Rc::new(emit.clone()), ctx.dir.clone());
        core15.add_FaviconChanged(&FaviconChangedEventHandler::create(Box::new(move |core, _| {
            if let Some(core) = core.and_then(|c| c.cast::<ICoreWebView2_15>().ok()) {
                if text_of!(core.FaviconUri).is_empty() {
                    return Ok(());
                }
                // Gambarnya diambil dari mesin yang sudah memuatnya, jadi tidak ada permintaan kedua.
                let (send, dir, site) = (send.clone(), dir.clone(), host(&text_of!(core.Source)));
                core.GetFavicon(COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG, &GetFaviconCompletedHandler::create(Box::new(move |_, stream| {
                    let data = stream.map(|stream| read_stream(&stream)).unwrap_or_default();
                    if data.starts_with(b"\x89PNG") {
                        if !private {
                            crate::ikon::save(&dir, &site, &data);
                        }
                        send("page-favicon-updated", json!({"favicons": [format!("data:image/png;base64,{}", crate::ikon::base64(&data))]}));
                    }
                    Ok(())
                })))?;
            }
            Ok(())
        })), &mut token)?;
    }

    core.AddWebResourceRequestedFilter(&HSTRING::from("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
    if let Ok(core22) = core.cast::<ICoreWebView2_22>() {
        core22.AddWebResourceRequestedFilterWithRequestSourceKinds(&HSTRING::from(SIDE), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_SERVICE_WORKER)?;
    }
    let (shared, maker, sent) = (ctx.clone(), env.clone(), sent.clone());
    core.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move |core, args| {
        let (Some(core), Some(args)) = (core, args) else { return Ok(()) };
        let kind: COREWEBVIEW2_WEB_RESOURCE_CONTEXT = value_of!(args.ResourceContext);
        let request = args.Request()?;
        let uri = text_of!(request.Uri);
        if uri.starts_with(SIDE.trim_end_matches('*')) {
            let part = |name: &str| url::Url::parse(&uri).ok().and_then(|url| url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value.into_owned())).unwrap_or_default();
            shared.send(Ev::Side(part("k"), part("p")));
            args.SetResponse(&maker.CreateWebResourceResponse(None, 204, &HSTRING::from("OK"), &HSTRING::new())?)?;
            return Ok(());
        }
        if kind == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
            // Mesin web mengirim permintaan sejajar dengan NavigationStarting, jadi situs yang ditahan dicegat di sini juga, termasuk di dalam bingkai.
            if shared.guard.borrow().gate(&uri).is_some() {
                args.SetResponse(&maker.CreateWebResourceResponse(None, 403, &HSTRING::from("Ditahan"), &HSTRING::new())?)?;
            }
            return Ok(());
        }
        if matches!(kind, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST | COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH) && matches!(text_of!(request.Method).as_str(), "POST" | "PUT" | "PATCH") {
            sent.set(crate::util::now_ms());
        }
        let page = text_of!(core.Source);
        if shared.adblock.borrow().blocks(&uri, &page, request_kind(kind)) {
            args.SetResponse(&maker.CreateWebResourceResponse(None, 403, &HSTRING::from("Diblokir"), &HSTRING::new())?)?;
            shared.send(Ev::Blocked);
        }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    core.cast::<ICoreWebView2_8>()?.add_IsDocumentPlayingAudioChanged(&IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |core, _| {
        if let Some(core) = core { send("audio", json!({"playing": playing(&core)})) }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    view.controller().add_ZoomFactorChanged(&ZoomFactorChangedEventHandler::create(Box::new(move |controller, _| {
        if let Some(controller) = controller { send("zoom", json!({"factor": value_of!(controller.ZoomFactor)})); }
        Ok(())
    })), &mut token)?;

    let send = emit.clone();
    view.controller().add_GotFocus(&FocusChangedEventHandler::create(Box::new(move |_, _| { send("focus", json!({})); Ok(()) })), &mut token)?;

    let (shared, win) = (ctx.clone(), home.clone());
    view.controller().add_AcceleratorKeyPressed(&AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, VK_CONTROL, VK_MENU, VK_SHIFT};
        let Some(args) = args else { return Ok(()) };
        let kind: COREWEBVIEW2_KEY_EVENT_KIND = value_of!(args.KeyEventKind);
        if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN {
            return Ok(());
        }
        let key: u32 = value_of!(args.VirtualKey);
        let down = |vk: u16| GetKeyState(vk as i32) < 0;
        if let Some(command) = command_for(&shared.shortcuts.borrow(), key, down(VK_CONTROL.0), down(VK_SHIFT.0), down(VK_MENU.0)) {
            args.SetHandled(true)?;
            shared.send(Ev::Emit(win.get(), "browser-shortcut", json!({"command": command})));
        }
        Ok(())
    })), &mut token)?;

    if let Ok(core11) = core.cast::<ICoreWebView2_11>() {
        let (shared, maker, win) = (ctx.clone(), env.clone(), home.clone());
        core11.add_ContextMenuRequested(&ContextMenuRequestedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let (target, items, maker) = (args.ContextMenuTarget()?, args.MenuItems()?, maker.cast::<ICoreWebView2Environment9>()?);
            let mut extra: Vec<(String, Value)> = vec![];
            let link = text_of!(target.LinkUri);
            if is_http(&link) {
                extra.push((crate::bahasa::t("Buka link di tab baru").into(), json!({"command": "open-url", "url": link, "active": false})));
            }
            let selected = text_of!(target.SelectionText).split_whitespace().collect::<Vec<_>>().join(" ");
            if !selected.is_empty() {
                let short: String = selected.chars().take(28).collect();
                extra.push((format!("{} \"{short}\"", crate::bahasa::t("Cari")), json!({"command": "search-text", "text": selected})));
            }
            let picture = value_of!(target.Kind) == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_IMAGE;
            if picture {
                let source = text_of!(target.SourceUri);
                if is_http(&source) {
                    extra.push((crate::bahasa::t("Buka gambar di tab baru").into(), json!({"command": "open-url", "url": source})));
                }
            } else {
                extra.push((crate::bahasa::t("Terjemahkan halaman").into(), json!({"command": "translate"})));
                extra.push((crate::bahasa::t("Lihat sumber halaman").into(), json!({"command": "view-source"})));
            }
            for (index, (label, payload)) in extra.into_iter().enumerate() {
                let item = maker.CreateContextMenuItem(&HSTRING::from(label.replace('&', "&&")), None, COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_COMMAND)?;
                let (shared, win) = (shared.clone(), win.clone());
                let mut token = 0i64;
                item.add_CustomItemSelected(&CustomItemSelectedEventHandler::create(Box::new(move |_, _| {
                    shared.send(Ev::Emit(win.get(), "context-menu-command", payload.clone()));
                    Ok(())
                })), &mut token)?;
                items.InsertValueAtIndex(index as u32, &item)?;
            }
            // Salin dan simpan gambar bawaan mesin web dinaikkan ke atas; aslinya di bawah menu tautan.
            if picture {
                let mut top = 0;
                for name in ["copyImage", "copyImageLocation", "saveImageAs"] {
                    let mut count = 0;
                    items.Count(&mut count)?;
                    let found = (0..count).find_map(|at| items.GetValueAtIndex(at).ok().filter(|item| text_of!(item.Name) == name).map(|item| (at, item)));
                    if let Some((at, item)) = found {
                        items.RemoveValueAtIndex(at)?;
                        items.InsertValueAtIndex(top, &item)?;
                        top += 1;
                    }
                }
            }
            // Untuk alat/uji/klik-kanan.js: catat isi menu, dan jangan tampilkan menunya.
            #[cfg(debug_assertions)]
            if let Ok(file) = std::env::var("FLOW_MENU") {
                let mut count = 0;
                items.Count(&mut count)?;
                let list: Vec<Value> = (0..count).filter_map(|at| items.GetValueAtIndex(at).ok()).map(|item| json!([text_of!(item.Name), text_of!(item.Label)])).collect();
                let _ = std::fs::write(file, json!({"src": text_of!(target.SourceUri), "list": list}).to_string());
                args.SetHandled(true)?;
                if let Ok(name) = std::env::var("FLOW_PILIH") {
                    if let Some(item) = (0..count).filter_map(|at| items.GetValueAtIndex(at).ok()).find(|item| text_of!(item.Name) == name) {
                        args.SetSelectedCommandId(value_of!(item.CommandId))?;
                    }
                }
            }
            Ok(())
        })), &mut token)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pintasan_dari_halaman() {
        let key = |k: char, shift| command(k as u32, true, shift, false);
        assert_eq!(key('T', false).as_deref(), Some("new-tab"));
        assert_eq!(key('N', true).as_deref(), Some("new-private-window"));
        assert_eq!(key('3', false).as_deref(), Some("select-tab-3"));
        assert_eq!((key('C', false), key('V', false), key('A', false)), (None, None, None));
        assert_eq!(command('A' as u32, false, false, true).as_deref(), Some("tools"));
        assert_eq!(command('Q' as u32, true, false, true), None);
        let own = shortcuts(&json!({"shortcuts": {"reader": "6:89", "print": ""}}));
        let press = |k: char, shift| command_for(&own, k as u32, true, shift, false);
        assert_eq!((press('Y', true), press('E', true)), (Some("reader".into()), None));
        assert_eq!((press('P', false), press('T', false)), (None, Some("new-tab".into())));
    }
}
