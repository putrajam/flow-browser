//! Unduhan cepat: satu berkas diambil lewat beberapa sambungan sekaligus. Unduhan milik mesin web tetap dimulai lebih
//! dulu dan hanya dijeda, jadi kalau server tidak mendukung atau jalur cepat gagal, unduhan biasa tinggal diteruskan.
use crate::{net::{Answer, Link}, tab::{Ev, UserEvent}};
use std::{fs::{self, File}, os::windows::{fs::FileExt, io::AsRawHandle}, path::{Path, PathBuf}, sync::{atomic::{AtomicU8, AtomicUsize, Ordering::SeqCst}, Arc, Mutex}, thread, time::Duration};
use tao::event_loop::EventLoopProxy;
use url::Url;
use windows::{core::{GUID, HSTRING}, Win32::{Foundation::HANDLE, System::{Com::*, Ioctl::FSCTL_SET_SPARSE, IO::DeviceIoControl}, UI::Shell::{AttachmentServices, IAttachmentExecute}}};

pub const MIN_SIZE: u64 = 3 * 1024 * 1024;
/// Sisa yang lebih kecil dari ini tidak dibagi lagi, karena membuka sambungan baru malah lebih lama.
const MIN_SPLIT: u64 = 1024 * 1024;
const RUN: u8 = 0;
const PAUSE: u8 = 1;
const CANCEL: u8 = 2;

#[derive(Clone, Copy, PartialEq, Debug)]
struct Part {
    at: u64,
    end: u64,
    busy: bool,
}

/// Sumber yang sudah dipastikan bisa diambil sebagian-sebagian.
#[derive(Clone)]
pub struct Source {
    url: Url,
    headers: Vec<(String, String)>,
    total: u64,
    /// ETag dan tanggal berkas. Semua bagian harus berasal dari berkas yang sama.
    tag: (String, String),
}

pub struct Job {
    source: Source,
    lanes: usize,
    part: PathBuf,
    parts: Mutex<Vec<Part>>,
    state: AtomicU8,
    working: AtomicUsize,
    error: Mutex<Option<String>>,
}

pub enum News {
    /// Server mendukung; unduhan mesin web boleh dijeda.
    Ready(Source),
    /// Semua bagian lengkap di berkas sementara.
    Complete,
    /// Berkas sudah di tempatnya.
    Saved(PathBuf),
    Failed(String),
}

fn range_total(answer: &Answer, at: u64) -> Option<u64> {
    let (range, total) = answer.header("content-range").strip_prefix("bytes ")?.split_once('/')?;
    if answer.status != 206 || range.split_once('-')?.0.parse() != Ok(at) { return None }
    total.parse().ok()
}

fn tag(answer: &Answer) -> (String, String) {
    (answer.header("etag").into(), answer.header("last-modified").into())
}

/// Tanya satu bita dulu. Pengalihan diikuti, dan cookie tidak ikut ke situs lain.
fn probe(url: &str, mut headers: Vec<(String, String)>, total: u64) -> Option<Source> {
    let mut url = Url::parse(url).ok()?;
    let link = Link::new().ok()?;
    for _ in 0..6 {
        let mut ask = headers.clone();
        ask.push(("Range".into(), "bytes=0-0".into()));
        let answer = link.send("GET", &url, &ask, &[]).ok()?;
        if matches!(answer.status, 301 | 302 | 303 | 307 | 308) {
            let next = url.join(answer.header("location")).ok()?;
            if !matches!(next.scheme(), "http" | "https") || (url.scheme() == "https" && next.scheme() == "http") { return None }
            if next.origin() != url.origin() { headers.retain(|(name, _)| name != "Cookie") }
            url = next;
            continue;
        }
        let tag = tag(&answer);
        let same = range_total(&answer, 0) == Some(total) && answer.header("content-encoding").is_empty() && tag != Default::default();
        return same.then_some(Source { url, headers, total, tag });
    }
    None
}

pub fn check(proxy: EventLoopProxy<UserEvent>, id: String, url: String, headers: Vec<(String, String)>, total: u64) {
    thread::spawn(move || if let Some(source) = probe(&url, headers, total) { let _ = proxy.send_event(UserEvent(Ev::Fast(id, News::Ready(source)))); });
}

/// Bagian berikutnya untuk satu jalur: yang belum dikerjakan, atau separuh dari sisa terbesar milik jalur lain.
fn take(parts: &mut Vec<Part>) -> Option<usize> {
    if let Some(index) = parts.iter().position(|p| !p.busy && p.at < p.end) {
        parts[index].busy = true;
        return Some(index);
    }
    let index = (0..parts.len()).filter(|i| parts[*i].busy).max_by_key(|i| parts[*i].end - parts[*i].at)?;
    let Part { at, end, .. } = parts[index];
    if end - at < MIN_SPLIT * 2 { return None }
    let middle = at + (end - at) / 2;
    parts[index].end = middle;
    parts.push(Part { at: middle, end, busy: true });
    Some(parts.len() - 1)
}

