/* Flow Browser - extension, skrip pengguna, dan panel keduanya di toolbar */

const EXTENSION_PERMISSIONS = {
    tabs: 'Melihat alamat dan judul semua tab', history: 'Membaca dan mengubah riwayat', bookmarks: 'Membaca dan mengubah bookmark',
    downloads: 'Mengatur unduhan', cookies: 'Membaca dan mengubah cookie', clipboardRead: 'Membaca papan klip', clipboardWrite: 'Mengisi papan klip',
    webRequest: 'Melihat lalu lintas jaringan', webRequestBlocking: 'Menahan atau mengubah lalu lintas jaringan', declarativeNetRequest: 'Memblokir alamat tertentu',
    declarativeNetRequestWithHostAccess: 'Memblokir atau mengubah permintaan situs', scripting: 'Menjalankan kode di halaman', userScripts: 'Menjalankan skrip buatan pengguna',
    geolocation: 'Mengetahui lokasimu', notifications: 'Mengirim notifikasi', nativeMessaging: 'Berbicara dengan program di komputermu', proxy: 'Mengatur proxy internet',
    management: 'Mengelola extension lain', privacy: 'Mengubah setelan privasi', debugger: 'Mengendalikan halaman lewat alat pengembang', webNavigation: 'Melihat perpindahan halaman',
    desktopCapture: 'Merekam layar', tabCapture: 'Merekam isi tab', identity: 'Meminta login akun', contextMenus: 'Menambah menu klik kanan', activeTab: 'Membaca tab saat kamu mengkliknya', storage: 'Menyimpan data'
};
const PIN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M9 3h6l-1 7 4 4H6l4-4zM12 14v7"/></svg>';

function extensionAccess({ access, sites }) {
    if (sites?.length) return `Hanya di ${sites.join(', ')}`;
    if (access.all) return 'Membaca dan mengubah semua situs';
    if (access.sites.length) return `Membaca dan mengubah ${access.sites.slice(0, 4).map((site) => site.replace(/^[^/]*:\/\/(\*\.)?/, '').replace(/\/.*$/, '')).join(', ')}${access.sites.length > 4 ? ` dan ${access.sites.length - 4} lainnya` : ''}`;
    return 'Tidak membaca situs mana pun';
}
const permissionList = ({ access }) => access.permissions.map((name) => EXTENSION_PERMISSIONS[name]).filter(Boolean);

async function handleInstallResult(result) {
    if (!result || result.canceled) return false;
    if (result.error) { toast(result.error, 6000); return false; }
    const item = (await pufu.extensions.list()).find(({ id }) => id === result.id);
    if (!item) return false;
    // Extension baru aktif setelah izinnya disetujui.
    const ok = await openDialog({ title: `Aktifkan ${item.name}?`, message: ['Extension ini bisa:', extensionAccess(item), ...permissionList(item)].join('\n'), okText: 'Aktifkan', cancelText: 'Jangan pasang' });
    if (ok !== true) { await pufu.extensions.remove(item.id); return false; }
    await pufu.extensions.setEnabled(item.id, true);
    toast(item.access.permissions.includes('userScripts')
        ? 'Terpasang, tetapi mesin WebView2 tidak menyediakan izin skrip untuk extension. Pasang skripnya lewat bagian Skrip pengguna.'
        : `${item.name} terpasang. Pakai dari tombol Alat, Extension, atau sematkan di toolbar.`, 7000);
    return true;
}

async function installFromStore() {
    const url = await openDialog({ title: 'Pasang dari Chrome Web Store', message: 'Tempel tautan halaman extension di Chrome Web Store.', input: true, placeholder: 'https://chromewebstore.google.com/detail/...', okText: 'Pasang' });
    if (typeof url !== 'string' || !url.trim()) return false;
    toast('Mengunduh extension.');
    return handleInstallResult(await pufu.extensions.installStore(url.trim()));
}

