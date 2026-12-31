/* Flow Browser - kotak alamat, info situs, dan tombol Alat */

const icon = (paths, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
    lock: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    open: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.900 4.900 7 7M17 17l2.100 2.100M2 12h3M19 12h3M4.900 19.100 7 17M17 7l2.100-2.100"/>',
    next: '<path d="m9 6 6 6-6 6"/>', back: '<path d="m15 6-6 6 6 6"/>', out: '<path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
    block: '<circle cx="12" cy="12" r="9"/><path d="m5.700 5.700 12.600 12.600"/>', video: '<rect x="3" y="3" width="18" height="12" rx="2"/><path d="M12 7v13M8.500 16.500 12 20l3.500-3.500"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h3M21 18v3"/>',
    shot: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', read: '<path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/>',
    translate: '<path d="M4 6h9M8.500 4v2M11 6c-1 4-4 7-7 8M6 9c1 2.500 3 4 5.500 5M13 20l4-9 4 9M14.500 17h5"/>', pip: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="5" rx="1"/>',
    split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>', link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
    focus: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', puzzle: '<path d="M9 5.500a2.250 2.250 0 1 1 4.500 0V7H17a1.500 1.500 0 0 1 1.500 1.500V12h.750a2.250 2.250 0 1 1 0 4.500h-.750V20a1.500 1.500 0 0 1-1.500 1.500h-3.250V20a2.250 2.250 0 1 0-4.500 0v1.500H5.500A1.500 1.500 0 0 1 4 20V8.500A1.500 1.500 0 0 1 5.500 7H9z"/>'
};

/* ---------------- Kotak alamat ---------------- */

let looseCerts = new Set(pufu.config.certs || []);

/** pufutara, aman, komputer, jaringan, terbuka (http biasa), sertifikat, atau '' untuk beranda. */
function securityOf(url) {
    if (pageOf(url)) return 'pufutara';
    if (!isHttp(url)) return '';
    if (url.startsWith('https:')) return looseCerts.has(new URL(url).hostname) ? 'sertifikat' : 'aman';
    return localKind(url) || 'terbuka';
}

const SECURITY = {
    pufutara: { chip: 'Flow', title: 'Halaman Flow', text: 'Ini bagian dari browsernya, bukan situs web. Isinya ada di komputermu.' },
    aman: { title: 'Koneksi aman', text: 'Yang kamu kirim ke situs ini, seperti kata sandi, dienkripsi di perjalanan. Ini tidak menjamin pemilik situsnya jujur.' },
    komputer: { chip: 'Komputer ini', title: 'Server di komputer ini', text: 'Halaman ini datang dari komputermu sendiri dan tidak lewat internet. Isi kata sandi hanya kalau kamu tahu program yang menjalankannya.' },
    jaringan: { chip: 'Jaringan lokal', password: 'Jaringan lokal, jangan isi sandi penting', title: 'Koneksi jaringan lokal, tidak dienkripsi', text: 'Orang lain di Wi-Fi yang sama bisa membaca yang kamu ketik. Jangan isi kata sandi yang kamu pakai di tempat lain.' },
    terbuka: { chip: 'Tidak aman', password: 'Tidak aman, jangan isi sandi', title: 'Koneksi tidak aman', text: 'Situs ini tidak mengenkripsi data. Kata sandi atau nomor kartu yang kamu kirim bisa dibaca orang lain.' },
    sertifikat: { chip: 'Tidak aman', password: 'Tidak aman, jangan isi sandi', title: 'Sertifikat tidak dikenal', text: 'Kamu memilih tetap membuka situs ini walau sertifikatnya tidak bisa diverifikasi. Bisa jadi yang menjawab bukan situs aslinya.' }
};

function updateSecurityIndicator(url) {
    const kind = securityOf(url);
    const button = $('site-info-btn');
    const { chip = '', password, title } = SECURITY[kind] || {};
    const warned = activeWebview()?.dataset.password === 'true' && password;
    button.classList.toggle('hidden', !kind);
    button.classList.toggle('warning', ['terbuka', 'sertifikat'].includes(kind) || Boolean(warned));
    button.title = title || '';
    $('site-chip').textContent = warned || chip;
}

/** Alamat dibaca dari nama situsnya: nama situs jelas, sisanya abu-abu, atau hanya nama situsnya. */
function renderAddress() {
    const input = $('url-input');
    const view = $('url-view');
    const style = App.settings?.addressStyle;
    const url = input.value;
    const page = pageOf(url);
    const styled = style !== 'penuh' && (page || isHttp(url)) && url === currentUrl();
    view.parentElement.classList.toggle('styled', Boolean(styled));
    view.replaceChildren();
    if (!styled) return;
    if (page) { view.append('flow://', Object.assign(document.createElement('b'), { textContent: url.slice(7) })); return; }
    const { host, pathname, search, hash } = new URL(url);
    const rest = `${pathname}${search}${hash}`;
    view.append(Object.assign(document.createElement('b'), { textContent: host.replace(/^www\./, '') }));
    if (style !== 'bersih' && rest !== '/') view.append(decodeSafe(rest));
}

