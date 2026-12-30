//! Pengunduh video dan audio memakai yt-dlp (sumber terbuka). Alatnya diambil sekali dari rilis resminya setelah
//! pengguna setuju, dicek SHA-256-nya, lalu dipakai bersama oleh semua profil.
use crate::{net, tab::{Ev, UserEvent}, util::{random_hex, to_hex}};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{collections::HashMap, fs, io::{BufRead, BufReader, Read}, os::windows::{io::AsRawHandle, process::CommandExt}, path::{Path, PathBuf}, process::{Command, Stdio}, sync::{atomic::{AtomicBool, Ordering}, Arc}, time::Duration};
use tao::event_loop::EventLoopProxy;
use windows::{core::HSTRING, Win32::{Foundation::{CloseHandle, HANDLE}, Media::MediaFoundation::*, System::{Com::{CoInitializeEx, COINIT_MULTITHREADED}, JobObjects::*}}};

const RELEASE: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/";
const NO_WINDOW: u32 = 0x0800_0000;
/// Situs video sering berubah, jadi alat yang lebih tua dari ini diperbarui dulu.
const STALE: Duration = Duration::from_secs(14 * 24 * 3600);

pub struct Clip {
    pub id: String,
    pub url: String,
    pub name: String,
    pub state: &'static str,
    pub percent: u64,
    pub path: PathBuf,
    pub started: u64,
    pub note: String,
    pub cancel: Arc<AtomicBool>,
}

impl Clip {
    pub fn json(&self) -> Value {
        json!({"id": self.id, "name": self.name, "url": self.url, "state": self.state, "paused": false, "received": 0, "total": 0, "percent": self.percent, "startedAt": self.started, "note": self.note, "clip": true})
    }
}

pub fn tool(root: &Path) -> PathBuf {
    if cfg!(debug_assertions) {
        if let Some(path) = std::env::var_os("PUFUTARA_YTDLP") { return path.into(); }
    }
    root.join("Alat").join("yt-dlp.exe")
}

/// Alamat rilis. Saat pengembangan bisa diarahkan ke server lokal untuk menguji pemasangannya.
fn release() -> String {
    if cfg!(debug_assertions) { std::env::var("PUFUTARA_ALAT").unwrap_or(RELEASE.into()) } else { RELEASE.into() }
}

fn listed(sums: &str) -> Option<&str> {
    sums.lines().find_map(|line| line.split_once(char::is_whitespace).filter(|(_, name)| name.trim() == "yt-dlp.exe").map(|(hash, _)| hash))
}

fn install(target: &Path) -> Result<(), String> {
    // Tanpa cache Windows: daftar lama dengan alat baru akan selalu dianggap tidak cocok.
    let sums = String::from_utf8_lossy(&net::get(&format!("{}SHA2-256SUMS", release()), 256 * 1024)?).into_owned();
    let wanted = listed(&sums).ok_or("Daftar isi alat tidak terbaca.")?;
    let data = net::get(&format!("{}yt-dlp.exe", release()), 60 * 1024 * 1024)?;
    if !data.starts_with(b"MZ") || !to_hex(&Sha256::digest(&data)).eq_ignore_ascii_case(wanted) {
        return Err("Isi alat pengunduh tidak cocok, jadi tidak dipasang.".into());
    }
    let fresh = target.with_extension("baru");
    fs::create_dir_all(target.parent().unwrap()).and_then(|_| fs::write(&fresh, data)).and_then(|_| fs::rename(fresh, target)).map_err(|_| "Alat pengunduh tidak bisa disimpan.".into())
}

/// Satu baris kemajuan dari yt-dlp: "pufu:12.3%".
fn percent(line: &str) -> Option<u64> {
    line.strip_prefix("pufu:")?.trim().trim_end_matches('%').parse::<f64>().ok().map(|p| p.clamp(0.0, 100.0) as u64)
}

