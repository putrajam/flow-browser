//! Bahasa tampilan. UI ditulis dalam bahasa Indonesia; bahasa lain mengganti teksnya sekali, saat berkas UI disajikan.
//! Kamus: `bahasa/<kode>.tsv`, satu baris `teks asli<TAB>terjemahan`, persis seperti di kode sumber (termasuk `\n`).
//! Isi `${...}` di template menjadi {0}, {1}, dan seterusnya; urutannya boleh diubah di terjemahan.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{borrow::Cow, collections::HashMap, fs, path::Path, sync::OnceLock};

const ENGLISH: &str = include_str!("../bahasa/en.tsv");
/// Bahasa selain Indonesia dan Inggris terlalu besar untuk ditanam, jadi diunduh saat dipilih. Isinya kode dan SHA-256 (alat/terjemahkan.mjs).
const PACKS: &str = include_str!("../bahasa/daftar.tsv");
static CODE: OnceLock<String> = OnceLock::new();
static WORDS: OnceLock<HashMap<&'static str, &'static str>> = OnceLock::new();

fn parse(list: &'static str) -> HashMap<&'static str, &'static str> {
    list.lines().filter_map(|line| line.split_once('\t')).collect()
}

/// Nama berkas kamus sebuah bahasa dan SHA-256 isinya. Namanya memuat hash, jadi versi Flow lama tetap menemukan berkasnya sendiri.
pub fn pack(code: &str) -> Option<(String, &'static str)> {
    let hash = PACKS.lines().filter_map(|line| line.split_once('\t')).find(|(name, _)| *name == code)?.1;
    Some((format!("{code}-{}.tsv", &hash[..8]), hash))
}

pub fn genuine(data: &[u8], hash: &str) -> bool {
    crate::util::to_hex(&Sha256::digest(data)) == hash
}

pub fn known(code: &str) -> bool {
    matches!(code, "id" | "en") || pack(code).is_some()
}

/// Berkas kamus sebuah bahasa dari versi mana pun.
pub fn stored(code: &str, folder: &Path) -> Vec<std::path::PathBuf> {
    let start = format!("{code}-");
    fs::read_dir(folder).into_iter().flatten().flatten().map(|file| file.path())
        .filter(|path| path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.strip_prefix(&start).is_some_and(|rest| rest.len() == 12))).collect()
}

/// Dipanggil sekali di awal `main`. Kode yang tidak dikenal berarti bahasa Indonesia. `true` berarti kamus yang cocok belum ada
/// dan perlu diunduh; sementara itu dipakai kamus versi lama, dan yang belum diterjemahkan tampil dalam bahasa Inggris.
pub fn start(code: &str, folder: &Path) -> bool {
    if code == "id" || !known(code) { return false }
    let (mut words, mut missing) = (parse(ENGLISH), false);
    if let Some((name, hash)) = pack(code) {
        let exact = fs::read(folder.join(name)).ok().filter(|data| genuine(data, hash));
        missing = exact.is_none();
        let data = exact.or_else(|| fs::read(stored(code, folder).first()?).ok());
        if let Some(text) = data.and_then(|data| String::from_utf8(data).ok()) { words.extend(parse(text.leak())) }
    }
    let _ = CODE.set(code.into());
    let _ = WORDS.set(words);
    missing
}

pub fn code() -> &'static str {
    CODE.get().map_or("id", String::as_str)
}

