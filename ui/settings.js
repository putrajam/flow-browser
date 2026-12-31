/* Flow Browser - halaman pengaturan */

const settingRow = {
    toggle: (key, title, sub) => makeSettingsRow(title, sub, makeSwitch(App.settings[key], (checked) => setSetting(key, checked))),
    pick: (key, title, sub, options, parse = String) => makeSettingsRow(title, sub, makeSelect(
        Object.entries(options).map(([value, label]) => ({ value, label })), String(App.settings[key]), (value) => setSetting(key, parse(value)))),
    slide(key, title, sub, min, max, step, show) {
        const box = document.createElement('div');
        box.className = 'slider';
        const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: App.settings[key] });
        input.setAttribute('aria-label', title);
        const value = document.createElement('output');
        value.textContent = show(input.value);
        input.addEventListener('input', () => { value.textContent = show(input.value); });
        input.addEventListener('change', () => setSetting(key, Number(input.value)));
        box.append(input, value);
        return makeSettingsRow(title, sub, box);
    },
    color(key, title, sub) {
        const box = document.createElement('div');
        box.className = 'color-pick';
        const input = Object.assign(document.createElement('input'), { type: 'color', value: isColor(App.settings[key]) ? App.settings[key] : '#808080' });
        input.setAttribute('aria-label', title);
        input.addEventListener('change', () => setSetting(key, input.value).then(refreshActivePageView));
        const reset = settingButton('Bawaan', () => setSetting(key, '').then(refreshActivePageView));
        reset.disabled = !App.settings[key];
        box.append(input, reset);
        return makeSettingsRow(title, sub, box);
    },
    text(key, title, sub, placeholder, check = (value) => value) {
        const input = Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', value: App.settings[key] || '', placeholder, spellcheck: false, maxLength: 300 });
        input.setAttribute('aria-label', title);
        input.addEventListener('change', () => {
            const value = check(input.value.trim());
            if (value === null) { toast('Isian itu belum benar, jadi tidak disimpan.'); input.value = App.settings[key] || ''; return; }
            input.value = value;
            setSetting(key, value);
        });
        return makeSettingsRow(title, sub, input);
    },
    lines(key, title, sub) {
        const input = Object.assign(document.createElement('textarea'), { className: 'text-input', rows: 3, value: (App.settings[key] || []).join('\n'), placeholder: 'contoh.com', spellcheck: false });
        input.setAttribute('aria-label', title);
        input.addEventListener('change', () => setSetting(key, input.value.split(/[\s,]+/).map((line) => line.replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase()).filter(Boolean)));
        return makeSettingsRow(title, sub, input);
    }
};

function settingButton(label, onClick, danger) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: `btn${danger ? ' danger' : ''}`, textContent: label });
    button.addEventListener('click', onClick);
    return button;
}

function themeRow() {
    return makeSettingsRow('Mode', 'Terang, gelap, atau mengikuti Windows.', makeSelect(
        [{ value: 'system', label: 'Ikuti Windows' }, { value: 'light', label: 'Terang' }, { value: 'dark', label: 'Gelap' }],
        App.settings.theme, (value) => applyTheme(value, { persist: true })));
}

function presetGrid() {
    const grid = document.createElement('div');
    grid.className = 'preset-grid';
    Object.values(LOOK_PRESETS).forEach(({ label, accent, tint }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-pressed', String((App.settings.accent || '') === accent && (App.settings.tint || '') === tint));
        button.style.setProperty('--preset-tint', tint || 'var(--surface-soft-2)');
        button.style.setProperty('--preset-accent', accent || 'var(--text-main)');
        button.innerHTML = '<i></i><span></span>';
        button.lastChild.textContent = label;
        button.addEventListener('click', () => {
            App.settings.accent = accent;
            setSetting('tint', tint).then(refreshActivePageView);
        });
        grid.append(button);
    });
    return grid;
}

async function clearBrowsingData() {
    const ok = await openDialog({
        title: 'Hapus data penjelajahan?',
        message: 'Riwayat, cache, cookie, dan data situs akan dihapus. Tindakan ini tidak bisa dibatalkan.',
        okText: 'Hapus', danger: true
    });
    if (!ok) return;
    await pufu.data.clear(['history', 'cache', 'cookies', 'storage', 'permissions']);
    await refreshBookmarks();
    toast('Data penjelajahan dihapus.');
}

const LOOK_KEYS = ['accent', 'tint', 'radius', 'density', 'font', 'uiScale', 'tabPosition', 'tabWidth', 'sideWidth', 'sideAuto', 'tabShape', 'tabClose', 'addressStyle', 'addressAlign', 'newTabPlace', 'homeBackground', 'homeDim', 'homeLayout', 'homeIconSize', 'homeSearchShape', 'theme'];
const LOOK_DEFAULTS = { accent: '', tint: '', radius: 'bulat', density: 'lega', font: 'inter', uiScale: 100, tabPosition: 'atas', tabWidth: 190, sideWidth: 210, sideAuto: true, tabShape: 'kapsul', tabClose: 'sentuh', addressStyle: 'sorot', addressAlign: 'tengah', newTabPlace: 'akhir', homeBackground: 'tegel', homeDim: 30, homeLayout: 'kiri', homeIconSize: 'sedang', homeSearchShape: 'bulat', theme: 'system' };

async function resetLook() {
    const ok = await openDialog({ title: 'Kembalikan tampilan bawaan?', message: 'Warna, bentuk, dan tata letak kembali seperti awal. Data dan akunmu tidak berubah.', okText: 'Kembalikan' });
    if (ok !== true) return;
    LOOK_KEYS.forEach((key) => { App.settings[key] = LOOK_DEFAULTS[key]; });
    applyTheme('system', { persist: true });
    refreshActivePageView();
}

