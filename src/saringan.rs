//! Membaca EasyList dan EasyPrivacy: aturan jaringan dan elemen yang disembunyikan per situs.
//! shortcut: aturan regex, csp, redirect, dan penyembunyian untuk semua situs dilewati; tambahkan kalau banyak iklan lolos.
use std::collections::HashMap;

pub const IMAGE: u16 = 1;
pub const SCRIPT: u16 = 2;
pub const STYLE: u16 = 4;
pub const FETCH: u16 = 8;
pub const MEDIA: u16 = 16;
pub const FONT: u16 = 32;
pub const FRAME: u16 = 64;
pub const PING: u16 = 128;
pub const SOCKET: u16 = 256;
pub const OTHER: u16 = 512;
/// Tab baru yang dibuka halaman. Hanya aturan yang menyebut "popup" yang berlaku.
pub const POPUP: u16 = 1024;
/// Pengecualian "document": semua saringan mati di halaman itu.
const PAGE: u16 = 2048;
const USUAL: u16 = 1023;

/// Potongan teks di `Rules::text` atau `Lists::text`. Puluhan ribu aturan sebagai String sendiri-sendiri memakan beberapa MB lebih banyak.
#[derive(Clone, Copy)]
struct Piece { at: u32, len: u16 }

impl Piece {
    fn add(all: &mut String, text: &str) -> Option<Self> {
        let piece = Self { at: all.len() as u32, len: text.len().try_into().ok()? };
        all.push_str(text);
        Some(piece)
    }

    fn of(self, all: &str) -> &str { &all[self.at as usize..][..self.len as usize] }
}

struct Rule {
    pattern: Piece,
    /// Mulainya di `Rules::sites`: `only` situs yang harus cocok, lalu `except` situs yang dikecualikan.
    sites: u32,
    only: u16,
    except: u16,
    kinds: u16,
    /// `||`: mulai di awal nama situs atau setelah titiknya.
    host: bool,
    start: bool,
    end: bool,
    third: Option<bool>,
}

#[derive(Default)]
struct Rules {
    /// Aturan "seluruh situs ini, dari mana saja": bagian terbesar daftar, disimpan sebagai hash saja.
    hosts: Vec<u64>,
    all: Vec<Rule>,
    text: String,
    sites: Vec<u64>,
    /// (potongan hash kata, nomor aturan), terurut. Hash yang kebetulan sama hanya menambah satu pengecekan.
    by_word: Vec<(u32, u32)>,
    loose: Vec<u32>,
}

#[derive(Default)]
pub struct Lists {
    block: Rules,
    allow: Rules,
    text: String,
    /// (hash situs, pemilih CSS), terurut menurut situs.
    hidden: Vec<(u64, Piece)>,
    shown: Vec<(u64, Piece)>,
}

fn at_site(list: &[(u64, Piece)], site: u64) -> impl Iterator<Item = Piece> + '_ {
    list[list.partition_point(|(key, _)| *key < site)..].iter().take_while(move |(key, _)| *key == site).map(|(_, piece)| *piece)
}

pub struct Request<'a> {
    url: &'a str,
    host: &'a str,
    page: &'a str,
    kind: u16,
    third: bool,
    words: Vec<u64>,
}

/// FNV-1a: cukup untuk tabel dalam proses sendiri.
fn hash(text: &str) -> u64 {
    text.bytes().fold(0xcbf29ce484222325, |sum, byte| (sum ^ byte as u64).wrapping_mul(0x100000001b3))
}

/// contoh.co.id untuk www.contoh.co.id.
/// shortcut: akhiran dua bagian ditebak dari daftar pendek; pakai Public Suffix List kalau penilaian pihak ketiga meleset.
fn site(host: &str) -> &str {
    let dots: Vec<usize> = host.rmatch_indices('.').map(|(at, _)| at).collect();
    let middle = |a: usize, b: usize| &host[a + 1..b];
    let keep = if dots.len() >= 2 && host.len() - dots[0] == 3 && ["co", "com", "net", "org", "gov", "go", "or", "ac", "edu", "web", "sch", "my", "biz", "desa", "mil", "ne"].contains(&middle(dots[1], dots[0])) { 2 } else { 1 };
    dots.get(keep).map_or(host, |at| &host[at + 1..])
}

fn parents(host: &str) -> impl Iterator<Item = &str> {
    std::iter::successors(Some(host), |rest| rest.split_once('.').map(|(_, parent)| parent))
}

fn words(text: &str) -> impl Iterator<Item = (usize, &str)> {
    text.split(|c: char| !c.is_ascii_alphanumeric()).filter(|word| !word.is_empty()).map(move |word| (word.as_ptr() as usize - text.as_ptr() as usize, word))
}