/// Teks tetap dari Rust.
pub fn t(text: &'static str) -> &'static str {
    WORDS.get().and_then(|words| words.get(text)).copied().unwrap_or(text)
}

/// Pesan yang mungkin berisi bagian yang berubah, misalnya "Server menjawab {0}.".
fn message(words: &HashMap<&str, &str>, text: &str) -> Option<String> {
    if let Some(found) = words.get(text) {
        return Some(found.to_string());
    }
    words.iter().find_map(|(from, to)| {
        let (before, after) = from.split_once("{0}")?;
        if before.trim().is_empty() || after.contains("{1}") { return None }
        let middle = text.strip_prefix(before)?.strip_suffix(after)?;
        Some(to.replace("{0}", &message(words, middle).unwrap_or(middle.into())))
    })
}

/// Terjemahkan kabar untuk UI. Hanya `error` dan `note`: isian lain bisa berasal dari situs atau pengguna.
pub fn reply(value: &Value) -> Cow<'_, Value> {
    fn walk(words: &HashMap<&str, &str>, value: &mut Value) {
        match value {
            Value::Array(list) => list.iter_mut().for_each(|item| walk(words, item)),
            Value::Object(map) => map.iter_mut().for_each(|(key, item)| match item {
                Value::String(text) if key == "error" || key == "note" => if let Some(new) = message(words, text) { *text = new },
                Value::String(_) => {}
                item => walk(words, item),
            }),
            _ => {}
        }
    }
    let Some(words) = WORDS.get() else { return Cow::Borrowed(value) };
    let mut copy = value.clone();
    walk(words, &mut copy);
    Cow::Owned(copy)
}

/// Berkas UI dalam bahasa yang dipilih.
pub fn file<'a>(name: &str, source: &'a str) -> Cow<'a, str> {
    let Some(words) = WORDS.get() else { return Cow::Borrowed(source) };
    Cow::Owned(convert(name, source, &mut |text| words.get(text).map(|new| new.to_string())).replacen("<html lang=\"id\"", &format!("<html lang=\"{}\"", match code() { "jw" => "jv", "tl" => "fil", "ar" => "ar\" dir=\"rtl", code => code }), 1))
}

type Find<'a> = &'a mut dyn FnMut(&str) -> Option<String>;

fn convert(name: &str, source: &str, find: Find) -> String {
    if name.ends_with(".html") { html(source, find) } else { js(source, &mut 0, find) }
}

fn phrase(raw: &str, find: Find) -> String {
    let inner = raw.trim();
    match (!inner.is_empty()).then(|| find(inner)).flatten() {
        Some(new) => raw.replacen(inner, &new, 1),
        None => raw.into(),
    }
}

/// Isi HTML: teks di antara tag, beberapa atribut, dan skrip di dalamnya.
fn html(source: &str, find: Find) -> String {
    const SHOWN: [&str; 4] = ["title", "aria-label", "placeholder", "alt"];
    let (mut out, mut rest) = (String::with_capacity(source.len()), source);
    while !rest.is_empty() {
        let tag = rest.match_indices('<').map(|(at, _)| at).find(|at| rest[at + 1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '/' || c == '!'));
        let Some(at) = tag else { out += &phrase(rest, find); break };
        out += &phrase(&rest[..at], find);
        rest = &rest[at..];
        for (open, close) in [("<!--", "-->"), ("<style", "</style>"), ("<script", "</script>")] {
            if rest.starts_with(open) {
                let end = rest.find(close).unwrap_or(rest.len());
                let start = if open == "<script" { rest.find('>').map_or(end, |i| i + 1).min(end) } else { end };
                out += &rest[..start];
                out += &js(&rest[start..end], &mut 0, find);
                rest = &rest[end..];
                break;
            }
        }
        // Satu tag, dengan nilai atribut yang boleh berisi tanda lebih besar.
        let (mut quote, mut from, mut end) = (None, 0, rest.len());
        for (i, c) in rest.char_indices() {
            match quote {
                Some(q) if c == q => {
                    let name = rest[..from].trim_end_matches(['"', '\'']).trim_end_matches('=').rsplit(|c: char| c.is_whitespace()).next().unwrap_or("");
                    let value = &rest[from..i];
                    out += &if SHOWN.contains(&name) { phrase(value, find) } else { value.into() };
                    out.push(c);
                    quote = None;
                }
                Some(_) => {}
                None => {
                    out.push(c);
                    if c == '"' || c == '\'' { (quote, from) = (Some(c), i + 1) }
                    if c == '>' { end = i + 1; break }
                }
            }
        }
        if quote.is_some() { out += &rest[from..] }
        rest = &rest[end..];
    }
    out
}

fn literal(raw: &str, find: Find) -> String {
    if raw.contains('<') && raw.contains('>') { html(raw, find) } else { phrase(raw, find) }
}

