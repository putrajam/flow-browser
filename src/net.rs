//! Permintaan HTTP kecil lewat WinHTTP: saran pencarian, skrip pengguna, dan unduhan cepat. Tidak menulis apa pun ke cache Windows.
use std::ffi::c_void;
use url::Url;
use windows::{core::{w, HSTRING, PCWSTR}, Win32::Networking::WinHttp::*};

pub struct Reply {
    pub url: String,
    pub status: u32,
    pub headers: String,
    pub body: Vec<u8>,
}

struct Handle(*mut c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe { let _ = WinHttpCloseHandle(self.0); }
    }
}
fn handle(raw: *mut c_void) -> Result<Handle, String> {
    if raw.is_null() { Err(windows::core::Error::from_thread().message()) } else { Ok(Handle(raw)) }
}

/// `allow` diperiksa untuk alamat pertama dan setiap pengalihan, jadi izin satu situs tidak bisa dipakai ke situs lain.
pub fn request(method: &str, url: &str, headers: &[(String, String)], body: &[u8], limit: usize, allow: impl Fn(&Url) -> bool) -> Result<Reply, String> {
    let mut url = Url::parse(url).map_err(|_| "alamat tidak sah")?;
    let mut method = method.to_string();
    for _ in 0..6 {
        if !matches!(url.scheme(), "http" | "https") || !allow(&url) {
            return Err(format!("tidak diizinkan: {}", url.host_str().unwrap_or("?")));
        }
        let first = method != "GET" || !body.is_empty();
        let reply = once(&method, &url, headers, if first { body } else { &[] }, limit)?;
        let location = reply.headers.lines().find_map(|line| line.split_once(':').filter(|(name, _)| name.eq_ignore_ascii_case("location")).map(|(_, value)| value.trim().to_string()));
        match location {
            Some(next) if matches!(reply.status, 301 | 302 | 303 | 307 | 308) => {
                let next = url.join(&next).map_err(|_| "pengalihan tidak sah")?;
                if url.scheme() == "https" && next.scheme() == "http" {
                    return Err("pengalihan ke http ditolak".into());
                }
                if reply.status < 307 && method != "HEAD" {
                    method = "GET".into();
                }
                // Judul seperti Authorization tidak boleh ikut ke situs lain.
                if next.origin() != url.origin() {
                    return if headers.is_empty() { request(&method, next.as_str(), &[], &[], limit, allow) } else { Err("pengalihan ke situs lain ditolak".into()) };
                }
                url = next;
            }
            _ => return Ok(reply),
        }
    }
    Err("terlalu banyak pengalihan".into())
}

/// Satu sesi WinHTTP. Permintaan berurutan ke server yang sama memakai sambungan yang sama.
pub struct Link(Handle);

/// Jawaban yang isinya belum dibaca. Kalau dibuang sebelum habis, sambungannya diputus.
pub struct Answer<'a> {
    /// Sesi yang ditutup lebih dulu memutus jawaban ini, jadi umurnya diikat.
    _link: std::marker::PhantomData<&'a Link>,
    request: Handle,
    _connection: Handle,
    pub status: u32,
    pub headers: String,
}

impl Link {
    pub fn new() -> Result<Self, String> {
        unsafe {
            let session = handle(WinHttpOpen(w!("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Pufutara"), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, PCWSTR::null(), PCWSTR::null(), 0))?;
            WinHttpSetTimeouts(session.0, 5000, 5000, 15000, 20000).map_err(|e| e.message())?;
            Ok(Self(session))
        }
    }