fn separator(byte: u8) -> bool {
    !(byte.is_ascii_alphanumeric() || b"_-.%".contains(&byte))
}

/// Cocokkan pola tepat mulai dari awal `text`. `^` = pemisah atau akhir alamat, `*` = apa saja.
fn fits(pattern: &[u8], text: &[u8], end: bool) -> bool {
    let Some((&first, rest)) = pattern.split_first() else { return !end || text.is_empty() };
    match (first, text.split_first()) {
        (b'*', _) => (0..=text.len()).any(|skip| fits(rest, &text[skip..], end)),
        (b'^', None) => fits(rest, text, end),
        (b'^', Some((&byte, after))) => separator(byte) && fits(rest, after, end),
        (_, Some((&byte, after))) => byte == first && fits(rest, after, end),
        (_, None) => false,
    }
}

impl Rule {
    fn matches(&self, rules: &Rules, request: &Request) -> bool {
        if self.kinds & request.kind == 0 || self.third.is_some_and(|third| third != request.third) { return false }
        let from = |list: &[u64]| parents(request.page).any(|part| list.contains(&hash(part)));
        let (only, except) = rules.sites[self.sites as usize..][..self.only as usize + self.except as usize].split_at(self.only as usize);
        if !only.is_empty() && !from(only) || !except.is_empty() && from(except) { return false }
        let (pattern, url) = (self.pattern.of(&rules.text).as_bytes(), request.url.as_bytes());
        if self.host {
            let begin = request.host.as_ptr() as usize - request.url.as_ptr() as usize;
            return parents(request.host).any(|part| fits(pattern, &url[begin + request.host.len() - part.len()..], self.end));
        }
        if self.start { return fits(pattern, url, self.end) }
        (0..=url.len()).any(|at| fits(pattern, &url[at..], self.end))
    }
}

impl Rules {
    fn add(&mut self, line: &str, exception: bool) {
        // Regex memuat $ dan / sendiri.
        if line.starts_with('/') && (line.ends_with('/') || line.contains("/$")) && line.contains('\\') { return }
        let (pattern, options) = line.rsplit_once('$').filter(|(_, options)| options.bytes().all(|b| b.is_ascii_alphanumeric() || b"~=|,.-_".contains(&b))).unwrap_or((line, ""));
        let (mut kinds, mut without, mut third, mut only, mut except) = (0, 0, None, vec![], vec![]);
        for option in options.split(',').filter(|option| !option.is_empty()) {
            let (not, name) = option.strip_prefix('~').map_or((false, option), |name| (true, name));
            let kind = match name {
                "image" => IMAGE, "script" => SCRIPT, "stylesheet" => STYLE, "xmlhttprequest" => FETCH, "media" => MEDIA, "font" => FONT,
                "subdocument" => FRAME, "ping" => PING, "websocket" => SOCKET, "other" | "object" => OTHER, "popup" => POPUP, "document" => PAGE,
                "third-party" => { third = Some(!not); continue }
                "important" | "match-case" => continue,
                _ => match name.strip_prefix("domain=") {
                    Some(list) => {
                        for part in list.split('|') { if let Some(part) = part.strip_prefix('~') { except.push(hash(part)) } else { only.push(hash(part)) } }
                        continue;
                    }
                    None => return, // Pilihan yang tidak dikenal: lebih baik dilewati daripada salah memblokir.
                },
            };
            if not { without |= kind } else { kinds |= kind }
        }
        if kinds == 0 { kinds = USUAL & !without }
        if !exception { kinds &= !PAGE }
        if kinds == 0 { return }
        let pattern = pattern.to_ascii_lowercase();
        let (host, start) = (pattern.starts_with("||"), pattern.starts_with('|'));
        let end = pattern.len() > 2 && pattern.ends_with('|');
        let body = pattern.trim_start_matches('|').trim_end_matches('|').trim_matches('*');
        if body.is_empty() { return }
        if let (true, Some(name), true) = (host, body.strip_suffix('^'), kinds == USUAL && third.is_none() && only.is_empty() && except.is_empty()) {
            if name.bytes().all(|b| b.is_ascii_alphanumeric() || b".-".contains(&b)) { self.hosts.push(hash(name)); return }
        }
        // Kata yang pasti utuh di alamat yang cocok, supaya tiap permintaan hanya mengecek segelintir aturan.
        let bytes = body.as_bytes();
        let word = words(body).filter(|(at, word)| {
            let after = at + word.len();
            (if *at == 0 { start } else { bytes[at - 1] != b'*' }) && (if after == bytes.len() { end } else { bytes[after] != b'*' })
        }).map(|(_, word)| word).filter(|word| !["com", "www", "https", "http", "net", "js"].contains(word)).max_by_key(|word| word.len()).map(hash);
        let (Ok(many), Ok(not)) = (only.len().try_into(), except.len().try_into()) else { return };
        let Some(pattern) = Piece::add(&mut self.text, body) else { return };
        let index = self.all.len() as u32;
        self.all.push(Rule { pattern, sites: self.sites.len() as u32, only: many, except: not, kinds, host, start, end, third });
        self.sites.extend(only.into_iter().chain(except));
        match word { Some(word) => self.by_word.push((word as u32, index)), None => self.loose.push(index) }
    }