/// Kode JavaScript mulai dari `at` sampai habis atau sampai kurung kurawal penutup milik `${`.
fn js(source: &str, at: &mut usize, find: Find) -> String {
    let bytes = source.as_bytes();
    let (mut out, mut copied, mut depth) = (String::new(), *at, 0);
    while *at < bytes.len() {
        let c = bytes[*at];
        let next = bytes.get(*at + 1).copied().unwrap_or(0);
        match c {
            b'{' => depth += 1,
            b'}' if depth == 0 => break,
            b'}' => depth -= 1,
            b'/' if next == b'/' => { *at += source[*at..].find('\n').unwrap_or(source.len() - *at); continue }
            b'/' if next == b'*' => { *at += source[*at..].find("*/").map_or(source.len() - *at, |i| i + 2); continue }
            b'/' if regex_starts(&source[..*at]) => {
                let mut class = false;
                *at += 1;
                while *at < bytes.len() && (bytes[*at] != b'/' || class) {
                    match bytes[*at] { b'\\' => *at += 1, b'[' => class = true, b']' => class = false, _ => {} }
                    *at += 1;
                }
            }
            b'\'' | b'"' => {
                let from = *at + 1;
                *at = from;
                while *at < bytes.len() && bytes[*at] != c { *at += if bytes[*at] == b'\\' { 2 } else { 1 } }
                let raw = &source[from..*at];
                let new = literal(raw, find);
                if new != raw {
                    out += &source[copied..from];
                    // Tanda kutip di terjemahan tidak boleh menutup literalnya.
                    out += &new.replace(&format!("\\{}", c as char), &(c as char).to_string()).replace(c as char, &format!("\\{}", c as char));
                    copied = *at;
                }
            }
            b'`' => {
                out += &source[copied..=*at];
                *at += 1;
                let (mut text, mut holes, mut from) = (String::new(), vec![], *at);
                while *at < bytes.len() && bytes[*at] != b'`' {
                    if bytes[*at] == b'$' && bytes.get(*at + 1) == Some(&b'{') {
                        text += &source[from..*at];
                        *at += 2;
                        text += &format!("{{{}}}", holes.len());
                        holes.push(js(source, at, find));
                        from = *at + 1;
                    }
                    *at += if bytes[*at] == b'\\' { 2 } else { 1 };
                }
                text += &source[from..*at];
                let mut new = literal(&text, find);
                // Dari belakang, supaya {1} tidak termakan isi lubang yang sudah dipasang.
                let mut spots: Vec<(usize, usize)> = (0..holes.len()).filter_map(|i| new.find(&format!("{{{i}}}")).map(|p| (p, i))).collect();
                spots.sort();
                for (p, i) in spots.into_iter().rev() { new.replace_range(p..p + format!("{{{i}}}").len(), &format!("${{{}}}", holes[i])) }
                out += &new;
                copied = *at;
            }
            _ => {}
        }
        *at += 1;
    }
    *at = (*at).min(source.len());
    out += &source[copied.min(*at)..*at];
    out
}