/** %20 dan sejenisnya dibuat terbaca, kecuali kalau alamatnya rusak. */
function decodeSafe(text) {
    try { return decodeURI(text); } catch (error) { return text; }
}

/* ---------------- Info situs ---------------- */

function panelHead(title, onBack) {
    const head = document.createElement('div');
    head.className = 'panel-head';
    if (onBack) head.append(Object.assign(toolButton('Kembali', onBack), { innerHTML: icon(ICONS.back) }));
    head.append(Object.assign(document.createElement('h2'), { textContent: title }), Object.assign(toolButton('Tutup', closeExtensionPanels), { innerHTML: icon(ICONS.close) }));
    return head;
}

const panelText = (text) => Object.assign(document.createElement('p'), { textContent: text });
/** Alamat halaman yang sedang dilihat, termasuk yang tertutup layar kunci atau layar error. */
const currentUrl = () => (!activeWebview()?.page && tabScreens.get(App.activeId)?.url) || safeUrl(activeWebview());

function openPanel(id, ...content) {
    if ($(id).classList.contains('hidden')) {
        closeExtensionPanels();
        closeFindBar();
        toggleDownloadPanel(false);
        closeToolbarMenu();
    }
    $(id).replaceChildren(...content);
    $(id).classList.remove('hidden');
}

const SITE_STATE = { pufutara: 'biasa', aman: 'baik', komputer: 'biasa', jaringan: 'awas', terbuka: 'bahaya', sertifikat: 'bahaya' };

/** Keadaan sambungan ditulis langsung, bukan disembunyikan di balik menu. */
function siteState(kind) {
    const { title, text } = SECURITY[kind];
    const box = Object.assign(document.createElement('div'), { className: 'site-state' });
    box.dataset.state = SITE_STATE[kind];
    box.append(Object.assign(document.createElement('strong'), { textContent: title }));
    if (kind !== 'aman') box.append(panelText(text));
    return box;
}

const NEXT_PERMISSION = { ask: 'allow', allow: 'deny', deny: 'ask' };
const PERMISSION_STATE = { ask: 'Tanya dulu', allow: 'Diizinkan', deny: 'Ditolak' };

/** Baris izin. Sekali klik berpindah: tanya dulu, diizinkan, ditolak. */
function permissionTiles(origin, saved, names) {
    const grid = Object.assign(document.createElement('div'), { className: 'permit-grid' });
    names.forEach((name) => {
        const [label, svg] = SITE_PERMISSIONS[name];
        const key = `${origin}|${name}`;
        const tile = Object.assign(document.createElement('button'), { type: 'button', innerHTML: `${icon(svg, 16)}<b></b><small></small>` });
        const paint = (value) => {
            tile.dataset.value = value;
            tile.querySelector('b').textContent = label;
            tile.querySelector('small').textContent = PERMISSION_STATE[value];
            tile.setAttribute('aria-label', `${label}: ${PERMISSION_STATE[value]}. Klik untuk mengganti.`);
        };
        paint(saved[key] || 'ask');
        tile.addEventListener('click', async () => {
            const value = NEXT_PERMISSION[tile.dataset.value];
            paint(value);
            await pufu.site.permit(key, value);
        });
        grid.append(tile);
    });
    return grid;
}

function siteLine(label, ...controls) {
    const line = Object.assign(document.createElement('div'), { className: 'site-line' });
    line.append(Object.assign(document.createElement('span'), { textContent: label }), ...controls);
    return line;
}

function zoomStepper() {
    const value = Object.assign(document.createElement('output'), { textContent: `${Math.round(currentZoom() * 100)}%` });
    const step = (label, name, run) => {
        const button = settingButton(label, () => { run(); value.textContent = `${Math.round(currentZoom() * 100)}%`; });
        button.setAttribute('aria-label', name);
        return button;
    };
    const box = Object.assign(document.createElement('div'), { className: 'stepper' });
    box.append(step('−', 'Perkecil', () => zoomBy(-0.1)), value, step('+', 'Perbesar', () => zoomBy(0.1)));
    return box;
}

/** Nomor login tab ini. Nomor lain membuka situs yang sama di tab sebelahnya. */
function loginPicker() {
    const box = Object.assign(document.createElement('div'), { className: 'stepper' });
    box.append(...allLogins().map((slot) => {
        const button = settingButton(String(loginMark(slot || 1)), () => { closeExtensionPanels(); openLogin(App.activeId, slot); });
        const own = slot === activeWebview().login;
        button.disabled = own;
        button.setAttribute('aria-pressed', String(own));
        button.title = button.ariaLabel = loginName(slot);
        return button;
    }));
    return box;
}