fn reason(errors: &str) -> String {
    let last = errors.lines().rev().find(|line| line.starts_with("ERROR:")).unwrap_or("");
    let has = |words: &[&str]| words.iter().any(|w| last.to_lowercase().contains(w));
    if has(&["login", "log in", "sign in", "cookies", "private"]) { "Situsnya meminta login, jadi video ini tidak bisa diambil.".into() }
    else if has(&["unsupported url", "no video", "requested format"]) { "Tidak ada video yang bisa diunduh di halaman itu.".into() }
    else if has(&["unable to download webpage", "failed to resolve", "timed out"]) { "Halaman itu tidak bisa dibuka. Periksa tautan dan internetmu.".into() }
    else if has(&["drm"]) { "Video ini dilindungi DRM dan tidak bisa diunduh.".into() }
    else if last.is_empty() { "Unduhan gagal.".into() }
    else { last.trim_start_matches("ERROR:").trim().chars().take(140).collect() }
}

/// Wadah proses Windows: yt-dlp dan semua anaknya ikut berhenti saat dibatalkan, atau saat Pufutara ditutup.
struct Cage(HANDLE);
unsafe impl Send for Cage {}
unsafe impl Sync for Cage {}
impl Cage {
    fn new(child: &std::process::Child) -> windows::core::Result<Self> {
        unsafe {
            let cage = Self(CreateJobObjectW(None, None)?);
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(cage.0, JobObjectExtendedLimitInformation, &limits as *const _ as _, size_of_val(&limits) as u32)?;
            AssignProcessToJobObject(cage.0, HANDLE(child.as_raw_handle()))?;
            Ok(cage)
        }
    }
    fn stop(&self) {
        unsafe { let _ = TerminateJobObject(self.0, 1); }
    }
}
impl Drop for Cage {
    fn drop(&mut self) {
        unsafe { let _ = CloseHandle(self.0); }
    }
}

/// Sisa folder sementara dari unduhan yang terputus karena browser ditutup.
fn sweep(dir: &Path) {
    let old = |path: &Path| fs::metadata(path).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age.as_secs() > 24 * 3600);
    let ours = |name: &str| name.strip_prefix(".pufutara-").is_some_and(|id| id.len() == 8 && id.bytes().all(|b| b.is_ascii_hexdigit()));
    for entry in fs::read_dir(dir).into_iter().flatten().flatten().filter(|e| ours(&e.file_name().to_string_lossy()) && old(&e.path())) {
        let _ = fs::remove_dir_all(entry.path());
    }
}

struct Job<'a> { exe: &'a Path, url: &'a str, dir: &'a Path, cancel: &'a AtomicBool, tell: &'a dyn Fn(Value) }

impl Job<'_> {
    /// Jalankan yt-dlp dan kembalikan berkas yang jadi.
    fn run(&self, format: &str) -> Result<Vec<PathBuf>, String> {
        let mut child = Command::new(self.exe)
            .args(["--ignore-config", "--no-playlist", "--no-warnings", "--newline", "--progress", "--encoding", "utf-8", "--no-mtime", "--fixup", "never", "--windows-filenames"])
            .args(["--progress-template", "download:pufu:%(progress._percent_str)s", "--print", "before_dl:judul:%(title).100s", "--print", "after_move:jadi:%(filepath)s", "-f", format, "-o", "%(title).100s [%(format_id)s].%(ext)s", "-P"])
            .arg(self.dir).args(["--", self.url])
            .env("PYTHONIOENCODING", "utf-8").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).creation_flags(NO_WINDOW)
            .spawn().map_err(|_| "Alat pengunduh tidak bisa dijalankan.")?;
        let cage = match Cage::new(&child) {
            Ok(cage) => cage,
            Err(error) => { let _ = child.kill(); return Err(error.message()); }
        };
        let mut stderr = child.stderr.take().unwrap();
        let errors = std::thread::spawn(move || { let mut text = vec![]; let _ = stderr.read_to_end(&mut text); String::from_utf8_lossy(&text).into_owned() });
        let (mut files, mut last) = (vec![], 101);
        let done = AtomicBool::new(false);
        std::thread::scope(|scope| {
            // Pembatalan dipantau terpisah, karena unduhan yang macet tidak mengeluarkan baris apa pun.
            scope.spawn(|| while !done.load(Ordering::Relaxed) {
                if self.cancel.load(Ordering::Relaxed) { cage.stop(); return; }
                std::thread::sleep(Duration::from_millis(150));
            });
        for line in BufReader::new(child.stdout.take().unwrap()).split(b'\n').map_while(Result::ok) {
            let line = String::from_utf8_lossy(&line).trim().to_string();
            if let Some(title) = line.strip_prefix("judul:") { (self.tell)(json!({"name": title, "note": ""})); }
            else if let Some(path) = line.strip_prefix("jadi:") { files.push(PathBuf::from(path)); }
            else if let Some(now) = percent(&line).filter(|now| *now != last) { last = now; (self.tell)(json!({"percent": now})); }
        }
        done.store(true, Ordering::Relaxed);
        });
        let ok = child.wait().is_ok_and(|status| status.success());
        let errors = errors.join().unwrap_or_default();
        if ok && !files.is_empty() { Ok(files) } else { Err(reason(&errors)) }
    }
}

