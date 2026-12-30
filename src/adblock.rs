//! Pemblokir iklan. Memakai EasyList dan EasyPrivacy (saringan.rs) kalau sudah terunduh; sebelum itu daftar pendek di sini.
use crate::saringan::{host_of, Lists, POPUP};
use serde_json::Value;
use std::collections::HashSet;
use url::Url;

const HOSTS: &[&str] = &[
    "doubleclick.net", "googleadservices.com", "googlesyndication.com", "google-analytics.com", "analytics.google.com",
    "adservice.google.com", "adservice.google.co.id", "ads.yahoo.com", "advertising.com", "adnxs.com", "adsrvr.org",
    "criteo.com", "criteo.net", "outbrain.com", "taboola.com", "scorecardresearch.com", "quantserve.com", "moatads.com",
    "rubiconproject.com", "pubmatic.com", "openx.net", "smartadserver.com", "casalemedia.com", "sharethrough.com",
    "teads.tv", "adcolony.com", "applovin.com", "unityads.unity3d.com", "hotjar.com", "mixpanel.com",
    "segment.io", "amplitude.com", "branch.io", "bugsnag.com", "sentry-cdn.com", "logrocket.com", "telemetry.mozilla.org",
    "clarity.ms", "matomo.cloud", "histats.com", "mc.yandex.ru",
];

const PATHS: &[&str] = &["/pagead/", "/fbevents.js", "/adserver/", "/adsystem/", "/advert/", "/popunder", "/track.js", "/tracking.js", "/track.gif", "/tracking.gif", "/track.png", "/tracking.png", "/analytics.js", "/gtag/js", "/beacon.js"];
const QUERIES: &[&str] = &["adformat=", "adunit=", "ad_unit="];

#[derive(Default)]
pub struct Adblock {
    enabled: bool,
    extra: HashSet<String>,
    allow: HashSet<String>,
    pub lists: Option<std::rc::Rc<Lists>>,
}

pub fn listed(host: &str, contains: impl Fn(&str) -> bool) -> bool {
    let mut rest = host;
    loop {
        if contains(rest) {
            return true;
        }
        match rest.split_once('.') {
            Some((_, parent)) => rest = parent,
            None => return false,
        }
    }
}

fn hosts(value: &Value) -> HashSet<String> {
    value.as_array().into_iter().flatten().filter_map(Value::as_str).map(|h| h.trim().trim_start_matches("www.").to_lowercase()).filter(|h| !h.is_empty()).collect()
}

impl Adblock {
    pub fn new(settings: &Value) -> Self {
        Self { enabled: settings["adblockEnabled"] == true, extra: hosts(&settings["adblockExtra"]), allow: hosts(&settings["adblockAllow"]), lists: None }
    }

    /// Halaman ini disaring atau tidak: mati sama sekali, atau situsnya boleh beriklan.
    pub fn works_on(&self, page: &str) -> bool {
        self.enabled && !host_of(&page.to_ascii_lowercase()).is_some_and(|host| listed(host, |part| self.allow.contains(part)))
    }

    /// `kind`: jenis permintaan dari saringan.rs.
    pub fn blocks(&self, raw: &str, page: &str, kind: u16) -> bool {
        if !self.works_on(page) {
            return false;
        }
        let Ok(url) = Url::parse(raw) else { return false };
        if !matches!(url.scheme(), "http" | "https") {
            return false;
        }
        let host = url.host_str().unwrap_or("");
        if listed(host, |part| self.extra.contains(part)) {
            return true;
        }
        if let Some(lists) = &self.lists {
            return lists.blocks(&url.as_str().to_ascii_lowercase(), &page.to_ascii_lowercase(), kind);
        }
        if kind == POPUP {
            return false;
        }
        if listed(host, |part| HOSTS.contains(&part)) {
            return true;
        }
        let path = url.path().to_ascii_lowercase();
        let query = url.query().unwrap_or("").to_ascii_lowercase();
        PATHS.iter().any(|p| path.contains(p)) || query.split('&').any(|part| QUERIES.iter().any(|q| part.starts_with(q)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saringan::SCRIPT;
    use serde_json::json;

    #[test]
    fn memblokir_yang_benar_saja() {
        let block = Adblock::new(&json!({"adblockEnabled": true, "adblockAllow": ["berita.id"], "adblockExtra": ["iklan.test"]}));
        assert!(block.blocks("https://ad.doubleclick.net/x", "https://a.id/", SCRIPT));
        assert!(block.blocks("https://cdn.iklan.test/a.js", "https://a.id/", SCRIPT));
        assert!(block.blocks("https://a.id/pagead/x.js", "https://a.id/", SCRIPT));
        assert!(!block.blocks("https://notdoubleclick.net/", "https://a.id/", SCRIPT));
        assert!(!block.blocks("https://connect.facebook.net/id_ID/sdk.js", "https://a.id/", SCRIPT)); // tombol Masuk dengan Facebook
        assert!(block.blocks("https://connect.facebook.net/en_US/fbevents.js", "https://a.id/", SCRIPT));
        assert!(!block.blocks("https://ad.doubleclick.net/x", "https://www.berita.id/", SCRIPT));
        assert!(!block.blocks("http://pufu.localhost/index.html", "", SCRIPT));
        let block = Adblock { lists: Some(Lists::new(["||iklan-lain.test^"]).into()), ..block };
        assert!(block.blocks("https://a.iklan-lain.test/x", "https://a.id/", SCRIPT) && block.blocks("https://cdn.iklan.test/a.js", "https://a.id/", SCRIPT));
        assert!(!block.blocks("https://a.iklan-lain.test/x", "https://www.berita.id/", SCRIPT) && !block.works_on("https://berita.id/a"));
        assert!(!Adblock::new(&json!({"adblockEnabled": false})).blocks("https://ad.doubleclick.net/x", "", SCRIPT));
    }
}