async function openSitePanel() {
    const url = currentUrl();
    const kind = securityOf(url);
    if (!kind) return;
    if (kind === 'pufutara') {
        $('site-panel').style.left = `${document.querySelector('.search-wrapper').getBoundingClientRect().left}px`;
        openPanel('site-panel', panelHead('Flow'), siteState(kind));
        return;
    }
    const [host, origin, covered] = [hostOf(url), originOf(url), tabScreens.has(App.activeId)];
    const [saved, cookies] = await Promise.all([App.isPrivate ? {} : pufu.site.permissions(), covered ? null : pufu.site.cookies(App.activeId)]);
    if (currentUrl() !== url) return;
    const count = cookies?.names?.length || 0;
    const clear = settingButton('Hapus', () => clearSite(url));
    clear.disabled = covered;
    clear.title = 'Hapus cookie dan data yang disimpan situs ini';
    const all = settingButton('Semua setelan situs ini', () => { closeExtensionPanels(); siteOrigin = origin; openPageView('site'); });
    all.classList.add('site-all');
    $('site-panel').style.left = `${document.querySelector('.search-wrapper').getBoundingClientRect().left}px`;
    openPanel('site-panel', panelHead(host.replace(/^www\./, '')), siteState(kind),
        ...(App.isPrivate ? [] : [permissionTiles(origin, saved, ['camera', 'microphone', 'geolocation', 'notifications'])]),
        siteLine('Blokir iklan di sini', makeSwitch(App.settings.adblockEnabled && !siteIn('adblockAllow', host), (on) => {
            if (on && !App.settings.adblockEnabled) App.settings.adblockEnabled = true;
            toggleSiteIn('adblockAllow', host, !on).then(() => { if (!covered) activeWebview().reload(); });
        })),
        siteLine('Zoom', zoomStepper()),
        ...(canSwitchLogin(activeWebview()) ? [siteLine('Login di tab ini', loginPicker())] : []),
        siteLine(covered ? 'Cookie' : count ? `${count} cookie tersimpan` : 'Tidak ada cookie', clear),
        all);
}

async function clearSite(url) {
    const ok = await openDialog({ title: `Hapus data ${hostOf(url)}?`, message: 'Kamu akan keluar dari akun di situs ini, dan data yang disimpannya di komputer ini hilang.', okText: 'Hapus', danger: true });
    if (ok !== true) return;
    await pufu.site.clear(App.activeId);
    activeWebview().reload();
    toast('Data situs dihapus.');
}

/* ---------------- Halaman setelan situs ---------------- */