/// Gabungkan gambar dan suara tanpa mengubah kualitasnya, memakai Media Foundation bawaan Windows (bukan FFmpeg 200 MB).
pub fn join(video: &Path, audio: &Path, out: &Path) -> windows::core::Result<()> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        MFStartup(MF_VERSION, MFSTARTUP_FULL)?;
        let result = (|| {
            let writer = MFCreateSinkWriterFromURL(&HSTRING::from(out.as_os_str()), None, None)?;
            let mut inputs = vec![];
            for (path, stream) in [(video, MF_SOURCE_READER_FIRST_VIDEO_STREAM), (audio, MF_SOURCE_READER_FIRST_AUDIO_STREAM)] {
                let stream = stream.0 as u32;
                let reader = MFCreateSourceReaderFromURL(&HSTRING::from(path.as_os_str()), None)?;
                let kind = reader.GetNativeMediaType(stream, 0)?;
                reader.SetCurrentMediaType(stream, None, &kind)?;
                let index = writer.AddStream(&kind)?;
                writer.SetInputMediaType(index, &kind, None)?;
                inputs.push((reader, stream, index, None::<(i64, IMFSample)>, false));
            }
            writer.BeginWriting()?;
            loop {
                for (reader, stream, _, next, ended) in &mut inputs {
                    while next.is_none() && !*ended {
                        let (mut flags, mut time, mut sample) = (0u32, 0i64, None);
                        reader.ReadSample(*stream, 0, None, Some(&mut flags), Some(&mut time), Some(&mut sample))?;
                        *ended = flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0;
                        *next = sample.map(|sample| (time, sample));
                    }
                }
                let Some(first) = inputs.iter_mut().filter(|i| i.3.is_some()).min_by_key(|i| i.3.as_ref().unwrap().0) else { break };
                let (_, sample) = first.3.take().unwrap();
                writer.WriteSample(first.2, &sample)?;
            }
            writer.Finalize()
        })();
        let _ = MFShutdown();
        result
    }
}

/// Nama bebas di folder unduhan, tanpa penanda format dari yt-dlp.
fn place(file: &Path, dir: &Path) -> PathBuf {
    let ext = file.extension().unwrap_or_default().to_string_lossy().to_string();
    let stem = file.file_stem().unwrap_or_default().to_string_lossy();
    let stem = stem.rsplit_once(" [").map_or(stem.as_ref(), |(name, _)| name).trim().to_string();
    (0..).map(|n| dir.join(if n == 0 { format!("{stem}.{ext}") } else { format!("{stem} ({n}).{ext}") })).find(|p| !p.exists()).unwrap()
}