impl Job {
    pub fn new(source: Source, lanes: usize, path: &Path) -> Self {
        let lanes = lanes.clamp(2, 32);
        let step = source.total.div_ceil(lanes as u64);
        let parts = (0..lanes as u64).map(|n| Part { at: (n * step).min(source.total), end: ((n + 1) * step).min(source.total), busy: false }).collect();
        let mut part = path.as_os_str().to_owned();
        part.push(".pufutara");
        Self { source, lanes, part: part.into(), parts: Mutex::new(parts), state: AtomicU8::new(RUN), working: AtomicUsize::new(0), error: Mutex::new(None) }
    }

    pub fn received(&self) -> u64 {
        self.source.total - self.parts.lock().unwrap().iter().map(|p| p.end - p.at).sum::<u64>()
    }
    pub fn total(&self) -> u64 { self.source.total }
    pub fn lanes(&self) -> usize { self.working.load(SeqCst) }
    pub fn paused(&self) -> bool { self.state.load(SeqCst) == PAUSE }
    pub fn pause(&self) { let _ = self.state.compare_exchange(RUN, PAUSE, SeqCst, SeqCst); }

    pub fn cancel(&self) {
        self.state.store(CANCEL, SeqCst);
        let _ = fs::remove_file(&self.part);
    }

    pub fn resume(self: &Arc<Self>, proxy: EventLoopProxy<UserEvent>, id: String) {
        if self.state.compare_exchange(PAUSE, RUN, SeqCst, SeqCst).is_ok() { self.run(proxy, id) }
    }

    pub fn run(self: &Arc<Self>, proxy: EventLoopProxy<UserEvent>, id: String) {
        let job = self.clone();
        thread::spawn(move || {
            // Jalur dari sebelum dijeda harus berhenti dulu, supaya satu bagian tidak ditulis dua kali.
            while job.working.load(SeqCst) > 0 { thread::sleep(Duration::from_millis(20)); }
            *job.error.lock().unwrap() = None;
            let news = match job.open() {
                Ok(file) => {
                    let file = Arc::new(file);
                    job.working.store(job.lanes, SeqCst);
                    for _ in 0..job.lanes {
                        let (job, file) = (job.clone(), file.clone());
                        thread::spawn(move || {
                            job.lane(&file);
                            job.working.fetch_sub(1, SeqCst);
                        });
                    }
                    let mut tick = 0;
                    while job.working.load(SeqCst) > 0 {
                        thread::sleep(Duration::from_millis(50));
                        tick += 1;
                        if tick % 6 == 0 { let _ = proxy.send_event(UserEvent(Ev::DownloadTick)); }
                    }
                    match job.state.load(SeqCst) {
                        RUN if job.received() == job.total() => Some(News::Complete),
                        RUN => Some(News::Failed(job.error.lock().unwrap().take().unwrap_or("Sambungan terputus.".into()))),
                        CANCEL => { drop(file); let _ = fs::remove_file(&job.part); None }
                        _ => None,
                    }
                }
                Err(error) => Some(News::Failed(error.to_string())),
            };
            let _ = proxy.send_event(UserEvent(news.map_or(Ev::DownloadTick, |news| Ev::Fast(id, news))));
        });
    }

    fn open(&self) -> std::io::Result<File> {
        let fresh = !self.part.exists();
        // Berkas sementara hilang di tengah jeda: ulang dari awal, jangan sampai berisi bolong.
        if fresh { self.parts.lock().unwrap().clone_from(&Self::new(self.source.clone(), self.lanes, &self.part).parts.into_inner().unwrap()) }
        let file = fs::OpenOptions::new().write(true).create(true).truncate(false).open(&self.part)?;
        if fresh {
            // Tanpa tanda ini Windows mengisi nol dari awal berkas sampai bagian terakhir sebelum bisa ditulisi.
            unsafe { let _ = DeviceIoControl(HANDLE(file.as_raw_handle()), FSCTL_SET_SPARSE, None, 0, None, 0, None, None); }
            file.set_len(self.source.total)?;
        }
        Ok(file)
    }

    fn lane(&self, file: &File) {
        let Ok(link) = Link::new() else { return };
        let mut buffer = vec![0u8; 256 * 1024];
        let mut failures = 0;
        while self.state.load(SeqCst) == RUN && self.error.lock().unwrap().is_none() {
            let Some(index) = take(&mut self.parts.lock().unwrap()) else { return };
            let before = self.parts.lock().unwrap()[index].at;
            let result = self.fetch(&link, file, index, &mut buffer);
            let moved = { let mut parts = self.parts.lock().unwrap(); parts[index].busy = false; parts[index].at > before };
            match result {
                Ok(()) => failures = 0,
                Err((fatal, error)) => {
                    failures = if moved { 1 } else { failures + 1 };
                    if fatal { *self.error.lock().unwrap() = Some(error); return }
                    // Server yang membatasi jumlah sambungan: jalur ini mundur, yang lain meneruskan.
                    if failures > if self.working.load(SeqCst) > 1 { 1 } else { 5 } { return }
                    thread::sleep(Duration::from_millis(400 << failures));
                }
            }
        }
    }