const DNS_SERVERS = {
    '': 'DNS Windows', 'https://cloudflare-dns.com/dns-query': 'Cloudflare', 'https://family.cloudflare-dns.com/dns-query': 'Cloudflare Keluarga',
    'https://dns.google/dns-query': 'Google', 'https://dns.quad9.net/dns-query': 'Quad9', 'https://dns.adguard-dns.com/dns-query': 'AdGuard (tahan iklan)',
    'https://family.adguard-dns.com/dns-query': 'AdGuard Keluarga', 'https://dns.mullvad.net/dns-query': 'Mullvad', 'https://doh.opendns.com/dns-query': 'OpenDNS'
};

/** Teks UI diterjemahkan saat disajikan, jadi bahasa baru dipakai setelah dibuka ulang. */
async function chooseLanguage(code) {
    if (!App.settings || code === App.settings.language) return;
    const pack = await pufu.tools.language(code);
    if (pack?.error) { toast(pack.error); return $('onboarding') ? renderOnboarding() : refreshActivePageView(); }
    await setSetting('language', code);
    restartForUpdate();
}

const languageRow = (write) => glyphRow('globe', makeSettingsRow('Bahasa (Language)', 'Untuk menu, pengaturan, dan pesan Flow. Isi situs tidak berubah.',
    makeSelect(Object.entries(TRANSLATE_LANGUAGES).map(([value, label]) => ({ value, label })), pufu.config.look.language, write)));

const translateSelect = () => {
    const select = makeSelect(Object.entries(TRANSLATE_LANGUAGES).map(([value, label]) => ({ value, label })), translateTo(), (value) => setSetting('translateTo', value));
    select.setAttribute('aria-label', 'Terjemahkan halaman ke');
    return select;
};
const makeTranslateRow = () => glyphRow('globe', makeSettingsRow('Terjemahkan halaman ke', 'Dipakai saat menekan Alt+T di situs berbahasa asing.', translateSelect()));

async function askLanguage(code) {
    const now = await openDialog({ title: 'Buka ulang Flow?', message: 'Bahasa baru dipakai setelah Flow dibuka ulang. Tab yang sama akan terbuka lagi.', okText: 'Buka ulang', cancelText: 'Batal' });
    if (now === true) chooseLanguage(code); else refreshActivePageView();
}

/** Mesin web hanya membaca DNS saat menyala, jadi perubahan baru dipakai setelah dibuka ulang. */
async function saveDns(patch) {
    Object.assign(App.settings, patch);
    await saveSettings();
    refreshActivePageView();
    const now = await openDialog({ title: 'Buka ulang Flow?', message: 'DNS baru dipakai setelah Flow dibuka ulang. Tab yang sama akan terbuka lagi.', okText: 'Buka ulang', cancelText: 'Nanti' });
    if (now === true) restartForUpdate();
}

async function chooseDns(address) {
    if (!address) return saveDns({ dnsServer: '' });
    toast('Memeriksa server DNS...');
    const { server, ms, error } = await pufu.tools.dnsTest(address) || {};
    if (!server) { toast(`Server itu tidak menjawab, jadi tidak dipakai. ${error || ''}`, 6000); refreshActivePageView(); return; }
    toast(`Server DNS menjawab dalam ${ms} ms.`);
    return saveDns({ dnsServer: server });
}

function dnsRow() {
    const current = App.settings.dnsServer;
    const custom = Boolean(current) && !DNS_SERVERS[current];
    const select = makeSelect([...Object.entries(DNS_SERVERS).map(([value, label]) => ({ value, label })), { value: 'custom', label: custom ? hostOf(current) : 'Alamat sendiri' }], custom ? 'custom' : current, async (value) => {
        if (value !== 'custom') { chooseDns(value); return; }
        const address = await openDialog({ title: 'Alamat server DNS', message: 'Alamat DNS lewat HTTPS dari penyediamu, misalnya NextDNS.', input: true, defaultValue: custom ? current : 'https://', okText: 'Periksa dan pakai' });
        if (typeof address === 'string' && address.trim().length > 8) chooseDns(address.trim()); else refreshActivePageView();
    });
    return makeSettingsRow('DNS terenkripsi', 'Nama situs yang kamu buka tidak terbaca oleh penyedia internet, tapi terlihat oleh penyedia DNS pilihanmu.', select);
}

/* ---------------- Ikon dan pratinjau. Dipakai juga oleh onboarding.js ---------------- */