fn work(root: &Path, url: &str, kind: &str, dir: &Path, cancel: &AtomicBool, tell: &dyn Fn(Value)) -> Result<PathBuf, String> {
    let exe = tool(root);
    let age = fs::metadata(&exe).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok());
    let own = exe.starts_with(root);
    if own && (!exe.exists() || age.is_some_and(|age| age > STALE)) {
        tell(json!({"note": "Menyiapkan alat pengunduh"}));
        if let Err(error) = install(&exe) {
            if !exe.exists() { return Err(error); }
        }
        tell(json!({"note": ""}));
    }
    sweep(dir);
    let temporary = dir.join(format!(".pufutara-{}", random_hex(4)));
    fs::create_dir_all(&temporary).map_err(|_| "Folder unduhan tidak bisa ditulis.")?;
    let result = (|| {
        let job = Job { exe: &exe, url, dir: &temporary, cancel, tell };
        if kind == "audio" {
            return job.run("ba[ext=m4a]/ba[ext=mp3]/ba/b").map(|files| files[0].clone());
        }
        let height = match kind { "1080" | "720" | "480" => kind, _ => "1080" };
        // Banyak situs memisahkan gambar dan suara untuk kualitas tinggi; keduanya diambil lalu digabung.
        let files = job.run(&format!("b[height>={height}][height<={height}]/(bv[vcodec^=avc1][ext=mp4][protocol^=http][height<={height}],ba[ext=m4a][protocol^=http])/b[height<={height}]/b"))?;
        if files.len() < 2 {
            return if files[0].extension().is_some_and(|e| e == "m4a") { job.run("b").map(|files| files[0].clone()) } else { Ok(files[0].clone()) };
        }
        tell(json!({"note": "Menggabungkan gambar dan suara"}));
        let (audio, video): (Vec<&PathBuf>, Vec<&PathBuf>) = files.iter().partition(|f| f.extension().is_some_and(|e| e == "m4a"));
        let (Some(video), Some(audio)) = (video.first(), audio.first()) else { return Ok(files[0].clone()) };
        let whole = temporary.join("gabung.mp4");
        join(video, audio, &whole).map_err(|e| format!("Gambar dan suara gagal digabung ({}).", e.message()))?;
        fs::rename(&whole, video).map_err(|e| e.to_string())?;
        Ok(video.to_path_buf())
    })();
    let result = result.and_then(|file| { let target = place(&file, dir); fs::rename(&file, &target).map(|_| target).map_err(|_| "Berkas tidak bisa dipindah ke folder unduhan.".into()) });
    let _ = fs::remove_dir_all(&temporary);
    result
}

pub fn start(proxy: EventLoopProxy<UserEvent>, root: PathBuf, clip: &Clip, kind: String, dir: PathBuf) {
    let (id, url, cancel) = (clip.id.clone(), clip.url.clone(), clip.cancel.clone());
    std::thread::spawn(move || {
        let tell = |patch: Value| { let _ = proxy.send_event(UserEvent(Ev::Clip(id.clone(), patch))); };
        let patch = match work(&root, &url, &kind, &dir, &cancel, &tell) {
            Ok(path) => json!({"state": "completed", "percent": 100, "note": "", "name": path.file_name().unwrap_or_default().to_string_lossy(), "path": path}),
            Err(_) if cancel.load(Ordering::Relaxed) => json!({"state": "cancelled", "note": ""}),
            Err(error) => json!({"state": "interrupted", "note": error}),
        };
        tell(patch);
    });
}

pub fn apply(clips: &mut [Clip], id: &str, patch: &Value) {
    let Some(clip) = clips.iter_mut().find(|c| c.id == id) else { return };
    let states: HashMap<&str, &'static str> = ["completed", "cancelled", "interrupted"].map(|s| (s, s)).into();
    if let Some(state) = patch["state"].as_str().and_then(|s| states.get(s)) { clip.state = state; }
    if let Some(percent) = patch["percent"].as_u64() { clip.percent = percent; }
    if let Some(name) = patch["name"].as_str() { clip.name = name.into(); }
    if let Some(note) = patch["note"].as_str() { clip.note = note.into(); }
    if let Some(path) = patch["path"].as_str() { clip.path = path.into(); }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keluaran_alat_terbaca() {
        assert_eq!((percent("pufu: 12.7%"), percent("pufu:Unknown"), percent("[download] 5%")), (Some(12), None, None));
        assert_eq!(listed("aa  yt-dlp\nbb  yt-dlp.exe\ncc  yt-dlp_x86.exe"), Some("bb"));
        assert!(reason("x\nERROR: [Instagram] login required").contains("login"));
        assert_eq!(place(Path::new("C:/x/Lagu [Live] [137].mp4"), Path::new("Z:/tidak-ada")), Path::new("Z:/tidak-ada/Lagu [Live].mp4"));
    }
}
