/* Bang, pilihan AI, dan daftar saran. Dipakai kotak alamat, beranda, dan sambutan. */

const PUFUTARA_SITE = 'https://putraazzamelfathin.pages.dev';

// tanya: alamat yang menerima pertanyaan langsung. Tanpa itu, situsnya dibuka saja.
const AI_PROVIDERS = {
    gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
    chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/', ask: 'https://chatgpt.com/?q=%s' },
    claude: { name: 'Claude', url: 'https://claude.ai/new', ask: 'https://claude.ai/new?q=%s' },
    copilot: { name: 'Copilot', url: 'https://copilot.microsoft.com/', ask: 'https://copilot.microsoft.com/?q=%s' },
    perplexity: { name: 'Perplexity', url: 'https://www.perplexity.ai/', ask: 'https://www.perplexity.ai/search?q=%s' },
    deepseek: { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
    grok: { name: 'Grok', url: 'https://grok.com/', ask: 'https://grok.com/?q=%s' },
    pufutara: { name: 'Pufutara AI', url: `${PUFUTARA_SITE}/ai/` }
};

function aiProvider(settings) {
    if (settings?.aiProvider === 'custom' && settings.customAi) {
        const ask = settings.customAi.includes('%s') ? settings.customAi : '';
        const { origin, host } = new URL(settings.customAi.replace('%s', ''));
        return { name: host.replace(/^www\./, ''), url: ask ? origin : settings.customAi, ask };
    }
    return AI_PROVIDERS[settings?.aiProvider] || AI_PROVIDERS.gemini;
}
const aiUrl = (ai, question) => (question && ai.ask ? ai.ask.replace('%s', encodeURIComponent(question)) : ai.url);

// kata kunci (yang pertama ditampilkan), nama, alamat. Selain ini diteruskan ke Brave Search yang mengenal ribuan bang.
const BANGS = [
    ['yt', 'YouTube', 'https://www.youtube.com/results?search_query=%s'], ['ytm', 'YouTube Music', 'https://music.youtube.com/search?q=%s'],
    ['g', 'Google', 'https://www.google.com/search?q=%s'], ['gi img', 'Google Gambar', 'https://www.google.com/search?udm=2&q=%s'],
    ['gm maps', 'Google Maps', 'https://www.google.com/maps/search/%s'], ['gn news', 'Google Berita', 'https://news.google.com/search?q=%s&hl=id'],
    ['drive', 'Google Drive', 'https://drive.google.com/drive/search?q=%s'], ['scholar', 'Google Scholar', 'https://scholar.google.com/scholar?q=%s'],
    ['tr terjemah', 'Google Terjemahan', 'https://translate.google.com/?sl=auto&tl=id&text=%s'],
    ['w wiki', 'Wikipedia Indonesia', 'https://id.wikipedia.org/w/index.php?search=%s'], ['we', 'Wikipedia Inggris', 'https://en.wikipedia.org/w/index.php?search=%s'],
    ['kbbi', 'KBBI', 'https://kbbi.kemendikdasmen.go.id/entri/%s'],
    ['ig', 'Instagram', 'https://www.instagram.com/explore/search/keyword/?q=%s'], ['tt', 'TikTok', 'https://www.tiktok.com/search?q=%s'],
    ['x twitter', 'X', 'https://x.com/search?q=%s'], ['fb', 'Facebook', 'https://www.facebook.com/search/top?q=%s'], ['r reddit', 'Reddit', 'https://www.reddit.com/search/?q=%s'],
    ['pin', 'Pinterest', 'https://id.pinterest.com/search/pins/?q=%s'], ['sp spotify', 'Spotify', 'https://open.spotify.com/search/%s'],
    ['tokped tp', 'Tokopedia', 'https://www.tokopedia.com/search?q=%s'], ['shopee sh', 'Shopee', 'https://shopee.co.id/search?keyword=%s'],
    ['bl', 'Bukalapak', 'https://www.bukalapak.com/products?search%5Bkeywords%5D=%s'], ['amz', 'Amazon', 'https://www.amazon.com/s?k=%s'],
    ['gh', 'GitHub', 'https://github.com/search?q=%s'], ['so', 'Stack Overflow', 'https://stackoverflow.com/search?q=%s'], ['mdn', 'MDN', 'https://developer.mozilla.org/search?q=%s'],
    ['npm', 'npm', 'https://www.npmjs.com/search?q=%s'], ['pypi', 'PyPI', 'https://pypi.org/search/?q=%s'], ['crate', 'crates.io', 'https://crates.io/search?q=%s'],
    ['b bing', 'Bing', 'https://www.bing.com/search?q=%s'], ['ddg', 'DuckDuckGo', 'https://duckduckgo.com/?q=%s'], ['brave', 'Brave Search', 'https://search.brave.com/search?q=%s'],
    ['ext', 'Chrome Web Store', 'https://chromewebstore.google.com/search/%s'], ['skrip', 'Greasy Fork', 'https://greasyfork.org/id/scripts?q=%s'],
    ['gpt', 'ChatGPT', AI_PROVIDERS.chatgpt.ask], ['claude', 'Claude', AI_PROVIDERS.claude.ask], ['copilot', 'Copilot', AI_PROVIDERS.copilot.ask],
    ['pplx', 'Perplexity', AI_PROVIDERS.perplexity.ask], ['grok', 'Grok', AI_PROVIDERS.grok.ask]
].map(([keys, name, url]) => ({ keys: keys.split(' '), name, url }));
const CLIP_BANG = { keys: ['unduh', 'dl'], name: 'Unduh video', clip: true };

const allBangs = (settings) => [CLIP_BANG, { keys: ['ai'], name: `Tanya ${aiProvider(settings).name}`, ai: true },
    ...(settings?.customBangs || []).map(({ key, name, url }) => ({ keys: [key], name, url })), ...BANGS];

/** "!yt kucing" atau "kucing !yt" menjadi { name, url } (atau { clip: tautan }). null kalau tidak ada bang. */
function resolveBang(text, settings) {
    if (settings?.bangs === false) return null;
    const found = String(text).match(/(?:^|\s)!([\w.-]+)(?=\s|$)/);
    if (!found) return null;
    const key = found[1].toLowerCase();
    const query = String(text).replace(found[0], ' ').trim();
    const bang = allBangs(settings).find((item) => item.keys.includes(key));
    if (!bang) return { name: 'Brave Search', query, url: `https://search.brave.com/search?q=${encodeURIComponent(`!${key} ${query}`)}` };
    if (bang.clip) return { name: bang.name, query, clip: query };
    if (bang.ai) return { name: bang.name, query, url: aiUrl(aiProvider(settings), query) };
    return { name: bang.name, query, url: query ? bang.url.replace('%s', encodeURIComponent(query)) : new URL(bang.url.replace('%s', '')).origin };
}

const pageAddress = (page) => (page.includes('://') ? page : `flow://${page}`);

// Halaman Flow yang ikut disarankan: nama, lalu kata lain yang mungkin diketik.
const PAGE_WORDS = {
    settings: ['Pengaturan', 'setelan settings'], history: ['Riwayat', 'history'], bookmarks: ['Bookmark', 'bookmarks'], downloads: ['Unduhan', 'downloads'],
    passwords: ['Kata sandi', 'sandi passwords'], extensions: ['Extension', 'ekstensi skrip'], profiles: ['Profil', 'profiles'], guard: ['Kunci dan fokus', 'fokus guard'],
    shortcuts: ['Pintasan keyboard', 'shortcuts'], tasks: ['Pengelola tab', 'tugas tasks'], about: ['Tentang Flow', 'about versi'], game: ['Orbit Dodge', 'game']
};
function suggestPages(value) {
    const word = value.toLowerCase().replace(/^(flow|pufutara):\/*/, '');
    if (word === value.toLowerCase() && word.length < 3) return [];
    return Object.entries(PAGE_WORDS).filter(([page, [name, more]]) => `${page} ${more}`.split(' ').concat(name.toLowerCase()).some((text) => text.startsWith(word))).slice(0, 3)
        .map(([page, [name]]) => ({ kind: 'open', icon: 'page', title: name, sub: pageAddress(page), page }));
}

/** Susun saran. data = { local: riwayat dan bookmark, web: saran mesin pencari, tabs: tab terbuka }. */
function buildSuggestions(text, data, { settings, engine, resolve }) {
    const value = text.trim();
    if (!value) return [];
    const items = [];
    const typing = value.match(/(?:^|\s)!([\w.-]*)$/);
    if (typing && settings?.bangs !== false) {
        const key = typing[1].toLowerCase();
        const options = allBangs(settings).filter((bang) => bang.keys.some((k) => k.startsWith(key)))
            .sort((a, b) => b.keys.includes(key) - a.keys.includes(key)).slice(0, 8);
        const rest = value.slice(0, typing.index).trim();
        const exact = resolveBang(value, settings);
        if (exact && (rest || !options.length)) items.push({ kind: 'go', icon: 'bang', title: exact.query || exact.name, note: exact.name, bang: exact });
        options.forEach((bang) => items.push({ kind: 'fill', icon: 'bang', title: `!${bang.keys[0]}`, note: bang.name, fill: `!${bang.keys[0]} ${rest}`.trimEnd() + ' ' }));
        return items;
    }
    const bang = resolveBang(value, settings);
    if (bang) return [{ kind: 'go', icon: bang.clip !== undefined ? 'download' : 'bang', title: bang.query || bang.name, note: bang.name, bang }];

    const target = resolve(value);
    if (target.type === 'search') items.push({ kind: 'search', icon: 'search', title: value, note: engine });
    else if (!data.fill) items.push({ kind: 'open', icon: 'globe', title: target.url || pageAddress(target.page), note: 'Buka', url: target.url, page: target.page });

    // Enter membuka alamat yang dilengkapi, jadi barisnya paling atas.
    if (data.fill) items.unshift({ kind: 'open', icon: 'globe', title: data.fill.host, note: 'Buka', url: data.fill.url });

    const seen = new Set([target.url, data.fill?.url]);
    items.push(...suggestPages(value).filter((item) => item.page !== target.page));
    const lower = value.toLowerCase();
    const clean = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    (data.tabs || []).filter((tab) => lower.split(/\s+/).every((word) => `${tab.title} ${tab.url}`.toLowerCase().includes(word))).slice(0, 2)
        .forEach((tab) => { seen.add(tab.url); items.push({ kind: 'tab', id: tab.id, url: tab.url, title: tab.title, sub: clean(tab.url), note: 'Pindah ke tab' }); });
    (data.local || []).filter((site) => !seen.has(site.url)).slice(0, target.type === 'search' ? 3 : 5)
        .forEach((site) => { seen.add(site.url); items.push({ kind: 'open', url: site.url, title: site.title || clean(site.url), sub: clean(site.url), note: site.saved ? 'Bookmark' : '', removable: !site.saved }); });
    (data.web || []).filter((word) => word.toLowerCase() !== lower).slice(0, 9 - items.length)
        .forEach((word) => items.push({ kind: 'search', icon: 'search', title: word, match: lower }));
    return items;
}

/** Situs yang sering dibuka atau dibookmark dan namanya diawali ketikan itu: { host, url }, atau null. */
function completeHost(text, local = []) {
    if (!/^[\w-][\w.-]*$/.test(text)) return null;
    for (const site of local) {
        if (!site.url.startsWith('https://') || !(site.saved || site.visits > 1)) continue;
        const { host, origin } = new URL(site.url);
        const name = host.replace(/^www\./, '');
        if (name.startsWith(text.toLowerCase()) && name.length > text.length) return { host: name, url: `${origin}/` };
    }
    return null;
}

/** Tulisan sebuah saran kalau ditaruh di kotak pencarian. */
const suggestionText = (item) => item.fill || (item.kind === 'search' ? item.title : item.url || (item.page ? pageAddress(item.page) : ''));

const SUGGEST_ICONS = {
    edit: '<path d="M17 17 7 7M7 15V7h8"/>', remove: '<path d="M6 6l12 12M18 6 6 18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.500-4.500"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18"/>',
    bang: '<path d="M12 4v11M12 19.500v.1"/>', page: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'
};
/** Ikon yang disimpan Flow saat situsnya dibuka (src/ikon.rs). Yang belum pernah dibuka tidak punya ikon. */
const siteIcon = (url) => { try { if (/^(putraazzamelfathin\.pages\.dev|pufutara\.vercel\.app)$/.test(new URL(url).host)) return 'assets/logo.svg'; const { hostname, protocol } = new URL(url); return /^https?:$/.test(protocol) ? `/ikon/${hostname.replace(/^www\./, '')}` : ''; } catch (error) { return ''; } };

/** Pasang ikon situs pilihan pengguna. Selama belum ada gambarnya disembunyikan, bukan tampil rusak; dicoba lagi selagi ikonnya diunduh. */
function showIcon(image, url) {
    const icon = siteIcon(url), waits = [1500, 4000, 9000];
    const load = () => { if (image.dataset.icon === url) image.src = icon.startsWith('/ikon/') ? `${icon}?ambil#${waits.length}` : icon; };
    if (image.dataset.icon === url) return image;
    image.dataset.icon = url;
    image.hidden = true;
    image.onload = () => { image.hidden = false; };
    image.onerror = () => { image.hidden = true; if (waits.length) setTimeout(load, waits.shift()); };
    load();
    return image;
}

const suggestSvg = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SUGGEST_ICONS[name]}</svg>`;

function renderSuggestions(box, items, selected, onPick, { edit, remove }) {
    box.replaceChildren(...items.map((item, index) => {
        const row = document.createElement('div');
        row.className = 'saran';
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(index === selected));
        const mark = document.createElement('i');
        if (item.icon) mark.innerHTML = suggestSvg(item.icon);
        else mark.append(Object.assign(new Image(), { src: siteIcon(item.url), alt: '', onerror: () => { mark.innerHTML = suggestSvg('globe'); } }));
        const title = document.createElement('b');
        // Bagian yang belum diketik ditebalkan, supaya beda tiap saran langsung kelihatan.
        if (item.match && item.title.toLowerCase().startsWith(item.match)) {
            title.append(item.title.slice(0, item.match.length), Object.assign(document.createElement('strong'), { textContent: item.title.slice(item.match.length) }));
        } else title.textContent = item.title;
        const sub = Object.assign(document.createElement('span'), { textContent: item.sub || '' });
        const note = Object.assign(document.createElement('small'), { textContent: item.note || '' });
        row.append(mark, title, sub, note);
        const tool = (icon, label, run) => {
            const button = Object.assign(document.createElement('button'), { type: 'button', title: label, tabIndex: -1, innerHTML: suggestSvg(icon) });
            button.setAttribute('aria-label', label);
            button.addEventListener('mousedown', (event) => { event.preventDefault(); event.stopPropagation(); run(item); });
            row.append(button);
        };
        if ((item.match || item.sub) && item.kind !== 'tab') tool('edit', 'Taruh di kotak untuk diubah', edit);
        if (item.removable) tool('remove', 'Hapus dari riwayat', remove);
        row.addEventListener('mousedown', (event) => {
            event.preventDefault();
            if (event.button < 2) onPick(item, event.ctrlKey || event.button === 1);
        });
        return row;
    }));
}