const GLYPHS = {
    house: '<path d="M3 10.500 12 3l9 7.500"/><path d="M5 9.500V21h14V9.500"/>', brush: '<path d="M4 20c4 1 6-1 6-4l9-11a2 2 0 0 0-3-3L8 13c-3 0-4 3-4 7z"/>',
    tabs: '<path d="M3 19h18M5 19V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v11M9 5v14"/>', buttons: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 7.500v.01M10.500 7.500v.01"/>',
    picture: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-4 3 2 4-5 5 5"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.500-4.500"/>',
    fan: '<path d="M12 12V4a5 5 0 0 1 5 3M12 12h8a5 5 0 0 1-3 5M12 12v8a5 5 0 0 1-5-3M12 12H4a5 5 0 0 1 3-5"/>', shield: '<path d="M12 3l8 3v6c0 5-3.500 7.500-8 9-4.500-1.500-8-4-8-9V6z"/>',
    lock: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>', down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', moon: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>', cube: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="m4 7.500 8 4.500 8-4.500M12 12v9"/>',
    wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h16a3 3 0 1 1-3 3M3 17h7a2.500 2.500 0 1 1-2.500 2.500"/>', size: '<path d="M4 9V4h5M20 15v5h-5M4 4l7 7M20 20l-7-7"/>', text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
    drop: '<path d="M12 3s6.500 6.500 6.500 11a6.500 6.500 0 0 1-13 0C5.500 9.500 12 3 12 3z"/>', corner: '<path d="M4 20V11a7 7 0 0 1 7-7h9"/>', star: '<path d="m12 3 3 6 6 1-4 4.500 1 6.500-6-3.400L6 21l1-6.500L3 10l6-1z"/>', back: '<path d="M3 12a9 9 0 1 0 3-6.700"/><path d="M3 4v5h5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.500 6h.01M3.500 12h.01M3.500 18h.01"/>', ban: '<circle cx="12" cy="12" r="9"/><path d="m5.700 5.700 12.600 12.600"/>', trash: '<path d="M3 6h18M8 6V4h8v2M6 6v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6"/>', folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    note: '<path d="M5 3h14v12l-6 6H5zM13 21v-6h6"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.400 3.600-7 8-7s8 2.600 8 7"/>', play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>', chat: '<path d="M4 12a8 8 0 1 1 8 8H4z"/>', bolt: '<path d="M13 2 5 13h6l-1 9 8-11h-6z"/>',
    keys: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.1M10 10h.1M14 10h.1M18 10h.1M8 14h8"/>',
    puzzle: '<path d="M9 5.500a2.250 2.250 0 1 1 4.500 0V7H17a1.500 1.500 0 0 1 1.500 1.500V12h.750a2.250 2.250 0 1 1 0 4.500h-.750V20a1.500 1.500 0 0 1-1.500 1.500h-3.250V20a2.250 2.250 0 1 0-4.500 0v1.500H5.500A1.500 1.500 0 0 1 4 20V8.500A1.500 1.500 0 0 1 5.500 7H9z"/>', wrench: '<path d="M14.700 6.300a4.500 4.500 0 0 0-6 5.700L3 17.700 6.300 21l5.700-5.700a4.500 4.500 0 0 0 5.700-6l-2.700 2.700-2.500-.5-.5-2.500z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M5 19l1.400-1.400M17.600 6.400 19 5"/>'
};
const glyph = (name, size = 18) => icon(GLYPHS[name] || GLYPHS.info, size);

/** Jendela kecil tiruan untuk pratinjau. Warnanya ikut tema yang sedang dipakai, kecuali `mode` diisi. */
function miniWindow({ mode = '', tabs = '', page = '' } = {}) {
    const box = document.createElement('div');
    box.className = 'mini';
    box.setAttribute('aria-hidden', 'true');
    if (mode) box.dataset.mode = mode;
    if (tabs) box.dataset.letak = tabs;
    box.innerHTML = `<div class="mini-tabs"><i class="on"></i><i></i><i></i></div><div class="mini-bar"><i></i><i></i><b></b></div><div class="mini-page">${page || '<b></b><b></b><i></i><i></i><i></i><i></i>'}</div>`;
    return box;
}

/** Pilihan bergambar. `options` = { nilai: [nama, elemen pratinjau, keterangan] }. */
function picturePick(label, options, read, write) {
    const group = document.createElement('div');
    group.className = 'picture-pick';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    const buttons = Object.entries(options).map(([value, [name, picture, note]]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.value = value;
        button.append(picture, Object.assign(document.createElement('strong'), { textContent: name }));
        if (note) button.append(Object.assign(document.createElement('span'), { textContent: note }));
        button.addEventListener('click', async () => { await write(value); mark(); });
        return button;
    });
    const mark = () => buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.value === String(read()))));
    group.append(...buttons);
    mark();
    return group;
}
const modePick = () => picturePick('Mode', { system: ['Ikuti Windows', miniWindow({ mode: 'dua' })], light: ['Terang', miniWindow({ mode: 'terang' })], dark: ['Gelap', miniWindow({ mode: 'gelap' })] },
    () => App.settings.theme, (value) => applyTheme(value, { persist: true }));
const tabPlacePick = () => picturePick('Letak tab', { atas: ['Di atas', miniWindow({ tabs: 'atas' })], samping: ['Di samping kiri', miniWindow({ tabs: 'samping' })] },
    () => App.settings.tabPosition, (value) => setSetting('tabPosition', value));
/** Tiga kecepatan kipas. Kipasnya berputar sekali saat dipilih, makin kencang makin banyak putarannya. */
function fanPick(after) {
    const picture = (turns) => { const box = document.createElement('div'); box.className = 'fan-pick'; box.style.setProperty('--putaran', `${turns}turn`); box.innerHTML = LOGO_MARK; return box; };
    return picturePick('Mode performa', Object.fromEntries(Object.entries(FAN_SPEEDS).map(([id, [name, note]], index) => [id, [name, picture(index + 1), note]])), fanSpeed, async (value) => { await setFanSpeed(value); after?.(); });
}
function backgroundPick() {
    return picturePick('Latar tab baru', Object.fromEntries(Object.entries(HOME_BACKGROUNDS).map(([id, name]) => {
        const picture = document.createElement('div');
        picture.className = 'scene-pick';
        if (HOME_SCENES[id]) picture.style.background = HOME_SCENES[id];
        else if (id === 'kertas') picture.style.background = 'repeating-linear-gradient(transparent 0 9px, var(--surface-border) 9px 10px)';
        else if (id === 'gambar') picture.innerHTML = glyph('picture', 24);
        else if (id === 'tegel') requestAnimationFrame(() => drawTegel(picture, { size: 24, seed: 5 }));
        return [id, [name, picture]];
    })), () => App.settings.homeBackground, (value) => (value === 'gambar' ? pickBackground() : setSetting('homeBackground', value)));
}

/* ---------------- Isi pengaturan ---------------- */