async function limitSites(item) {
    const text = await openDialog({ title: `Situs untuk ${item.name}`, message: 'Tulis situs yang boleh dibaca, pisahkan dengan koma. Kosongkan untuk kembali ke izin aslinya.', input: true, defaultValue: item.sites.join(', '), placeholder: 'youtube.com, github.com', okText: 'Simpan' });
    if (typeof text !== 'string') return;
    const sites = text.split(/[\s,]+/).map((site) => site.replace(/^https?:\/\//, '').replace(/^(www\.|\*\.)/, '').replace(/\/.*$/, '').toLowerCase()).filter(Boolean);
    const bad = sites.find((site) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site));
    if (bad) { toast(`"${bad}" bukan alamat situs, jadi tidak ada yang diubah.`); return; }
    await pufu.extensions.setSites(item.id, sites);
    toast('Izin situs disimpan. Muat ulang tab untuk menerapkan.');
}

/* ---------------- Skrip pengguna ---------------- */

async function confirmScript(found, id = '') {
    if (found.error) { toast(found.error, 6000); return false; }
    const { meta } = found;
    const old = id || (await pufu.scripts.list()).find((item) => item.name === meta.name && item.source === found.url)?.id || '';
    const grants = meta.grant.join(' ');
    const lines = [
        `Berjalan di: ${[...meta.match, ...meta.include].slice(0, 6).join(', ') || 'tidak ada situs'}`,
        ...(/xmlhttpRequest/i.test(grants) ? [`Menghubungi: ${meta.connect.join(', ') || 'situs yang sedang dibuka, selain itu bertanya dulu'}`] : []),
        ...(/setValue/.test(grants) ? ['Menyimpan data di komputer ini'] : []),
        'Skrip bisa membaca dan mengubah halaman di situs itu, termasuk yang kamu ketik. Pasang hanya dari pembuat yang kamu percaya.'
    ];
    const ok = await openDialog({ title: `${old ? 'Perbarui' : 'Pasang'} skrip ${meta.name}?`, message: lines.join('\n'), okText: old ? 'Perbarui' : 'Pasang' });
    if (ok !== true) return false;
    const result = await pufu.scripts.put(old, found.code, found.libraries, found.url || '');
    if (result.error) { toast(result.error); return false; }
    toast(`${result.name} terpasang. Muat ulang tab untuk menjalankannya.`);
    return true;
}

async function offerScript(url) {
    if (App.isPrivate) { toast('Skrip dipasang dari jendela biasa, karena jendela privat tidak menjalankannya.'); return; }
    toast('Membaca skrip.');
    confirmScript(await pufu.scripts.fetch(url, null));
}

const SCRIPT_TEMPLATE = `// ==UserScript==
// @name         Skrip baru
// @match        https://contoh.com/*
// @grant        none
// ==/UserScript==

document.body.style.background = 'lightyellow';
`;

async function editScript(body, item) {
    const code = item ? await pufu.scripts.code(item.id) : SCRIPT_TEMPLATE;
    const wrap = document.createElement('div');
    const area = Object.assign(document.createElement('textarea'), { className: 'text-input script-editor', value: code, spellcheck: false });
    area.setAttribute('aria-label', 'Isi skrip');
    const row = document.createElement('div');
    row.className = 'screen-actions';
    row.append(screenButton('Simpan', async () => {
        if (await confirmScript({ ...(await pufu.scripts.fetch('', area.value)), url: item?.source || '' }, item?.id)) refreshActivePageView();
    }, true), screenButton('Batal', refreshActivePageView));
    wrap.className = 'page-narrow';
    wrap.append(sectionTitle(item ? item.name : 'Skrip baru'), area, row);
    body.replaceChildren(wrap);
    area.focus();
}

/* ---------------- Halaman ---------------- */

async function renderExtensionsPage(body, actions) {
    actions.append(
        screenButton('Buka Web Store', () => createTab('https://chromewebstore.google.com/'), true),
        screenButton('Dari tautan', installFromStore),
        screenButton('Dari .crx', async () => handleInstallResult(await pufu.extensions.installCrx())),
        screenButton('Dari folder', async () => handleInstallResult(await pufu.extensions.installFolder()))
    );
    const [items, scripts] = await Promise.all([pufu.extensions.list(), pufu.scripts.list()]);
    if (activePage !== 'extensions') return;

    body.replaceChildren();
    const wrap = narrowWrap(body);
    wrap.append(Object.assign(document.createElement('p'), { className: 'page-lead', textContent: 'Extension Chrome jalan di Flow, kecuali yang butuh fitur milik Google Chrome seperti sinkronisasi akun. Extension dan skrip tidak jalan di jendela privat.' }));

    if (!items.length) wrap.append(makeEmptyState('Belum ada extension. Buka Web Store, salin tautan halaman extension-nya, lalu pilih Dari tautan.'));
    items.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'card ext-card';
        const row = makeListRow({
            faviconUrl: `ikon-extension/${item.id}`,
            title: item.name + (item.version ? ` ${item.version}` : ''),
            sub: item.error || extensionAccess(item),
            actions: [
                ...(item.enabled && item.options && item.runtimeId ? [{ label: 'Opsi', onClick: () => createTab(`chrome-extension://${item.runtimeId}/${item.options.replace(/^\//, '')}`) }] : []),
                { label: 'Hapus', danger: true, onClick: async () => {
                    const ok = await openDialog({ title: `Hapus ${item.name}?`, message: 'Berkas extension ini dihapus dari Flow.', okText: 'Hapus', danger: true });
                    if (ok === true) { await pufu.extensions.remove(item.id); toast('Extension dihapus. Muat ulang tab.'); }
                } }
            ]
        });
        row.querySelector('.row-sub').classList.toggle('ext-error', Boolean(item.error));
        const toggle = makeSwitch(item.enabled, async (checked) => {
            await pufu.extensions.setEnabled(item.id, checked);
            if (!checked) toast('Muat ulang tab untuk menerapkan.');
        });
        toggle.setAttribute('aria-label', `Aktifkan ${item.name}`);
        row.insertBefore(toggle, row.lastChild);
        card.append(row, makeSettingsRow('Sematkan di toolbar', item.popup || item.side ? 'Kalau tidak, tetap bisa dibuka dari tombol Alat, Extension.' : 'Extension ini tidak punya jendela kecil, jadi jalan sendiri.', makeSwitch(item.pinned, (checked) => pinExtension(item.id, checked))));
        if (item.access.all || item.sites.length) card.append(makeSettingsRow('Izin situs', item.sites.length ? `Hanya di ${item.sites.join(', ')}` : 'Semua situs', settingButton('Atur situs', () => limitSites(item))));
        const list = permissionList(item);
        if (list.length) card.append(makeSettingsRow('Izin lain', list.join('. ') + '.', document.createElement('span')));
        if (item.access.permissions.includes('userScripts')) card.append(makeSettingsRow('Skrip di extension ini tidak jalan', 'Mesin WebView2 tidak memberi izin itu ke extension. Pasang skripnya di Skrip pengguna, di bawah.', document.createElement('span')));
        wrap.append(card);
    });

    wrap.append(sectionTitle('Skrip pengguna'));
    wrap.append(Object.assign(document.createElement('p'), { className: 'page-lead', textContent: 'Skrip .user.js dari Greasy Fork dan sejenisnya, format yang sama dengan Tampermonkey. Klik tombol pasang di situsnya, dan Flow menawarkan untuk memasangnya.' }));
    const tools = document.createElement('div');
    tools.className = 'screen-actions script-tools';
    tools.append(screenButton('Cari di Greasy Fork', () => createTab('https://greasyfork.org/id/scripts')), screenButton('Tulis skrip', () => editScript(body, null)));
    wrap.append(tools);
    if (!scripts.length) return;
    const card = document.createElement('div');
    card.className = 'card';
    scripts.forEach((item) => {
        const row = makeListRow({
            faviconUrl: '', title: item.name + (item.version ? ` ${item.version}` : ''),
            sub: [...item.match, ...item.include].slice(0, 3).join(', ') + (item.allowed.length ? `. Boleh menghubungi ${item.allowed.join(', ')}` : ''),
            actions: [
                ...(item.allowed.length ? [{ label: 'Cabut izin', onClick: async () => { await pufu.scripts.forget(item.id); toast('Izin situs tambahan dicabut.'); } }] : []),
                ...(/^https?:/.test(item.source) ? [{ label: 'Perbarui', onClick: () => offerScript(item.source) }] : []),
                { label: 'Ubah', onClick: () => editScript(body, item) },
                { label: 'Hapus', danger: true, onClick: async () => {
                    const ok = await openDialog({ title: `Hapus skrip ${item.name}?`, message: 'Skrip dan data yang disimpannya dihapus.', okText: 'Hapus', danger: true });
                    if (ok === true) await pufu.scripts.remove(item.id);
                } }
            ]
        });
        const toggle = makeSwitch(item.enabled, (checked) => pufu.scripts.setEnabled(item.id, checked));
        toggle.setAttribute('aria-label', `Aktifkan ${item.name}`);
        row.insertBefore(toggle, row.lastChild);
        card.append(row);
    });
    wrap.append(card);
}