    fn finish(&mut self) {
        self.hosts.sort_unstable();
        self.hosts.dedup();
        self.hosts.shrink_to_fit();
        self.all.shrink_to_fit();
        self.text.shrink_to_fit();
        self.sites.shrink_to_fit();
        self.by_word.sort_unstable();
        self.by_word.shrink_to_fit();
    }

    fn matches(&self, request: &Request) -> bool {
        request.kind & USUAL != 0 && parents(request.host).any(|part| self.hosts.binary_search(&hash(part)).is_ok())
            || request.words.iter().flat_map(|word| {
                let word = *word as u32;
                self.by_word[self.by_word.partition_point(|(key, _)| *key < word)..].iter().take_while(move |(key, _)| *key == word).map(|(_, index)| index)
            }).chain(&self.loose).any(|index| self.all[*index as usize].matches(self, request))
    }
}

impl Lists {
    pub fn new<'a>(texts: impl IntoIterator<Item = &'a str>) -> Self {
        let mut lists = Self::default();
        // Pemilih yang sama dipakai banyak situs; teksnya disimpan sekali.
        let mut known: HashMap<u64, Piece> = HashMap::new();
        for line in texts.into_iter().flat_map(str::lines).map(str::trim) {
            if line.is_empty() || line.starts_with(['!', '[']) { continue }
            if let Some((sites, selector, exception)) = line.split_once("#@#").map(|(a, b)| (a, b, true)).or_else(|| line.split_once("##").map(|(a, b)| (a, b, false))) {
                let some = sites.split(',').any(|site| !site.is_empty() && !site.starts_with('~'));
                if !exception && !some { continue }
                let Some(piece) = known.get(&hash(selector)).copied().or_else(|| Piece::add(&mut lists.text, selector)) else { continue };
                known.insert(hash(selector), piece);
                for site in sites.split(',').filter(|site| exception || !site.is_empty()) {
                    match site.strip_prefix('~').filter(|_| !exception) {
                        Some(site) => lists.shown.push((hash(site), piece)),
                        None if exception => lists.shown.push((hash(site), piece)),
                        None => lists.hidden.push((hash(site), piece)),
                    }
                }
            } else if line.contains("#?#") || line.contains("#$#") {
                continue;
            } else if let Some(rule) = line.strip_prefix("@@") {
                lists.allow.add(rule, true);
            } else {
                lists.block.add(line, false);
            }
        }
        lists.block.finish();
        lists.allow.finish();
        lists.text.shrink_to_fit();
        for list in [&mut lists.hidden, &mut lists.shown] {
            list.sort_by_key(|(site, _)| *site);
            list.shrink_to_fit();
        }
        lists
    }

    /// `url` dan `page` adalah alamat lengkap yang sudah huruf kecil.
    pub fn blocks(&self, url: &str, page: &str, kind: u16) -> bool {
        let Some(host) = host_of(url) else { return false };
        let from = host_of(page).unwrap_or("");
        let ask = |url, host, kind, third| Request { url, host, page: from, kind, third, words: words(url).map(|(_, word)| hash(word)).collect() };
        let request = ask(url, host, kind, site(host) != site(from));
        self.block.matches(&request) && !self.allow.matches(&request) && !(!from.is_empty() && self.allow.matches(&ask(page, from, PAGE, false)))
    }

    /// Bagian iklan yang disembunyikan di situs ini.
    pub fn hidden(&self, host: &str) -> Vec<&str> {
        let kept = |selector: &str| parents(host).any(|part| at_site(&self.shown, hash(part)).any(|piece| piece.of(&self.text) == selector));
        parents(host).flat_map(|part| at_site(&self.hidden, hash(part))).map(|piece| piece.of(&self.text)).filter(|selector| !kept(selector)).collect()
    }
}