/** Ikon tiap baris menurut kunci setelannya. Yang tidak ada di sini memakai ikon bagiannya. */
const ROW_GLYPHS = {
    restoreMode: 'back', defaultZoom: 'size', autoUpdate: 'bolt', accent: 'drop', tint: 'drop', forceDark: 'moon', radius: 'corner', density: 'list', font: 'text', uiScale: 'size', tabClose: 'ban', newTabPlace: 'tabs',
    addressStyle: 'globe', addressAlign: 'text', tabWidth: 'size', sideWidth: 'size', sideAuto: 'tabs', windMinutes: 'wind', bookmarkBarVisible: 'star', bookmarkIconsOnly: 'star', showTabList: 'list', showForward: 'buttons', showReload: 'back', showHome: 'house',
    showStar: 'star', showTranslate: 'globe', showSplit: 'buttons', showTools: 'wrench', showVideo: 'play', showDownloads: 'down', showExtensions: 'puzzle', showName: 'user', showProfile: 'user', showLogins: 'user', translateTo: 'globe', showMemory: 'chip', homepage: 'house', homeApps: 'buttons', homeLayout: 'text', homeSearchShape: 'search', homeIconSize: 'size',
    homeDim: 'sun', homeGreeting: 'chat', homeTitle: 'chat', homeSites: 'star', homeClock: 'clock', homeClock24: 'clock', homeRecent: 'back', homeNote: 'note', suggestHistory: 'back', suggestBookmarks: 'star', suggestTabs: 'tabs', autofill: 'bolt', customAi: 'chat',
    bangs: 'bolt', agentAccess: 'bolt', sleepMinutes: 'moon', sleepMinimized: 'moon', keepAwake: 'sun', memoryLimit: 'chip', saveMemory: 'cube', saveDisk: 'down', useGpu: 'bolt', stopAutoplay: 'play', adblockEnabled: 'ban', adblockAllow: 'list', filterLists: 'shield', blockedSites: 'ban', adblockExtra: 'list', downloadLanes: 'bolt', askWhereToSave: 'folder'
};
Object.keys(settingRow).forEach((kind) => {
    const make = settingRow[kind];
    settingRow[kind] = (key, ...rest) => { const row = make(key, ...rest); if (ROW_GLYPHS[key]) row.dataset.glyph = ROW_GLYPHS[key]; return row; };
});
const iconRow = (name, row) => { row.insertAdjacentHTML('afterbegin', `<i class="row-glyph">${glyph(name)}</i>`); return row; };
const glyphRow = (name, row) => { row.dataset.glyph = name; return row; };

/** Kipas pengukur memori: tiap bilah seperempat dari batas memori, atau dari memori komputer kalau tanpa batas. */
function memoryGauge(control) {
    const row = makeSettingsRow('Dipakai sekarang', 'Menghitung...', control);
    const fan = Object.assign(document.createElement('div'), { className: 'memory-fan', innerHTML: LOGO_MARK });
    const [title, share] = row.querySelectorAll('strong, span');
    const [amount, tabs] = ['b', 'span'].map((tag) => document.createElement(tag));
    title.after(amount);
    share.after(tabs);
    row.classList.add('memory-now');
    row.prepend(fan);
    const paint = async () => {
        const usage = await pufu.data.tabMemory().catch(() => null);
        if (!usage?.total) { share.textContent = 'Belum bisa dihitung.'; return; }
        const limit = (Number(App.settings.memoryLimit) || 0) * 1024;
        const part = usage.total / (limit || usage.computer);
        fan.querySelectorAll('path').forEach((blade, index) => blade.setAttribute('opacity', .14 + .86 * clamp(part * 4 - index, 0, 1)));
        amount.textContent = formatBytes(usage.total * 1024);
        const percent = `${Math.round(part * 100)}%`;
        const app = formatBytes(usage.app * 1024);
        share.textContent = limit ? `${percent} dari batas memori. Aplikasi Flow ${app}, sisanya mesin web.` : `${percent} dari memori komputer. Aplikasi Flow ${app}, sisanya mesin web.`;
        const sites = allTabIds().filter((id) => !$(id).page); // Halaman Flow sendiri tidak pernah dimuat mesin web.
        const made = sites.filter((id) => $(id).pufuState.made);
        tabs.textContent = `Tab tidur: ${made.filter((id) => tabElement(id).classList.contains('asleep')).length}. Belum dimuat: ${sites.length - made.length}.`;
    };
    paint();
    const timer = setInterval(() => (row.isConnected ? document.hidden || paint() : clearInterval(timer)), 3000);
    return row;
}