    fn fetch(&self, link: &Link, file: &File, index: usize, buffer: &mut [u8]) -> Result<(), (bool, String)> {
        let Part { at, end, .. } = self.parts.lock().unwrap()[index];
        let mut headers = self.source.headers.clone();
        headers.push(("Range".into(), format!("bytes={at}-{}", end - 1)));
        let mut answer = link.send("GET", &self.source.url, &headers, &[]).map_err(|e| (false, e))?;
        if answer.status != 206 { return Err((answer.status == 200, format!("Server menjawab {}.", answer.status))) }
        if range_total(&answer, at) != Some(self.source.total) || tag(&answer) != self.source.tag { return Err((true, "Berkas di server berubah.".into())) }
        loop {
            if self.state.load(SeqCst) != RUN { return Ok(()) }
            let read = answer.read(buffer).map_err(|e| (false, e))?;
            let (from, length, last) = {
                let mut parts = self.parts.lock().unwrap();
                let part = &mut parts[index];
                // Ujungnya bisa sudah dimajukan karena separuh sisanya diambil jalur lain.
                let length = (read as u64).min(part.end - part.at);
                part.at += length;
                (part.at - length, length as usize, part.at == part.end)
            };
            let mut done = 0;
            while done < length {
                done += file.seek_write(&buffer[done..length], from + done as u64).map_err(|e| (true, e.to_string()))?;
            }
            if last { return Ok(()) }
            if read == 0 { return Err((false, "Sambungan terputus.".into())) }
        }
    }

    /// Pindahkan ke nama aslinya setelah unduhan mesin web dibatalkan, lalu minta Windows menandai dan memindainya.
    pub fn save(self: &Arc<Self>, proxy: EventLoopProxy<UserEvent>, id: String, path: PathBuf) {
        let job = self.clone();
        thread::spawn(move || {
            // Mesin web menghapus berkasnya sendiri beberapa saat setelah dibatalkan.
            for _ in 0..60 { if !path.exists() { break } thread::sleep(Duration::from_millis(50)); }
            let (stem, ext) = (path.file_stem().unwrap_or_default().to_string_lossy().into_owned(), path.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
            let target = (0..).map(|n| if n == 0 { path.clone() } else { path.with_file_name(format!("{stem} ({n}){ext}")) }).find(|p| !p.exists()).unwrap();
            let news = match fs::rename(&job.part, &target).map_err(|e| e.to_string()).and_then(|_| vet(&target, &job.source.url)) {
                Ok(()) => News::Saved(target),
                Err(error) => News::Failed(error),
            };
            let _ = proxy.send_event(UserEvent(Ev::Fast(id, news)));
        });
    }
}

/// Tanda "dari internet" dan pemindaian antivirus, sama seperti yang dilakukan browser lain.
fn vet(path: &Path, url: &Url) -> Result<(), String> {
    let marked = unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        CoCreateInstance::<_, IAttachmentExecute>(&AttachmentServices, None, CLSCTX_INPROC_SERVER).and_then(|service| {
            service.SetClientGuid(&GUID::from_u128(0x6f0c5f0e_8a1b_4b53_9d1c_707566757461))?;
            service.SetLocalPath(&HSTRING::from(path.as_os_str()))?;
            service.SetSource(&HSTRING::from(url.as_str()))?;
            service.Save()
        })
    };
    if !path.exists() { return Err("Berkas ini ditolak oleh pemindai Windows.".into()) }
    // Layanan Windows bisa dimatikan; tandanya tetap harus ada supaya SmartScreen memeriksa program yang diunduh.
    if marked.is_err() { let _ = fs::write(format!("{}:Zone.Identifier", path.display()), "[ZoneTransfer]\r\nZoneId=3\r\n"); }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bagian_dibagi_tanpa_celah() {
        let mb = MIN_SPLIT;
        let mut parts = vec![Part { at: 0, end: 10 * mb, busy: false }];
        assert_eq!((take(&mut parts), take(&mut parts), take(&mut parts)), (Some(0), Some(1), Some(1).map(|_| 2)));
        let mut spans: Vec<_> = parts.iter().map(|p| (p.at, p.end)).collect();
        spans.sort();
        assert_eq!((spans[0].0, spans.last().unwrap().1), (0, 10 * mb));
        assert!(spans.windows(2).all(|w| w[0].1 == w[1].0));
        let mut small = vec![Part { at: 0, end: mb, busy: true }];
        assert_eq!(take(&mut small), None);
    }
}