fn regex_starts(before: &str) -> bool {
    let before = before.trim_end();
    before.is_empty() || before.ends_with(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', ';', '>', '+']) || before.ends_with("return")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files() -> Vec<(String, &'static str)> {
        crate::UI.files().filter_map(|f| Some((f.path().to_str()?.to_string(), f.contents_utf8()?))).filter(|(n, _)| n.ends_with(".js") || n.ends_with(".html")).collect()
    }

    #[test]
    fn teks_diganti_dan_kode_tetap() {
        let words = HashMap::from([("Buka {0} dari {1}", "From {1}, open {0}"), ("Simpan", "Don't"), ("Tutup", "Close")]);
        let run = |name: &str, s: &str| convert(name, s, &mut |t| words.get(t).map(|w| w.to_string()));
        assert_eq!(run("a.js", "f(`Buka ${x ? 'Simpan' : `${y}`} dari ${b.c({a:1})}`) // 'Simpan'"), "f(`From ${b.c({a:1})}, open ${x ? 'Don\\'t' : `${y}`}`) // 'Simpan'");
        assert_eq!(run("a.js", "a.replace(/['\"`]/g, 'Tutup') / 2; Simpan"), "a.replace(/['\"`]/g, 'Close') / 2; Simpan");
        assert_eq!(run("a.html", "<b title=\"Tutup\" class=\"Tutup\"> Simpan </b><script>x='Tutup'</script><style>Tutup</style>"), "<b title=\"Close\" class=\"Tutup\"> Don't </b><script>x='Close'</script><style>Tutup</style>");
        assert_eq!(run("a.js", "`<i data-x=\"${a}\">Simpan</i>`"), "`<i data-x=\"${a}\">Don't</i>`");
        let list = HashMap::from([("Gagal: {0}.", "Failed: {0}."), ("jaringan putus", "network lost")]);
        assert_eq!(message(&list, "Gagal: jaringan putus.").as_deref(), Some("Failed: network lost."));
        assert_eq!(message(&list, "lain"), None);
    }

    #[test]
    fn tanpa_kamus_berkas_tidak_berubah() {
        for (name, source) in files() { assert!(convert(&name, source, &mut |_| None) == source, "{name}") }
    }

    /// Lubang {n} di terjemahan harus sama dengan aslinya, dan tiap baris harus masih dipakai.
    #[test]
    fn kamus_sah() {
        let holes = |s: &str| { let mut found: Vec<_> = (0..12).filter(|i| s.contains(&format!("{{{i}}}"))).collect(); found.sort(); found };
        let mut used = std::collections::HashSet::new();
        for (name, source) in files() { convert(&name, source, &mut |t| { used.insert(t.to_string()); None }); }
        let rust: String = std::fs::read_dir("src").unwrap().filter_map(|f| std::fs::read_to_string(f.unwrap().path()).ok()).collect();
        let mut stale = vec![];
        for line in ENGLISH.lines() {
            let (from, to) = line.split_once('\t').expect(line);
            assert!(!to.trim().is_empty() && holes(from) == holes(to), "{line}");
            if !used.contains(from) && !from.split("{0}").all(|part| rust.contains(part)) { stale.push(from) }
        }
        assert!(stale.is_empty(), "tidak dipakai lagi: {stale:#?}");
        assert_eq!(parse(ENGLISH).len(), ENGLISH.lines().count(), "ada baris kembar");
        // Kamus yang diunduh: isinya cocok dengan daftar, kuncinya lengkap, dan lubangnya sama.
        assert_eq!(PACKS.lines().count(), 20);
        for code in PACKS.lines().map(|line| line.split_once('\t').unwrap().0) {
            let text = std::fs::read_to_string(format!("bahasa/{code}.tsv")).unwrap().leak();
            assert!(genuine(text.as_bytes(), pack(code).unwrap().1), "{code}: jalankan node alat/terjemahkan.mjs");
            let words = parse(text);
            for (from, _) in parse(ENGLISH) { assert!(words.get(from).is_some_and(|to| holes(from) == holes(to)), "{code}: {from}") }
        }
    }

    /// `build.bat test tulis_teks -- --ignored`: semua teks UI yang belum ada di kamus, dan UI semua bahasa untuk diperiksa node (alat/teks.mjs).
    #[test]
    #[ignore]
    fn tulis_teks() {
        let (words, mut list) = (parse(ENGLISH), String::new());
        for code in PACKS.lines().map(|line| line.split_once('\t').unwrap().0).chain(["en"]) {
            let words = parse(std::fs::read_to_string(format!("bahasa/{code}.tsv")).unwrap().leak());
            std::fs::create_dir_all(format!("target/uji/teks/{code}")).unwrap();
            for (name, source) in files() { std::fs::write(format!("target/uji/teks/{code}/{name}"), convert(&name, source, &mut |t| words.get(t).map(|w| w.to_string()))).unwrap() }
        }
        for (name, source) in files() {
            list += &format!("## {name}\n");
            convert(&name, source, &mut |t| { if !words.contains_key(t) { list += t; list += "\n" } None });
        }
        std::fs::write("target/uji/teks.txt", list).unwrap();
    }
}