let siteOrigin = '';
const SITE_PERMISSIONS = {
    camera: ['Kamera', '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 11 6-3v8l-6-3"/>'],
    microphone: ['Mikrofon', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'],
    geolocation: ['Lokasi', '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.500"/>'],
    notifications: ['Notifikasi', '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>'],
    'clipboard-read': ['Papan klip', '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 11h6M9 15h4"/>'],
    'multiple-downloads': ['Banyak unduhan', '<path d="M8 3v9M5 9l3 3 3-3M16 7v9M13 13l3 3 3-3M4 21h16"/>'],
    'file-access': ['Ubah berkas', '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>'],
    'window-management': ['Atur jendela', '<rect x="3" y="4" width="13" height="10" rx="1"/><path d="M8 18h12V9"/>'],
    'local-fonts': ['Daftar huruf', '<path d="M5 19 11 5h2l6 14M8 14h8"/>'],
    midi: ['Alat MIDI', '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M8 5v8M12 5v8M16 5v8"/>'],
    sensors: ['Sensor gerak', '<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M4 8v8M20 8v8"/>']
};

/** Tambah atau lepas satu situs dari daftar di pengaturan. */
function toggleSiteIn(key, host, on) {
    const site = siteName(host);
    const list = (App.settings[key] || []).filter((item) => siteName(item) !== site);
    return setSetting(key, on ? [...list, site] : list);
}
const siteIn = (key, host) => (App.settings[key] || []).some((item) => siteName(item) === siteName(host));

async function lockSite(host) {
    if (App.isGuest) { toast('Mode tamu tidak punya kunci situs.'); return; }
    if (!lockState.exists) { openPageView('guard'); toast('Buat dulu kata sandi kuncinya, lalu kunci situs ini.'); return; }
    const site = siteName(host);
    await pufu.lock.configure({ sites: [...lockState.sites, site] }, '');
    toast(`${site} terkunci. Buka dengan kata sandi kunci.`);
}

async function renderSitePage(body) {
    const saved = await pufu.site.permissions();
    if (activePage !== 'site') return;
    body.replaceChildren();
    const host = hostOf(siteOrigin);
    const locked = lockState.sites.includes(siteName(host));
    const known = [...new Set([siteOrigin, ...Object.keys(saved).map((key) => key.split('|')[0]), ...(App.settings.blockedSites || []).map((site) => `https://${site}`)])].filter(Boolean);

    const page = Object.assign(document.createElement('div'), { className: 'site-page' });
    const list = Object.assign(document.createElement('nav'), { className: 'site-list' });
    list.setAttribute('aria-label', 'Situs yang diatur');
    known.forEach((origin) => {
        const [name, rules] = [hostOf(origin), Object.keys(saved).filter((key) => key.startsWith(`${origin}|`)).length];
        const item = Object.assign(document.createElement('button'), { type: 'button', innerHTML: '<b></b><small></small>' });
        item.querySelector('b').textContent = name.replace(/^www\./, '');
        item.querySelector('small').textContent = siteIn('blockedSites', name) ? 'Diblokir' : rules ? `${rules} izin diatur` : 'Belum diatur';
        item.setAttribute('aria-current', String(origin === siteOrigin));
        item.addEventListener('click', () => { siteOrigin = origin; refreshActivePageView(); });
        list.append(item);
    });

    const main = document.createElement('div');
    const card = Object.assign(document.createElement('div'), { className: 'card' });
    card.append(
        makeSettingsRow('Blokir situs ini', 'Tidak bisa dibuka sampai blokirnya dilepas.', makeSwitch(siteIn('blockedSites', host), (on) => toggleSiteIn('blockedSites', host, on).then(refreshActivePageView))),
        makeSettingsRow('Kunci dengan kata sandi', locked ? 'Lepas lewat halaman Kunci dan fokus.' : 'Kata sandi kunci diminta sebelum situs terbuka.', settingButton(locked ? 'Atur' : 'Kunci', () => (locked ? openPageView('guard') : lockSite(host).then(() => activePage === 'site' && refreshActivePageView())))),
        makeSettingsRow('Jangan pernah tidurkan', 'Tabnya tetap jalan di latar, untuk musik, chat, atau halaman yang lama.', makeSwitch(siteIn('keepAwake', host), (on) => toggleSiteIn('keepAwake', host, on))),
        makeSettingsRow('Boleh beriklan', 'Pemblokir iklan dimatikan khusus di situs ini.', makeSwitch(siteIn('adblockAllow', host), (on) => toggleSiteIn('adblockAllow', host, on))));
    main.append(Object.assign(document.createElement('h2'), { textContent: host.replace(/^www\./, '') }));
    if (!App.isPrivate) main.append(permissionTiles(siteOrigin, saved, Object.keys(SITE_PERMISSIONS)), Object.assign(panelText('Klik sebuah izin untuk menggantinya: tanya dulu, diizinkan, atau ditolak.'), { className: 'permit-note' }));
    main.append(card);
    page.append(list, main);
    body.append(page);
}

/* ---------------- Tombol Alat ---------------- */

const TRACKERS = /^(utm_\w+|fbclid|gclid|dclid|msclkid|igshid?|mc_[ce]id|_gl|ref_src|ref_url|twclid|ttclid|yclid)$/i;
/** Tautan tanpa penanda pelacak. */
function cleanLink(url) {
    const parsed = new URL(url);
    [...parsed.searchParams.keys()].filter((key) => TRACKERS.test(key) || (key === 'si' && /(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/.test(parsed.hostname))).forEach((key) => parsed.searchParams.delete(key));
    return parsed.href;
}

async function copyCleanLink() {
    const url = currentUrl();
    if (!isHttp(url)) return;
    await pufu.page.copyText(cleanLink(url));
    toast('Tautan disalin tanpa penanda pelacak.');
}

function toggleBlockSite() {
    const url = currentUrl();
    if (!isHttp(url)) return;
    const on = !siteIn('blockedSites', hostOf(url));
    toggleSiteIn('blockedSites', hostOf(url), on);
    toast(on ? `${siteName(hostOf(url))} diblokir.` : `${siteName(hostOf(url))} bisa dibuka lagi.`);
}

function openToolsPanel() {
    const url = currentUrl();
    const site = isHttp(url);
    const covered = tabScreens.has(App.activeId);
    const blocked = site && siteIn('blockedSites', hostOf(url));
    const page = site && !covered;
    const group = (title, ...items) => {
        const box = document.createElement('section');
        const grid = Object.assign(document.createElement('div'), { className: 'tool-grid' });
        items.forEach(([svg, label, enabled, run, command]) => {
            const button = Object.assign(document.createElement('button'), { type: 'button', innerHTML: `<i>${icon(svg, 18)}</i>`, disabled: !enabled, onclick: () => { closeExtensionPanels(); run(); } });
            const text = document.createElement('span');
            const keys = command && keysOf(command);
            text.append(label, ...(keys ? [Object.assign(document.createElement('small'), { textContent: keys })] : []));
            button.append(text);
            grid.append(button);
        });
        box.append(Object.assign(document.createElement('h3'), { textContent: title }), grid);
        return box;
    };
    const head = panelHead(site ? siteName(hostOf(url)) || hostOf(url) : 'Alat');
    if (keysOf('tools')) head.querySelector('h2').after(Object.assign(document.createElement('kbd'), { textContent: keysOf('tools') }));
    openPanel('tools-panel', head,
        group('Halaman ini',
            [ICONS.translate, activeWebview()?.translated ? 'Tampilkan teks asli' : 'Terjemahkan', page, () => handleContextMenuCommand({ command: 'translate' }), 'translate'],
            [ICONS.read, 'Mode baca', page, openReader, 'reader'],
            [ICONS.shot, 'Tangkap layar', page, takeScreenshot, 'screenshot'],
            [ICONS.split, splitShown() ? 'Akhiri layar terbagi' : 'Layar terbagi', true, toggleSplit, 'split']),
        group('Video dan tautan',
            [ICONS.video, 'Unduh video', true, () => openClipPanel(url), 'clip'],
            [ICONS.pip, 'Video mengambang', page, togglePictureInPicture, 'pip'],
            [ICONS.link, 'Salin tautan bersih', site, copyCleanLink, 'copy-clean'],
            [ICONS.qr, 'Buat kode QR', true, () => openQrPanel(site ? cleanLink(url) : ''), 'qr']),
        group('Atur situs dan fokus',
            [ICONS.block, blocked ? 'Buka blokir situs' : 'Blokir situs ini', site, toggleBlockSite],
            [ICONS.lock, 'Kunci situs ini', site, () => lockSite(hostOf(url))],
            [ICONS.focus, 'Mode fokus', true, () => openPageView('guard')],
            [ICONS.puzzle, 'Extension', !App.isPrivate, () => openExtensionPanel()]),
        ...(App.settings.showTools === false ? [] : [Object.assign(settingButton('Sembunyikan tombol Alat', hideTools), { className: 'menu-item tool-hide' })]));
}

function hideTools() {
    closeExtensionPanels();
    setSetting('showTools', false);
    toast('Tombol Alat disembunyikan. Alatnya tetap ada di menu titik tiga, dan tombolnya bisa dimunculkan lagi di Pengaturan.', 6000);
}

/* ---------------- Kode QR ---------------- */

function openQrPanel(text) {
    const input = Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', value: text, placeholder: 'Tautan atau tulisan', spellcheck: false, maxLength: 1000 });
    input.setAttribute('aria-label', 'Isi kode QR');
    const canvas = Object.assign(document.createElement('canvas'), { className: 'qr-code', width: 640, height: 640 });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Kode QR');
    const copy = settingButton('Salin gambar', () => canvas.toBlob(async (blob) => {
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Gambar kode QR disalin.'); } catch (error) { toast('Gambar tidak bisa disalin.'); }
    }));
    const draw = async () => {
        const code = input.value.trim() && await pufu.tools.qr(input.value.trim());
        const brush = canvas.getContext('2d');
        brush.setTransform(1, 0, 0, 1, 0, 0);
        brush.fillStyle = '#fff';
        brush.fillRect(0, 0, 640, 640);
        copy.disabled = !code;
        if (!code) return;
        // Tepi putih 4 titik dan ukuran titik bulat, supaya mudah dibaca kamera.
        const dot = Math.floor(640 / (code.size + 8));
        const edge = Math.floor((640 - dot * code.size) / 2);
        brush.setTransform(dot, 0, 0, dot, edge, edge);
        brush.fillStyle = '#000';
        brush.fill(new Path2D(code.path));
    };
    input.addEventListener('input', draw);
    openPanel('tools-panel', panelHead('Kode QR', openToolsPanel), canvas, input, copy);
    draw();
    if (!text) input.focus();
}

/* ---------------- Terjemahan di tempat ---------------- */

/**
 * Berjalan di dalam halaman.
 * 'next': tunggu sampai ada teks di dekat layar yang belum diterjemahkan, lalu kembalikan per kalimat utuh.
 * 'put': pasang hasilnya. 'asli': kembalikan semuanya dan berhenti menunggu.
 */
function pageTexts(command, data) {
    if (command !== 'next' && !window.pufuTexts) return 0;
    const watched = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] };
    const store = window.pufuTexts ||= { done: new Map(), groups: [], roots: new WeakSet(), wake: null, timer: 0 };
    if (command === 'asli') {
        window.pufuTexts = null;
        store.watch?.disconnect();
        removeEventListener('scroll', store.stir, true);
        document.removeEventListener('visibilitychange', store.stir);
        store.done.forEach(({ old, now }, node) => { if (node.data === now) node.data = old; });
        store.wake?.();
        return store.done.size;
    }
    if (command === 'put') {
        data.forEach(({ id, texts }) => store.groups[id]?.forEach(({ node, sent }, index) => {
            const text = texts[index];
            if (text === null || node.data !== sent) return;
            const [before, after] = [sent.match(/^\s*/)[0] || text.match(/^\s*/)[0], sent.match(/\s*$/)[0] || text.match(/\s*$/)[0]];
            const past = store.done.get(node);
            node.data = before + text.trim() + (text.trim() ? after : '');
            store.done.set(node, { old: past && past.now === sent ? past.old : sent, now: node.data, times: (past?.times || 0) + 1 });
        }));
        return store.done.size;
    }

    const SKIP = 'script, style, noscript, template, pre, textarea, select, svg, math, [contenteditable]:not([contenteditable=false]), [translate=no], .notranslate, [class*=material-icons], [class*=material-symbols]';
    const collect = () => {
        const blocks = new Map();
        const blockOf = (el) => {
            if (!blocks.has(el)) blocks.set(el, el.parentElement && ['inline', 'contents'].includes(getComputedStyle(el).display) ? blockOf(el.parentElement) : el);
            return blocks.get(el);
        };
        const groups = [];
        let last = null;
        const walk = (root) => {
            if (!store.roots.has(root)) { store.roots.add(root); store.watch.observe(root, watched); }
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (node) => (node.nodeType === 1 && node.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
            while (walker.nextNode()) {
                const node = walker.currentNode;
                if (node.nodeType === 1) {
                    if (node.tagName === 'BR') last = null;
                    if (node.shadowRoot) { walk(node.shadowRoot); last = null; }
                } else if (node.parentElement && node.data.trim()) {
                    const block = blockOf(node.parentElement);
                    if (last?.block !== block || last.size > 3500) groups.push(last = { block, nodes: [], size: 0 });
                    last.nodes.push(node);
                    last.size += node.data.length;
                }
            }
        };
        walk(document.body);
        const fresh = (node) => {
            const past = store.done.get(node);
            // Situs yang terus mengubah teksnya (hitungan waktu) hanya diikuti tiga kali.
            return /\p{L}{2}/u.test(node.data) && !node.parentElement.closest('code, kbd, samp') && (!past || (past.now !== node.data && past.times < 3));
        };
        return groups.filter(({ nodes }) => nodes.some(fresh)).map((group) => {
            const box = group.block.getBoundingClientRect();
            return { ...group, far: box.width && box.height ? Math.max(0, box.top - innerHeight, -box.bottom) : Infinity };
        }).filter(({ far, nodes }) => far < innerHeight * 1.5 && nodes.some((node) => node.parentElement.getClientRects().length)).sort((a, b) => a.far - b.far).slice(0, 300).map(({ block, nodes }) => {
            const id = store.groups.push(nodes.map((node) => ({ node, sent: node.data }))) - 1;
            return { id, parts: nodes.map((node) => {
                const past = store.done.get(node);
                const parent = node.parentElement;
                const fixed = Boolean(parent.closest('code, kbd, samp'));
                return { text: past?.now === node.data ? past.old : node.data, fixed, weight: fixed ? 5 : parent.closest('a') ? 3 : parent === block ? 1 : 2 };
            }) };
        });
    };
    if (!store.watch) {
        store.stir = () => { if (!store.timer) store.timer = setTimeout(() => { store.timer = 0; store.wake?.(); }, 350); };
        store.watch = new MutationObserver(store.stir);
        addEventListener('scroll', store.stir, { capture: true, passive: true });
        document.addEventListener('visibilitychange', store.stir);
    }
    return new Promise((resolve) => {
        store.wake = () => {
            const groups = store !== window.pufuTexts ? null : document.hidden ? [] : collect();
            if (groups?.length === 0 && !data) return;
            store.wake = null;
            resolve(groups);
        };
        store.wake();
    });
}

/** Satu kalimat jadi satu kiriman; tiap potongannya (tautan, huruf tebal) diberi nomor supaya bisa dikembalikan ke tempatnya. */
const sentenceHtml = ({ parts }) => {
    const safe = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return parts.length === 1 ? safe(parts[0].text) : parts.map(({ text }, index) => `<a i=${index}>${safe(text)}</a>`).join('');
};

/**
 * Bagi hasil terjemahan ke potongan aslinya. Bahasa lain mengubah urutan kata, jadi potongan yang urutannya masih sama
 * dijadikan patokan (tautan didahulukan) dan sisanya menempel ke patokan sebelumnya. Kalimatnya selalu terbaca urut.
 */
function splitSentence({ parts }, html) {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    if (parts.length === 1) return [body.textContent];
    const chunks = [];
    let lead = '';
    body.childNodes.forEach((node) => {
        const index = node.nodeType === 1 ? Number(node.getAttribute('i') ?? NaN) : NaN;
        if (parts[index]) { chunks.push({ index, text: lead + node.textContent }); lead = ''; }
        else if (chunks.length) chunks.at(-1).text += node.textContent;
        else lead += node.textContent;
    });
    const best = chunks.map(({ index }) => ({ score: parts[index].weight, from: -1 }));
    chunks.forEach((chunk, i) => { for (let j = 0; j < i; j += 1) if (chunks[j].index <= chunk.index && best[j].score + parts[chunk.index].weight > best[i].score) best[i] = { score: best[j].score + parts[chunk.index].weight, from: j }; });
    const keep = new Set();
    for (let i = best.reduce((top, item, at) => (top < 0 || item.score > best[top].score ? at : top), -1); i >= 0; i = best[i].from) keep.add(i);
    const texts = parts.map(({ fixed }) => (fixed ? null : ''));
    let [spot, held] = [-1, ''];
    chunks.forEach(({ index, text }, i) => {
        if (keep.has(i)) spot = index;
        if (parts[index].fixed) { held += text.match(/\s*$/)[0]; return; }
        if (spot < 0 || parts[spot].fixed) held += text;
        else { texts[spot] += held + text; held = ''; }
    });
    const end = texts.findLastIndex((text) => text !== null);
    if (held.trim() && end >= 0) texts[end] += held;
    return texts;
}

const runInPage = (webview, command, data) => webview.executeJavaScript(`(${pageTexts})(${JSON.stringify(command)}, ${JSON.stringify(data ?? null)})`);

/** Terjemahkan sampai dimatikan: yang terlihat dulu, lalu yang muncul saat digulir. `onFirst` dipanggil setelah gelombang pertama. */
async function keepTranslating(webview, onFirst) {
    const mine = webview.translated = { host: hostOf(safeUrl(webview)) };
    updateTranslateButton(webview);
    const on = () => webview.translated === mine;
    for (let first = true; on(); first = false) {
        const groups = await runInPage(webview, 'next', first);
        if (!groups || !on()) return;
        const batches = [];
        let size = Infinity;
        groups.forEach((group) => {
            const html = sentenceHtml(group);
            if (size + html.length > 3000) { batches.push([]); size = 0; }
            batches.at(-1).push({ group, html });
            size += html.length;
        });
        let changed = !groups.length;
        await Promise.all([0, 1, 2].map(async () => {
            for (let batch; on() && (batch = batches.shift());) {
                const send = () => pufu.tools.translate(batch.map(({ html }) => html));
                let words = await send();
                for (const wait of [900, 2500]) if (!words && on()) { await new Promise((resolve) => setTimeout(resolve, wait)); words = await send(); }
                if (!words) throw new Error('layanan');
                if (!on()) return;
                changed ||= words.some((word, index) => word !== batch[index].html);
                await runInPage(webview, 'put', batch.map(({ group }, index) => ({ id: group.id, texts: splitSentence(group, words[index]) })));
            }
        }));
        if (first && on()) onFirst?.(changed);
    }
}

/** Kode milik Google Translate. */
const TRANSLATE_LANGUAGES = { id: 'Bahasa Indonesia', en: 'English', ms: 'Bahasa Melayu', jw: 'Basa Jawa', su: 'Basa Sunda', ar: 'العربية', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', ja: '日本語', ko: '한국어', es: 'Español', fr: 'Français', de: 'Deutsch', pt: 'Português', it: 'Italiano', nl: 'Nederlands', ru: 'Русский', tr: 'Türkçe', vi: 'Tiếng Việt', th: 'ไทย', hi: 'हिन्दी', tl: 'Filipino' };
const translateTo = () => App.settings?.translateTo || pufu.config.look.language;

function stopTranslating(webview) {
    webview.translated = null; updateTranslateButton(webview);
    return runInPage(webview, 'asli').catch(() => 0);
}

async function translatePage() {
    const webview = activeWebview();
    if (!isHttp(safeUrl(webview)) || tabScreens.has(App.activeId)) { toast('Buka dulu halaman yang mau diterjemahkan.'); return; }
    if (webview.translated) { await stopTranslating(webview); toast('Teks asli dikembalikan.'); return; }
    toast('Menerjemahkan. Teks halaman ini dikirim ke Google Translate.', 4000);
    let done = false;
    await new Promise((ready) => {
        keepTranslating(webview, (changed) => {
            done = true;
            if (changed) toast('Halaman diterjemahkan, termasuk halaman lain di situs ini. Alt+T untuk kembali ke aslinya.', 5000);
            else { stopTranslating(webview); toast(`Halaman ini sudah berbahasa ${TRANSLATE_LANGUAGES[translateTo()]}.`); }
            ready();
        }).catch((error) => {
            // Halaman yang berpindah di tengah jalan dilanjutkan oleh resumeTranslating.
            if (error.message === 'layanan') { webview.translated = null; updateTranslateButton(webview); toast('Penerjemah tidak menjawab. Coba lagi nanti.'); }
            else if (!done && webview.dataset.loading !== 'true') { webview.translated = null; updateTranslateButton(webview); toast('Halaman ini tidak bisa diterjemahkan.'); }
        }).finally(ready);
    });
}

/** Halaman berikutnya di situs yang sama ikut diterjemahkan; pindah situs berarti berhenti. */
async function resumeTranslating(webview) {
    if (!webview.translated) return;
    if (hostOf(safeUrl(webview)) !== webview.translated.host) { webview.translated = null; updateTranslateButton(webview); return; }
    // Diminta sebelum halaman ini selesai dimuat: putaran yang itu sudah jalan, jangan digusur.
    if (await webview.executeJavaScript('Boolean(window.pufuTexts)').catch(() => false) || !webview.translated) return;
    keepTranslating(webview).catch((error) => {
        if (error.message === 'layanan') { webview.translated = null; updateTranslateButton(webview); toast('Penerjemah tidak menjawab. Coba lagi nanti.'); }
    });
}

/* ---------------- Tunjuk video di halaman ---------------- */

/** Berjalan di dalam halaman: sorot video di bawah kursor, lalu kembalikan tautannya saat diklik. */
function pickVideo() {
    window.pufuPickStop?.();
    const link = /\/(p|reels?|shorts|video|videos|status|clip|clips)\/[\w-]|[?&]v=[\w-]{6}|youtu\.be\/\w|fb\.watch\/\w|vimeo\.com\/\d/;
    const box = document.createElement('div');
    box.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #fff;outline:3px solid #111;border-radius:10px;display:none';
    document.documentElement.append(box);
    const resolve = (x, y) => {
        const stack = document.elementsFromPoint(x, y);
        const video = stack.find((el) => el.matches('video, iframe'));
        const direct = stack.map((el) => el.closest('a[href]')).find((a) => a && link.test(a.href));
        if (direct) return { el: direct, url: direct.href };
        for (let el = video || stack[0], up = 0; el && el !== document.body && up < 14; el = el.parentElement, up++) {
            const found = [...el.querySelectorAll('a[href]')].find((a) => link.test(a.href));
            // Leluhur yang memuat banyak video tidak bisa menentukan yang mana.
            if (el.querySelectorAll('video').length > 1) break;
            if (found && (video || el.matches('article, li, [role=article]'))) return { el: video || el, url: found.href };
        }
        if (!video) return null;
        const source = video.currentSrc || video.src || '';
        return { el: video, url: /^https?:/.test(source) ? source : location.href };
    };
    return new Promise((done) => {
        let hit = null;
        const move = (event) => {
            hit = resolve(event.clientX, event.clientY);
            box.style.display = hit ? 'block' : 'none';
            if (!hit) return;
            const { left, top, width, height } = hit.el.getBoundingClientRect();
            Object.assign(box.style, { left: `${left - 3}px`, top: `${top - 3}px`, width: `${width}px`, height: `${height}px` });
        };
        const hold = (event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.type !== 'click') return;
            move(event);
            if (hit) finish(hit.url);
        };
        const key = (event) => { if (event.key === 'Escape') finish(''); };
        const presses = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
        const finish = (url) => {
            removeEventListener('mousemove', move, true);
            removeEventListener('keydown', key, true);
            presses.forEach((name) => removeEventListener(name, hold, true));
            box.remove();
            window.pufuPickStop = null;
            done(url);
        };
        window.pufuPickStop = () => finish('');
        addEventListener('mousemove', move, true);
        addEventListener('keydown', key, true);
        presses.forEach((name) => addEventListener(name, hold, true));
    });
}

async function startVideoPicker() {
    const webview = activeWebview();
    if (!isHttp(safeUrl(webview)) || tabScreens.has(App.activeId)) { toast('Buka dulu halaman yang ada videonya.'); return; }
    closeExtensionPanels();
    webview.send('focus');
    toast('Klik video yang mau diunduh. Esc untuk batal.', 5000);
    const url = await webview.executeJavaScript(`(${pickVideo})()`).catch(() => '');
    if (isHttp(url)) openClipPanel(url);
}

document.addEventListener('DOMContentLoaded', () => {
    const toggle = (panel, open) => () => ($(panel).classList.contains('hidden') ? open() : closeExtensionPanels());
    $('site-info-btn').addEventListener('click', toggle('site-panel', openSitePanel));
    $('tools-btn').addEventListener('click', toggle('tools-panel', openToolsPanel));
    ['memory-btn', 'menu-memory-btn'].forEach((id) => $(id).addEventListener('click', freeMemory));
    $('url-input').addEventListener('blur', renderAddress);
    $('url-input').addEventListener('focus', renderAddress);
    pufu.on.certsChanged((list) => { looseCerts = new Set(list); });
});