/* ---------------- Toolbar ---------------- */

function extensionIcon(item) {
    const icon = Object.assign(new Image(), { src: `ikon-extension/${item.id}`, alt: '' });
    icon.addEventListener('error', () => icon.replaceWith(Object.assign(document.createElement('b'), { textContent: item.name[0] })));
    return icon;
}

function toolButton(label, onClick) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'tool-btn', title: label });
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    return button;
}

/** Popup kalau ada, selain itu panel samping. Popup menempel di bawah ikonnya, atau tombol Alat kalau tidak disematkan. */
function useExtension(item) {
    if (!item.popup) return toggleSide(item.id);
    const anchor = [document.querySelector(`#ext-bar [data-id="${item.id}"]`), $('tools-btn'), $('toolbar-menu-btn')].find((button) => button?.offsetParent);
    const box = anchor.getBoundingClientRect();
    return pufu.extensions.popup(item.id, safeUrl(activeWebview()), Math.round(box.right * devicePixelRatio), Math.round(box.bottom * devicePixelRatio));
}

function hideExtensionIcons() {
    closeExtensionPanels();
    setSetting('showExtensions', false);
    toast('Ikon extension disembunyikan. Extension tetap jalan, dan ikonnya bisa dimunculkan lagi di Pengaturan.', 5000);
}