/** Tiap bagian: id, nama, ikon, satu kalimat penjelas, lalu kelompok barisnya. */
function settingSections() {
    const s = App.settings;
    const address = (value) => (value ? toAddress(value) : '');
    const buttons = (...items) => { const box = document.createElement('div'); box.className = 'button-pair'; box.append(...items); return box; };
    const updateRow = makeSettingsRow('Versi', updateText(), buttons(
        settingButton('Periksa', () => { showUpdateState({ state: 'memeriksa' }); pufu.update.check(); }),
        settingButton('Buka ulang', restartForUpdate)));
    updateRow.querySelector('span').id = 'update-status';
    const memoryRow = memoryGauge(buttons(settingButton('Rincian', () => openPageView('tasks')), settingButton('Ringankan', () => freeMemory().then(refreshActivePageView))));
    const graphicsRow = makeSettingsRow('Grafis dan game 3D', 'Lihat kartu grafis yang dipakai dan apakah game 3D bisa jalan.', settingButton('Periksa', async () => { graphicsRow.querySelector('span').textContent = await graphicsText(); }));

    return [
        { kind: 'Sehari-hari', id: 'utama', name: 'Utama', glyph: 'house', text: 'Yang paling sering dicari: browser utama, saat dibuka, dan pembaruan.', groups: {
            '': [glyphRow('globe', defaultBrowserRow()),
                settingRow.pick('restoreMode', 'Tab terakhir', 'Yang dilakukan dengan tab sebelumnya saat Flow dibuka.', { tanya: 'Tanya dulu', otomatis: 'Langsung buka', jangan: 'Jangan buka' }),
                ...(App.isGuest ? [] : [languageRow(askLanguage)]),
                makeTranslateRow(),
                settingRow.pick('defaultZoom', 'Ukuran halaman', 'Zoom untuk situs yang belum kamu ubah sendiri.', { 0.8: '80%', 0.9: '90%', 1: '100%', 1.1: '110%', 1.25: '125%', 1.5: '150%' }, Number)],
            ...(syncRows().length ? { 'Akun': syncRows() } : {}),
            'Pembaruan': [settingRow.toggle('autoUpdate', 'Perbarui otomatis', 'Versi baru dipasang diam-diam dan dipakai saat Flow dibuka lagi.'), glyphRow('bolt', updateRow)],
            'Lainnya': [glyphRow('play', makeSettingsRow('Sambutan', 'Ulangi langkah awal dan pengenalan fiturnya.', settingButton('Putar', openOnboarding))),
                glyphRow('info', makeSettingsRow('Tentang Flow', `Versi ${pufu.config.version}, pembuat, dan mesin web.`, settingButton('Buka', () => openPageView('about'))))] } },
        { id: 'tampilan', name: 'Tampilan', glyph: 'brush', text: 'Terang atau gelap, warna, huruf, dan bentuk.', groups: {
            'Mode': [modePick()],
            'Warna': [presetGrid(),
                settingRow.color('accent', 'Warna tombol', 'Untuk tombol utama, saklar, dan penanda.'),
                settingRow.color('tint', 'Warna jendela', 'Mewarnai bar judul, tab, dan toolbar.'),
                settingRow.toggle('forceDark', 'Gelapkan semua situs', 'Situs tanpa mode gelap ikut digelapkan. Beberapa gambar bisa tampak aneh.')],
            'Bentuk': [
                settingRow.pick('radius', 'Sudut', 'Bentuk sudut tombol, kartu, dan menu.', { bulat: 'Bulat', sedang: 'Sedang', kotak: 'Kotak' }),
                settingRow.pick('density', 'Kerapatan', 'Rapat memberi ruang lebih untuk halaman.', { lega: 'Lega', rapat: 'Rapat' }),
                settingRow.pick('font', 'Huruf', 'Huruf untuk Flow, bukan untuk situs.', { inter: 'Inter', segoe: 'Segoe UI', serif: 'Georgia', mono: 'Mono', tangan: 'Tulisan tangan' }),
                settingRow.slide('uiScale', 'Ukuran tampilan', 'Memperbesar tab, tombol, dan menu.', 75, 150, 5, (value) => `${value}%`),
                glyphRow('back', makeSettingsRow('Tampilan bawaan', 'Mengembalikan semua warna, bentuk, dan tata letak.', settingButton('Kembalikan', resetLook)))] } },
        { id: 'tab', name: 'Tab', glyph: 'tabs', text: 'Letak dan bentuk tab, serta Tab Angin.', groups: {
            'Letak': [tabPlacePick(),
                settingRow.pick('sideAuto', 'Tab samping saat tidak dipakai', 'Muncul lagi saat kursor menyentuh tepi jendela di sisi tab.', { true: 'Mengecil jadi ikon', hilang: 'Hilang sepenuhnya', false: 'Selalu terbuka' }, (value) => value === 'hilang' ? value : value === 'true')],
            'Bentuk': [
                settingRow.pick('tabShape', 'Bentuk tab', 'Hanya untuk tab di atas.', { kapsul: 'Menyatu dengan toolbar', pil: 'Pil terpisah', garis: 'Garis bawah' }),
                settingRow.pick('tabClose', 'Tombol tutup tab', 'Tanda silang di tiap tab.', { sentuh: 'Saat disentuh kursor', selalu: 'Selalu tampil' }),
                settingRow.pick('newTabPlace', 'Tab baru dibuka', 'Tautan selalu dibuka di sebelah halaman asalnya.', { akhir: 'Di paling ujung', sebelah: 'Di sebelah tab ini' }),
                settingRow.slide('tabWidth', 'Lebar tab di atas', 'Tab mengecil sendiri kalau banyak.', 120, 320, 10, (value) => `${value} px`),
                settingRow.slide('sideWidth', 'Lebar tab di samping', 'Dipakai kalau tab di samping kiri.', 150, 340, 10, (value) => `${value} px`)],
            'Tab Angin': [
                glyphRow('wind', makeSettingsRow('Lewat, lalu hilang', 'Tab privat di jendela biasa. Menutup dirinya sendiri, tanpa riwayat dan cookie. Ctrl+Shift+K.', settingButton('Buka Tab Angin', openWind))),
                settingRow.pick('windMinutes', 'Hilang setelah', 'Berlaku untuk Tab Angin berikutnya.', { 5: '5 menit', 10: '10 menit', 30: '30 menit', 60: '1 jam' }, Number)] } },
        { id: 'tombol', name: 'Tombol dan alamat', glyph: 'buttons', text: 'Pilih tombol yang tampil di atas. Yang disembunyikan tetap bisa dipakai dari menu.', groups: {
            'Tombol': [
                settingRow.toggle('showHome', 'Beranda', 'Kembali ke halaman awal. Alt+Home tetap jalan.'),
                settingRow.toggle('showForward', 'Maju', 'Alt+Kanan tetap jalan.'),
                settingRow.toggle('showReload', 'Muat ulang', 'Ctrl+R tetap jalan.'),
                settingRow.toggle('showTranslate', 'Terjemahkan', 'Di ujung kotak alamat. Alt+T tetap jalan.'),
                settingRow.toggle('showStar', 'Bookmark', 'Bintang di kotak alamat. Ctrl+D tetap jalan.'),
                settingRow.toggle('showSplit', 'Layar terbagi', 'Dua halaman berdampingan. Ctrl+Shift+D tetap jalan.'),
                settingRow.toggle('showTools', 'Alat', 'Blokir situs, kunci, kode QR, layar terbagi, dan lainnya.'),
                settingRow.toggle('showVideo', 'Unduh video', 'Muncul di situs video yang dikenal.'),
                settingRow.toggle('showDownloads', 'Unduhan', 'Daftar berkas yang diunduh. Ctrl+J tetap jalan.'),
                settingRow.toggle('showExtensions', 'Extension', 'Hanya yang kamu sematkan di halaman Extension.'),
                settingRow.toggle('showTabList', 'Daftar tab', 'Jumlah tab di pojok kanan atas, untuk mencari dan mengelompokkan.'),
                settingRow.toggle('showMemory', 'Memori', 'Pemakaian memori saat ini. Klik untuk melepas tab lain.'),
                settingRow.toggle('showProfile', 'Profil', 'Gambar profil di samping menu. Ctrl+Shift+M tetap jalan.'),
                settingRow.toggle('showLogins', 'Ikon tiap login', 'Muncul di samping menu saat satu situs dibuka dengan beberapa login.'),
                settingRow.toggle('showName', 'Nama profil', 'Tampil di samping gambar profil.')],
            'Kotak alamat': [
                settingRow.pick('addressStyle', 'Isi kotak alamat', 'Alamat lengkap muncul lagi saat kotaknya diklik.', { sorot: 'Nama situs jelas, sisanya abu-abu', bersih: 'Bersih, hanya nama situs', penuh: 'Alamat lengkap' }),
                settingRow.pick('addressAlign', 'Letak tulisan', 'Saat kotaknya tidak sedang diketik.', { kiri: 'Rata kiri', tengah: 'Di tengah' })],
            'Bar bookmark': [
                settingRow.toggle('bookmarkBarVisible', 'Tampilkan', 'Deretan bookmark di bawah kotak alamat. Ctrl+Shift+B.'),
                settingRow.toggle('bookmarkIconsOnly', 'Ikon saja', 'Nama disembunyikan supaya muat lebih banyak.')] } },
        { id: 'beranda', name: 'Tab baru', glyph: 'picture', text: 'Latar dan isi halaman yang muncul saat membuka tab baru.', groups: {
            'Latar': [backgroundPick(), settingRow.slide('homeDim', 'Redupkan latar', 'Supaya tulisan tetap terbaca.', 0, 80, 5, (value) => `${value}%`)],
            'Isi': [
                settingRow.pick('homeLayout', 'Tata letak', 'Letak jam, pencarian, dan pintasan.', { tengah: 'Di tengah', kiri: 'Rata kiri' }),
                settingRow.pick('homeApps', 'Menu titik tiga', 'Aplikasi yang tampil duluan di pojok kanan atas.', { google: 'Aplikasi Google', pufutara: 'Ekosistem Pufutara' }),
                settingRow.toggle('homeClock', 'Jam', 'Jam besar di atas kotak pencarian.'),
                settingRow.toggle('homeClock24', 'Format 24 jam', 'Matikan untuk 1 sampai 12.'),
                settingRow.toggle('homeTitle', 'Sapaan', 'Selamat pagi, siang, sore, atau malam.'),
                settingRow.text('homeGreeting', 'Sapaan sendiri', 'Kosongkan untuk sapaan sesuai jam.', 'Semangat hari ini.'),
                settingRow.toggle('homeSites', 'Pintasan situs', 'Deretan ikon situs favorit.'),
                settingRow.toggle('homeRecent', 'Sering dibuka', 'Diambil dari riwayat di komputer ini.'),
                settingRow.toggle('homeNote', 'Catatan', 'Kotak catatan yang tersimpan sendiri.'),
                settingRow.pick('homeSearchShape', 'Bentuk pencarian', 'Sudut kotak pencarian.', { bulat: 'Bulat', sedang: 'Sedang', kotak: 'Kotak' }),
                settingRow.pick('homeIconSize', 'Ukuran pintasan', 'Besar ikon situs.', { kecil: 'Kecil', sedang: 'Sedang', besar: 'Besar' }),
                settingRow.text('homepage', 'Pakai situs lain', 'Isi alamat kalau tab baru mau langsung membuka situs tertentu.', 'https://contoh.com', address)] } },
        { id: 'pencarian', name: 'Pencarian dan saran', glyph: 'search', text: 'Mesin pencari, saran saat mengetik, dan AI.', groups: {
            'Mesin pencari': [engineManager()],
            'Saran': [
                settingRow.toggle('searchSuggest', 'Dari mesin pencari', 'Yang kamu ketik dikirim ke mesin pencari pilihanmu. Jendela privat tidak pernah mengirimnya.'),
                settingRow.pick('suggestEngine', 'Sumber saran', 'Mesin pencari buatan sendiri tidak punya saran, jadi pilih sumbernya di sini.', { '': 'Ikuti mesin pencari', ...Object.fromEntries(Object.entries(SEARCH_ENGINES).map(([id, { name }]) => [id, name])) }),
                settingRow.toggle('suggestHistory', 'Dari riwayat', 'Satu baris bisa dihapus langsung dari daftar saran, atau dengan Shift+Delete.'),
                settingRow.toggle('suggestBookmarks', 'Dari bookmark', 'Bookmark yang cocok muncul paling atas.'),
                settingRow.toggle('suggestTabs', 'Pindah ke tab', 'Tab yang sudah terbuka muncul di saran, jadi tidak dibuka dua kali.'),
                settingRow.toggle('autofill', 'Lengkapi alamat', 'Ketik "you", Enter, langsung ke YouTube kalau kamu sering membukanya.')],
            'AI dan jalan pintas': [
                glyphRow('chat', makeSettingsRow('Tombol Tanya AI', 'Dipakai di tab baru dan saat mengetik !ai.', makeSelect([...Object.entries(AI_PROVIDERS).map(([value, { name }]) => ({ value, label: name })), { value: 'custom', label: 'Alamat sendiri' }], s.aiProvider, (value) => setSetting('aiProvider', value).then(refreshActivePageView)))),
                ...(s.aiProvider === 'custom' ? [settingRow.text('customAi', 'Alamat AI', 'Tulis %s di tempat pertanyaan kalau situsnya mendukung.', 'https://contoh.com/?q=%s', (value) => (/^https?:\/\/[^\s/]+/.test(value) ? value : null))] : []),
                settingRow.toggle('bangs', 'Jalan pintas tanda seru', '!yt untuk YouTube, !ig, !w, dan ribuan lain. Kode yang tidak dikenal diteruskan ke Brave Search.')] } },
        { id: 'unduhan', name: 'Unduhan', glyph: 'down', text: 'Tempat simpan dan kecepatan unduhan.', groups: {
            '': [
                glyphRow('folder', makeSettingsRow('Folder unduhan', s.downloadDirectory || 'Folder Downloads milik Windows.', buttons(
                    settingButton('Buka', () => pufu.downloads.openFolder()),
                    settingButton('Ganti', async () => { const dir = await pufu.settings.pickFolder(); if (dir) { await setSetting('downloadDirectory', dir); refreshActivePageView(); } })))),
                settingRow.toggle('askWhereToSave', 'Tanya lokasi', 'Pilih tempat simpan setiap kali mengunduh.'),
                settingRow.pick('downloadLanes', 'Unduhan cepat', 'Berkas di atas 3 MB diambil lewat beberapa jalur sekaligus. Kalau servernya tidak mendukung, dipakai cara biasa.', { 1: 'Mati', 4: '4 jalur', 8: '8 jalur', 16: '16 jalur' }, Number)] } },
        { kind: 'Perlindungan', id: 'privasi', name: 'Privasi', glyph: 'shield', text: 'Iklan, pelacak, DNS, dan jejak penjelajahan.', groups: {
            'Iklan dan pelacak': [
                settingRow.toggle('adblockEnabled', 'Blokir iklan dan pelacak', `Menyaring alamat pengiklan dan pelacak yang dikenal. ${App.adblockCount || 0} diblokir sejak Flow dibuka.`),
                settingRow.toggle('filterLists', 'Pakai EasyList dan EasyPrivacy', 'Daftar iklan dan pelacak buatan komunitas, diperbarui sendiri tiap 4 hari dari easylist.to. Ukurannya sekitar 4 MB. Kalau dimatikan, daftar pendek bawaan Flow yang dipakai.'),
                settingRow.lines('adblockAllow', 'Situs yang boleh beriklan', 'Satu alamat per baris.'),
                settingRow.lines('adblockExtra', 'Alamat iklan tambahan', 'Ikut disaring di semua situs. Satu alamat per baris.')],
            'Situs dan jaringan': [
                settingRow.lines('blockedSites', 'Situs yang diblokir', 'Tidak bisa dibuka sama sekali. Satu alamat per baris, subdomainnya ikut.'),
                glyphRow('globe', dnsRow()),
                ...(s.dnsServer ? [glyphRow('globe', makeSettingsRow('Wajib lewat DNS ini', 'Kalau server DNS-nya mati, situs tidak bisa dibuka. Kalau dimatikan, DNS Windows dipakai sebagai cadangan.', makeSwitch(s.dnsStrict, (on) => saveDns({ dnsStrict: on }))))] : [])],
            'Jejak': [glyphRow('trash', makeSettingsRow('Hapus data penjelajahan', 'Riwayat, cache, cookie, dan data situs.', settingButton('Hapus data', clearBrowsingData, true)))] } },
        { id: 'kunci', name: 'Kunci dan fokus', glyph: 'lock', text: 'Kata sandi untuk profil dan situs, dan mode fokus untuk belajar.', groups: {
            '': [glyphRow('lock', makeSettingsRow('Kunci dan mode fokus', 'Kunci dengan kata sandi, atau tahan situs pengganggu selama belajar.', settingButton('Buka', () => openPageView('guard')))),
                glyphRow('user', makeSettingsRow('Kata sandi tersimpan', 'Lihat, impor, dan ubah sandi yang disimpan Flow.', settingButton('Buka', () => openPageView('passwords'))))] } },
        { kind: 'Lainnya', id: 'performa', name: 'Performa', glyph: 'fan', text: 'Seberapa kencang kipasnya: hemat memori, seimbang, atau tenaga penuh.', groups: {
            'Kecepatan kipas': [fanPick(refreshActivePageView)],
            'Keadaan sekarang': [memoryRow, glyphRow('cube', graphicsRow)],
            'Atur sendiri': [
                settingRow.pick('sleepMinutes', 'Tidurkan tab', 'Tab yang lama tidak dibuka berhenti memakai prosesor. Yang bersuara, sedang mengunggah, atau boleh memberi kabar tetap jalan.', { 0: 'Jangan', 1: 'Setelah 1 menit', 5: 'Setelah 5 menit', 15: 'Setelah 15 menit', 30: 'Setelah 30 menit', 60: 'Setelah 1 jam' }, Number),
                settingRow.toggle('sleepMinimized', 'Tidurkan saat diminimalkan', 'Tab yang terakhir kamu lihat ikut tidur selama jendelanya diminimalkan.'),
                settingRow.pick('memoryLimit', 'Batas memori', 'Kalau terlewati, tab yang paling lama tidak dilihat dilepas dan dimuat lagi saat dibuka. Tab yang disematkan, bersuara, atau sedang diisi aman.', { 0: 'Tanpa batas', 512: '512 MB', 768: '768 MB', 1024: '1 GB', 1536: '1,5 GB', 2048: '2 GB', 3072: '3 GB', 4096: '4 GB' }, Number),
                settingRow.toggle('saveMemory', 'Hemat memori kartu grafis', 'Matikan kalau gulir terasa berat di layar 4K. Game 3D tetap memakai kartu grafis. Berlaku setelah dibuka ulang.'),
                settingRow.toggle('useGpu', 'Akselerasi perangkat keras', 'Matikan kalau video buram atau situs tampil rusak. Game 3D jadi berat. Berlaku setelah dibuka ulang.'),
                settingRow.toggle('saveDisk', 'Kurangi tulisan ke SSD', 'Cache situs hanya di memori dan hilang saat Flow ditutup, jadi situs yang pernah dibuka bisa lebih lama dimuat. Berlaku setelah dibuka ulang.'),
                settingRow.toggle('stopAutoplay', 'Tahan putar otomatis', 'Video dan suara menunggu sampai halamannya kamu klik. Berlaku setelah dibuka ulang.'),
                settingRow.lines('keepAwake', 'Situs yang tidak pernah tidur', 'Satu alamat per baris. Untuk musik, chat, atau halaman yang harus tetap jalan.')] } },
        { id: 'agen', name: 'Agen AI', glyph: 'bolt', text: 'Biarkan aplikasi AI menjelajah lewat Flow, bukan Chrome. Mati sampai kamu menyalakannya.', groups: agentRows() }
    ];
}