    pub fn send(&self, method: &str, url: &Url, headers: &[(String, String)], body: &[u8]) -> Result<Answer<'_>, String> {
        self.send_to(method, url, headers, body, dns::address(url)?)
    }

    fn send_to(&self, method: &str, url: &Url, headers: &[(String, String)], body: &[u8], address: Option<String>) -> Result<Answer<'_>, String> {
        // Pesan milik WinHTTP sering kosong; kodenya selalu ada.
        let fail = |e: windows::core::Error| format!("{} (WinHTTP {})", e.message(), e.code().0 & 0xFFFF).trim_start().to_string();
        let path = format!("{}{}", url.path(), url.query().map(|q| format!("?{q}")).unwrap_or_default());
        unsafe {
            let connection = handle(WinHttpConnect(self.0.0, &HSTRING::from(url.host_str().unwrap_or("")), url.port_or_known_default().unwrap_or(443), 0))?;
            let secure = if url.scheme() == "https" { WINHTTP_FLAG_SECURE } else { WINHTTP_OPEN_REQUEST_FLAGS(0) };
            let request = handle(WinHttpOpenRequest(connection.0, &HSTRING::from(method), &HSTRING::from(path), PCWSTR::null(), PCWSTR::null(), std::ptr::null(), secure))?;
            // Pengalihan diikuti sendiri oleh pemanggil; cookie Windows tidak dipakai.
            WinHttpSetOption(Some(request.0), WINHTTP_OPTION_DISABLE_FEATURE, Some(&(WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_COOKIES).to_ne_bytes())).map_err(fail)?;
            if let Some(address) = address {
                let wide: Vec<u8> = address.encode_utf16().chain([0]).flat_map(u16::to_ne_bytes).collect();
                if let Err(error) = WinHttpSetOption(Some(request.0), WINHTTP_OPTION_RESOLUTION_HOSTNAME, Some(&wide)) {
                    if dns::strict() { return Err(error.message()); }
                }
            }
            for (name, value) in headers {
                let line: Vec<u16> = format!("{name}: {value}").replace(['\r', '\n'], " ").encode_utf16().collect();
                let _ = WinHttpAddRequestHeaders(request.0, &line, WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE);
            }
            WinHttpSendRequest(request.0, None, (!body.is_empty()).then_some(body.as_ptr() as _), body.len() as u32, body.len() as u32, 0).map_err(fail)?;
            WinHttpReceiveResponse(request.0, std::ptr::null_mut()).map_err(fail)?;
            let (mut status, mut size) = (0u32, 4u32);
            WinHttpQueryHeaders(request.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, PCWSTR::null(), Some(&mut status as *mut u32 as _), &mut size, std::ptr::null_mut()).map_err(fail)?;
            let mut size = 0u32;
            let _ = WinHttpQueryHeaders(request.0, WINHTTP_QUERY_RAW_HEADERS_CRLF, PCWSTR::null(), None, &mut size, std::ptr::null_mut());
            let mut raw = vec![0u16; size as usize / 2 + 1];
            let _ = WinHttpQueryHeaders(request.0, WINHTTP_QUERY_RAW_HEADERS_CRLF, PCWSTR::null(), Some(raw.as_mut_ptr() as _), &mut size, std::ptr::null_mut());
            Ok(Answer { _link: std::marker::PhantomData, request, _connection: connection, status, headers: String::from_utf16_lossy(&raw).trim_end_matches('\0').to_string() })
        }
    }
}

impl Answer<'_> {
    /// 0 berarti habis.
    pub fn read(&mut self, buffer: &mut [u8]) -> Result<usize, String> {
        let mut read = 0u32;
        unsafe { WinHttpReadData(self.request.0, buffer.as_mut_ptr() as _, buffer.len() as u32, &mut read) }.map_err(|e| e.message())?;
        Ok(read as usize)
    }

    pub fn header(&self, name: &str) -> &str {
        self.headers.lines().find_map(|line| line.split_once(':').filter(|(key, _)| key.eq_ignore_ascii_case(name))).map_or("", |(_, value)| value.trim())
    }

    fn body(&mut self, limit: usize) -> Result<Vec<u8>, String> {
        let (mut data, mut chunk) = (vec![], vec![0u8; 32 * 1024]);
        loop {
            let read = self.read(&mut chunk)?;
            if read == 0 {
                return Ok(data);
            }
            data.extend_from_slice(&chunk[..read]);
            if data.len() > limit {
                return Err("jawaban terlalu besar".into());
            }
        }
    }
}

fn once(method: &str, url: &Url, headers: &[(String, String)], body: &[u8], limit: usize) -> Result<Reply, String> {
    let link = Link::new()?;
    let mut answer = link.send(method, url, headers, body)?;
    let body = answer.body(limit)?;
    Ok(Reply { url: url.to_string(), status: answer.status, headers: std::mem::take(&mut answer.headers), body })
}

/// DNS lewat HTTPS (RFC 8484) untuk permintaan milik Pufutara sendiri. Halaman web memakai DNS mesin WebView2,
/// yang diatur lewat `Local State` sebelum mesinnya menyala.
pub mod dns {
    use super::{Link, Url};
    use std::{collections::HashMap, sync::{Mutex, RwLock}, time::{Duration, Instant}};

    static SERVER: RwLock<(String, bool)> = RwLock::new((String::new(), false));
    static KNOWN: Mutex<Option<HashMap<String, (String, Instant)>>> = Mutex::new(None);

    /// Alamat server yang sah, tanpa `{?dns}` di ujungnya.
    pub fn clean(server: &str) -> Option<String> {
        let server = server.trim().trim_end_matches("{?dns}");
        Url::parse(server).ok().filter(|url| url.scheme() == "https" && url.host_str().is_some() && url.username().is_empty() && !server.contains(['{', '}', ' ', '"'])).map(|url| url.to_string())
    }

    pub fn set(server: &str, strict: bool) {
        *SERVER.write().unwrap() = (server.into(), strict);
        *KNOWN.lock().unwrap() = None;
    }