function pinExtension(id, pinned) {
    if (pinned && App.settings.showExtensions === false) setSetting('showExtensions', true);
    return pufu.extensions.setPinned(id, pinned);
}

/** Pola alamat milik extension, misalnya https://*.contoh.com/*. */
function matchesPattern(pattern, url) {
    if (pattern === '<all_urls>') return true;
    const [, scheme, host, path] = pattern.match(/^(\*|https?):\/\/([^/]+)(\/.*)$/) || [];
    const at = new URL(url);
    if (!scheme || (scheme !== '*' && `${scheme}:` !== at.protocol)) return false;
    const name = host.replace(/^\*\./, '');
    return (host === '*' || at.hostname === name || (host.startsWith('*.') && at.hostname.endsWith(`.${name}`)))
        && new RegExp(`^${path.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(at.pathname + at.search);
}

/** Skrip extension hanya masuk ke halaman yang dimuat sesudahnya, jadi halaman yang sudah terbuka dimuat ulang. Yang sedang diisi dibiarkan. */
async function reloadFor(extension) {
    const item = (await pufu.extensions.list()).find(({ id }) => id === extension);
    if (!item?.matches.length || App.isPrivate) return;
    const everywhere = item.matches.some((pattern) => /^<all_urls>$|:\/\/\*\//.test(pattern));
    let held = 0;
    for (const id of allTabIds()) {
        const { webview } = tabEntry(id) || {};
        const url = webview ? safeUrl(webview) : '';
        // Extension untuk semua situs cukup di tab yang sedang dilihat, supaya puluhan tab tidak dimuat bersamaan.
        if (!isHttp(url) || webview.wind || webview.login || !webview.pufuState.made || tabScreens.has(id) || (everywhere && id !== App.activeId) || !item.matches.some((pattern) => matchesPattern(pattern, url))) continue;
        const draft = webview.pufuState.playing || await Promise.race([webview.executeJavaScript(`(${hasDraft})()`).catch(() => true), new Promise((done) => setTimeout(done, 1500, true))]);
        if (draft) held++; else webview.reload();
    }
    if (held) toast(`Muat ulang tab yang sedang dipakai supaya ${item.name} jalan di sana.`, 6000);
}

const extensionEntries = (item) => [
    ['Buka', () => useExtension(item)],
    ['Mulai ulang', () => { pufu.extensions.restart(item.id); toast(`${item.name} dimulai ulang.`); }],
    ['Matikan', () => { pufu.extensions.setEnabled(item.id, false); toast(`${item.name} dimatikan. Nyalakan lagi dari tombol Alat, Extension.`); }], null,
    ['Lepas dari toolbar', () => { pufu.extensions.setPinned(item.id, false); toast(`${item.name} dilepas dari toolbar. Buka lagi dari tombol Alat, Extension.`); }],
    ['Kelola extension', () => openPageView('extensions')]
];

async function refreshExtensionBar() {
    if (App.isPrivate) return;
    const items = await pufu.extensions.list();
    const pinned = items.filter((item) => item.enabled && item.pinned && (item.popup || item.side) && item.runtimeId).map((item) => {
        const button = toolButton(item.name, () => useExtension(item));
        button.dataset.id = item.id;
        button.append(extensionIcon(item));
        button.addEventListener('contextmenu', (event) => { event.preventDefault(); event.stopPropagation(); pufu.page.contextMenu({ entries: extensionEntries(item) }); });
        return button;
    });
    $('ext-bar').replaceChildren(...pinned);
    if (!$('ext-panel').classList.contains('hidden')) openExtensionPanel(items);
}

async function openExtensionPanel(known) {
    const items = known || await pufu.extensions.list();
    openPanel('ext-panel', Object.assign(document.createElement('h2'), { textContent: 'Extension' }), ...items.map((item) => {
        const row = document.createElement('div');
        row.className = 'ext-row';
        const open = document.createElement('button');
        open.type = 'button';
        open.disabled = !(item.enabled && (item.popup || item.side) && item.runtimeId);
        open.append(extensionIcon(item), Object.assign(document.createElement('span'), { textContent: item.name }));
        open.addEventListener('click', () => { closeExtensionPanels(); useExtension(item); });
        const pin = toolButton(item.pinned ? `Lepas ${item.name} dari toolbar` : `Sematkan ${item.name} di toolbar`, () => pinExtension(item.id, !item.pinned));
        pin.innerHTML = PIN;
        pin.setAttribute('aria-pressed', String(item.pinned));
        pin.disabled = !item.popup && !item.side;
        const power = makeSwitch(item.enabled, (checked) => { pufu.extensions.setEnabled(item.id, checked); if (!checked) toast('Muat ulang tab untuk menerapkan.'); });
        power.setAttribute('aria-label', `Aktifkan ${item.name}`);
        row.append(open);
        if (item.popup && item.side) row.append(Object.assign(toolButton(`Panel samping ${item.name}`, () => { closeExtensionPanels(); toggleSide(item.id); }), { innerHTML: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>', 16), disabled: !item.enabled }));
        row.append(pin, power);
        return row;
    }), Object.assign(settingButton('Kelola extension', () => { closeExtensionPanels(); openPageView('extensions'); }), { className: 'menu-item' }),
        ...(App.settings.showExtensions === false ? [] : [Object.assign(settingButton('Sembunyikan ikon extension', hideExtensionIcons), { className: 'menu-item' })]));
}

function closeExtensionPanels() {
    ['ext-panel', 'clip-panel', 'tools-panel', 'site-panel', 'tabs-panel', 'bookmark-panel'].forEach((id) => $(id).classList.add('hidden'));
}

/* ---------------- Unduh video ---------------- */

function clipButton(label, note, onClick) {
    const button = Object.assign(settingButton('', onClick), { className: '', innerHTML: icon('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', 16) });
    button.prepend(Object.assign(document.createElement('strong'), { textContent: label }), Object.assign(document.createElement('small'), { textContent: note }));
    return button;
}

const CLIP_HOSTS = /(^|\.)(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|x\.com|twitter\.com|facebook\.com|fb\.watch|vimeo\.com|reddit\.com|dailymotion\.com|twitch\.tv|soundcloud\.com|bilibili\.com|pinterest\.com|threads\.net|threads\.com)$/;
const CLIP_KINDS = [['1080', '1080p', 'Paling jelas'], ['720', '720p', 'Pas untuk laptop'], ['480', '480p', 'Hemat kuota'], ['audio', 'Suara', 'Tanpa gambar']];

function updateClipButton(url) {
    let host = '';
    let path = '';
    try { ({ hostname: host, pathname: path } = new URL(url)); } catch (error) { /* tab kosong */ }
    $('clip-btn').classList.toggle('hidden', !CLIP_HOSTS.test(host) || path === '/');
}

/** Gambar sampul video, hanya dari situs yang memang sedang dibuka. Jendela privat tidak memintanya. */
async function clipPicture(url) {
    const webview = activeWebview();
    if (App.isPrivate || !webview || webview.wind || url !== safeUrl(webview)) return '';
    const { hostname, pathname, searchParams } = new URL(url);
    if (/(^|\.)youtube\.com$/.test(hostname)) {
        const id = searchParams.get('v') || /^\/shorts\/([\w-]+)/.exec(pathname)?.[1];
        return /^[\w-]{11}$/.test(id || '') ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '';
    }
    const found = await webview.executeJavaScript("document.querySelector('meta[property=\"og:image\"]')?.content || ''").catch(() => '');
    return isHttp(found) ? found : '';
}

async function openClipPanel(url) {
    const ready = await pufu.clip.ready();
    const link = Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', value: isHttp(url) ? url : '', placeholder: 'Tautan video', spellcheck: false });
    link.setAttribute('aria-label', 'Tautan video');
    const card = document.createElement('div');
    card.className = 'clip-card';
    let painted = '';
    const paint = async () => {
        const now = toAddress(link.value.trim()) || '';
        painted = now;
        const webview = activeWebview();
        card.innerHTML = `<div>${glyph('play', 34)}</div><span><strong></strong><small></small></span>`;
        card.querySelector('strong').textContent = !now ? 'Tempel tautan videonya di bawah' : now === safeUrl(webview) ? tabTitle(App.activeId) : prettyUrl(now);
        card.querySelector('small').textContent = isHttp(now) ? siteName(hostOf(now)) || hostOf(now) : '';
        const picture = isHttp(now) ? await clipPicture(now) : '';
        if (!picture || painted !== now) return;
        const image = Object.assign(new Image(), { alt: '', referrerPolicy: 'no-referrer' });
        image.onload = () => { if (painted === now) card.firstChild.append(image); };
        image.src = picture;
    };
    link.addEventListener('input', paint);
    paint();
    const kinds = document.createElement('div');
    kinds.className = 'clip-kinds';
    CLIP_KINDS.forEach(([kind, label, note]) => kinds.append(clipButton(label, note, async () => {
        const target = toAddress(link.value.trim());
        if (!target) { toast('Isi tautan videonya dulu.'); link.focus(); return; }
        if (!await pufu.clip.ready()) {
            const ok = await openDialog({ title: 'Unduh alat yt-dlp?', message: 'Flow memakai yt-dlp, program sumber terbuka, untuk mengambil video. Ukurannya sekitar 23 MB, diunduh sekali dari github.com/yt-dlp dan isinya dicek sebelum dipakai. Setelah itu diperbarui sendiri.', okText: 'Unduh alatnya' });
            if (ok !== true) return;
        }
        const result = await pufu.clip.start(target, kind);
        if (result.error) { toast(result.error); return; }
        closeExtensionPanels();
        toggleDownloadPanel(true);
    })));
    const pick = Object.assign(settingButton('Tunjuk video di halaman', startVideoPicker), { className: 'menu-item pick-video' });
    pick.insertAdjacentHTML('afterbegin', icon('<path d="M5 3l14 8-6 2-2 6z"/>', 16));
    openPanel('clip-panel', panelHead('Unduh video'), card, link, kinds, pick,
        Object.assign(document.createElement('p'), { textContent: `Unduh hanya yang boleh kamu simpan. Sebagian situs, termasuk YouTube, melarangnya di aturan mereka.${ready ? '' : ' Pemakaian pertama mengunduh alat 23 MB.'}` }));
    if (!link.value) link.focus();
}

document.addEventListener('DOMContentLoaded', () => {
    refreshExtensionBar();
    $('clip-btn').addEventListener('click', () => { if ($('clip-panel').classList.contains('hidden')) openClipPanel(safeUrl(activeWebview())); else closeExtensionPanels(); });
    document.addEventListener('mousedown', (event) => {
        if (!event.target.closest('#ext-panel, #clip-panel, #tools-panel, #site-panel, #tabs-panel, #bookmark-panel, .bm-folder, #tab-list-btn, .tab-group, #clip-btn, #tools-btn, #site-info-btn, .dialog-overlay')) closeExtensionPanels();
    });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeExtensionPanels(); });
    pufu.on.extensionLive(reloadFor);
    pufu.on.extensionsChanged(() => {
        refreshExtensionBar();
        if (activePage === 'extensions' && !document.querySelector('.script-editor')) refreshActivePageView();
    });
});