let settingsAt = 'utama';
/** Buka pengaturan langsung di satu bagian. */
function openSettingsAt(id) {
    settingsAt = id;
    openPageView('settings');
    if (activePage === 'settings') refreshActivePageView();
}

function renderSettingsPage(body) {
    const sections = settingSections();
    const page = document.createElement('div');
    page.className = 'settings-page';
    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Bagian pengaturan');
    const list = document.createElement('div');
    const find = Object.assign(document.createElement('input'), { type: 'search', className: 'text-input', placeholder: 'Cari pengaturan', spellcheck: false });
    find.setAttribute('aria-label', 'Cari pengaturan');
    const empty = Object.assign(document.createElement('p'), { className: 'page-lead', textContent: 'Tidak ada pengaturan yang cocok. Coba kata lain, misalnya "tab" atau "iklan".', hidden: true });

    const parts = sections.map(({ kind, id, name, glyph: sign, text, groups }) => {
        const part = document.createElement('section');
        const head = document.createElement('header');
        head.className = 'settings-head';
        head.innerHTML = `<i>${glyph(sign, 24)}</i><div><h2></h2><p></p></div>`;
        head.querySelector('h2').textContent = name;
        head.querySelector('p').textContent = text;
        part.append(head);
        Object.entries(groups).forEach(([title, rows]) => {
            rows.filter((row) => row.matches('.settings-row:not(.memory-now)')).forEach((row) => iconRow(row.dataset.glyph || sign, row));
            const card = document.createElement('div');
            card.className = 'card';
            card.append(...rows);
            if (title) part.append(sectionTitle(title));
            part.append(card);
        });
        const link = Object.assign(document.createElement('button'), { type: 'button', innerHTML: glyph(sign) });
        link.append(name);
        link.addEventListener('click', () => { find.value = ''; settingsAt = id; show(); body.scrollTop = 0; moveIn(part); });
        if (kind) nav.append(sectionTitle(kind));
        nav.append(link);
        list.append(part);
        return { id, name, part, link };
    });

    const show = () => {
        const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        let any = false;
        parts.forEach(({ id, name, part, link }) => {
            let shown = false;
            part.querySelectorAll('.card').forEach((card) => {
                const title = card.previousElementSibling.classList.contains('section-title') ? card.previousElementSibling : null;
                const rows = [...card.children];
                rows.forEach((row) => {
                    const text = `${name} ${title?.textContent || ''} ${row.textContent} ${row.getAttribute('aria-label') || ''}`.toLowerCase();
                    row.style.display = words.every((word) => text.includes(word)) ? '' : 'none';
                });
                const visible = rows.some((row) => row.style.display !== 'none');
                card.style.display = visible ? '' : 'none';
                if (title) title.style.display = card.style.display;
                shown ||= visible;
            });
            const current = !words.length && id === settingsAt;
            part.hidden = words.length ? !shown : !current;
            any ||= !part.hidden;
            if (current) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
        });
        empty.hidden = any;
    };
    find.addEventListener('input', show);
    // Punya halamannya sendiri, tapi orang mencarinya di sini.
    [['Extension', 'puzzle', 'extensions'], ['Pintasan keyboard', 'keys', 'shortcuts'], ['Tentang Flow', 'info', 'about']].forEach(([name, sign, target]) => {
        const link = Object.assign(document.createElement('button'), { type: 'button', innerHTML: glyph(sign) });
        link.append(name);
        link.addEventListener('click', () => openPageView(target));
        nav.append(link);
    });
    nav.prepend(find);
    list.append(empty);
    page.append(nav, list);
    body.append(page);
    show();
}