    pub fn strict() -> bool {
        SERVER.read().unwrap().1
    }

    pub(super) fn address(url: &Url) -> Result<Option<String>, String> {
        let (server, strict) = SERVER.read().unwrap().clone();
        let Some(url::Host::Domain(host)) = url.host() else { return Ok(None) };
        // Nama tanpa titik dan .local milik jaringan sendiri, jadi tidak ditanyakan ke luar.
        if server.is_empty() || !host.contains('.') || host.ends_with(".local") || host.ends_with(".localhost") || Url::parse(&server).is_ok_and(|s| s.host_str() == Some(host)) {
            return Ok(None);
        }
        if let Some((address, _)) = KNOWN.lock().unwrap().get_or_insert_default().get(host).filter(|(_, at)| at.elapsed() < Duration::from_secs(300)) {
            return Ok(Some(address.clone()));
        }
        match ask(&server, host) {
            Ok(address) => {
                KNOWN.lock().unwrap().get_or_insert_default().insert(host.into(), (address.clone(), Instant::now()));
                Ok(Some(address))
            }
            Err(error) if strict => Err(error),
            Err(_) => Ok(None),
        }
    }

    pub fn ask(server: &str, host: &str) -> Result<String, String> {
        let url = Url::parse(server).map_err(|_| "Alamat DNS tidak sah.")?;
        let kind = "application/dns-message".to_string();
        let link = Link::new()?;
        let mut answer = link.send_to("POST", &url, &[("Content-Type".into(), kind.clone()), ("Accept".into(), kind)], &question(host), None)?;
        if answer.status != 200 {
            return Err(format!("Server DNS menjawab {}.", answer.status));
        }
        first_ipv4(&answer.body(64 * 1024)?).ok_or("Server DNS tidak memberi alamat.".into())
    }

    fn question(host: &str) -> Vec<u8> {
        let mut data = vec![0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
        for label in host.trim_end_matches('.').split('.') {
            data.push(label.len().min(63) as u8);
            data.extend(label.bytes().take(63));
        }
        data.extend([0, 0, 1, 0, 1]);
        data
    }

    /// Lewati satu nama: deretan label, atau penunjuk dua bita.
    fn skip_name(data: &[u8], mut at: usize) -> Option<usize> {
        loop {
            match *data.get(at)? {
                0 => return Some(at + 1),
                n if n >= 0xC0 => return Some(at + 2),
                n => at += n as usize + 1,
            }
        }
    }

    fn first_ipv4(data: &[u8]) -> Option<String> {
        let short = |at: usize| Some(u16::from_be_bytes([*data.get(at)?, *data.get(at + 1)?]));
        if short(2)? & 0x800F != 0x8000 {
            return None;
        }
        let mut at = 12;
        for _ in 0..short(4)? {
            at = skip_name(data, at)? + 4;
        }
        for _ in 0..short(6)? {
            at = skip_name(data, at)?;
            let (kind, length) = (short(at)?, short(at + 8)? as usize);
            if kind == 1 && length == 4 {
                let ip = data.get(at + 10..at + 14)?;
                return Some(format!("{}.{}.{}.{}", ip[0], ip[1], ip[2], ip[3]));
            }
            at += 10 + length;
        }
        None
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn jawaban_dibaca_dan_yang_rusak_ditolak() {
            let mut data = question("a.contoh.id");
            (data[2], data[7]) = (0x81, 2);
            data.extend([0xC0, 12, 0, 5, 0, 1, 0, 0, 0, 9, 0, 3, 1, b'b', 0]); // CNAME dilewati
            data.extend([0xC0, 12, 0, 1, 0, 1, 0, 0, 0, 9, 0, 4, 93, 184, 216, 34]);
            assert_eq!(first_ipv4(&data).as_deref(), Some("93.184.216.34"));
            (0..data.len()).for_each(|cut| assert_eq!(first_ipv4(&data[..cut]), None));
            data[3] = 3;
            assert_eq!(first_ipv4(&data), None);
        }

        #[test]
        fn alamat_server_dirapikan() {
            assert_eq!(clean(" https://dns.google/dns-query{?dns} ").as_deref(), Some("https://dns.google/dns-query"));
            ["http://dns.google/dns-query", "dns.google", "", "https://a:b@c.id/", "https://x.id/{a}"].iter().for_each(|bad| assert_eq!(clean(bad), None, "{bad}"));
        }
    }
}

pub fn get(url: &str, limit: usize) -> Result<Vec<u8>, String> {
    let reply = request("GET", url, &[], &[], limit, |_| true)?;
    if reply.status == 200 { Ok(reply.body) } else { Err(format!("server menjawab {}", reply.status)) }
}