pub fn host_of(url: &str) -> Option<&str> {
    let rest = url.split_once("://")?.1;
    let name = &rest[..rest.find(['/', '?', '#']).unwrap_or(rest.len())];
    let name = name.rsplit_once('@').map_or(name, |(_, name)| name);
    let name = if name.starts_with('[') { name } else { name.split(':').next()? };
    (!name.is_empty()).then_some(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aturan_easylist_dibaca() {
        let lists = Lists::new(["[Adblock Plus 2.0]\n! catatan\n||iklan.test^\n||pihak.test^$third-party\n||cdn.test/ads/*/banner^$image,domain=a.id|~b.a.id\n/adframe/*\n-300x250.$image\n|https://awal.test/x\n||hanya-popup.test^$popup\n@@||iklan.test/boleh.js$script\n@@||bebas.test^$document\n/regex\\d+/$script\n||aneh.test^$csp=x\n",
            "a.id,~sub.a.id##.iklan\nb.id##.promo\nx.b.id#@#.promo\n##.umum\n"]);
        let blocks = |url, page, kind| lists.blocks(url, page, kind);
        let page = "https://www.a.id/berita";
        assert!(blocks("https://x.iklan.test/a.js", page, SCRIPT) && !blocks("https://bukaniklan.test/a.js", page, SCRIPT));
        assert!(!blocks("https://iklan.test/boleh.js", page, SCRIPT) && blocks("https://iklan.test/boleh.js", page, IMAGE));
        assert!(blocks("https://pihak.test/", page, IMAGE) && !blocks("https://a.pihak.test/", "https://www.pihak.test/", IMAGE));
        assert!(blocks("https://cdn.test/ads/1/banner?x", page, IMAGE) && !blocks("https://cdn.test/ads/1/banner?x", page, SCRIPT));
        assert!(!blocks("https://cdn.test/ads/1/banners", page, IMAGE) && !blocks("https://cdn.test/ads/1/banner", "https://b.a.id/", IMAGE));
        assert!(blocks("https://c.id/adframe/x", page, FRAME) && blocks("https://c.id/z-300x250.png", page, IMAGE));
        assert!(blocks("https://awal.test/x1", page, FETCH) && !blocks("https://c.id/?u=https://awal.test/x", page, FETCH));
        assert!(blocks("https://hanya-popup.test/", page, POPUP) && !blocks("https://hanya-popup.test/", page, SCRIPT) && !blocks("https://iklan.test/", page, POPUP));
        assert!(!blocks("https://iklan.test/a.js", "https://bebas.test/", SCRIPT) && !blocks("https://aneh.test/", page, SCRIPT));
        assert_eq!((lists.hidden("www.a.id"), lists.hidden("sub.a.id").len(), lists.hidden("b.id").len(), lists.hidden("x.b.id").len()), (vec![".iklan"], 0, 1, 0));
        assert_eq!((site("www.contoh.co.id"), site("a.b.contoh.com"), host_of("https://u:p@a.id:80/x")), ("contoh.co.id", "contoh.com", Some("a.id")));
    }

    /// Daftar asli: `set DAFTAR=<folder>` lalu jalankan dengan --ignored.
    #[test]
    #[ignore]
    fn daftar_asli_cepat() {
        let Ok(folder) = std::env::var("DAFTAR") else { return };
        let texts: Vec<String> = ["easylist.txt", "easyprivacy.txt"].iter().map(|name| std::fs::read_to_string(std::path::Path::new(&folder).join(name)).unwrap()).collect();
        let start = std::time::Instant::now();
        let lists = Lists::new(texts.iter().map(String::as_str));
        let (read, start) = (start.elapsed(), std::time::Instant::now());
        let page = "https://www.kompas.com/";
        for _ in 0..1000 { assert!(!lists.blocks("https://asset.kompas.com/crops/abc/750x500/data/photo/2026/12/29/x.jpg?v=1", page, IMAGE)) }
        println!("dibaca {read:?}, 1000 permintaan {:?}, aturan {} + {} situs, tanpa kata {}", start.elapsed(), lists.block.all.len(), lists.block.hosts.len(), lists.block.loose.len());
        for (url, kind) in [("https://securepubads.g.doubleclick.net/tag/js/gpt.js", SCRIPT), ("https://www.google-analytics.com/analytics.js", SCRIPT), ("https://cdn.taboola.com/libtrc/x/loader.js", SCRIPT)] { assert!(lists.blocks(url, page, kind), "{url}") }
        for (url, page) in [("https://connect.facebook.net/id_id/sdk.js", "https://www.tokopedia.com/"), ("https://accounts.google.com/gsi/client", "https://www.canva.com/"), ("https://www.youtube.com/s/player/x/base.js", "https://www.youtube.com/"), ("https://static.cloudflareinsights.com.contoh.id/a.js", "https://contoh.id/"), ("https://cdn.jsdelivr.net/npm/vue", "https://a.id/")] { assert!(!lists.blocks(url, page, SCRIPT), "{url}") }
    }
}
