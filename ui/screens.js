/* Flow Browser - layar error tab, palet perintah, mode baca, pintasan, pengelola tab, tentang */

/* ------------------------------------------------------------------ */
/* Layar error per tab                                                 */
/* ------------------------------------------------------------------ */

const tabScreens = new Map();
let stopOrbitGame = null;

const SCREEN_COPY = {
    offline: { title: 'Tidak ada internet', text: () => 'Periksa Wi-Fi atau kabel jaringan. Halaman dimuat ulang sendiri begitu koneksi kembali.' },
    dns: { title: 'Alamat ini tidak ditemukan', text: (host) => `Tidak ada situs di ${host}. Periksa ejaannya, atau cari namanya.`, search: true },
    refused: { title: 'Situs menolak tersambung', text: (host) => `${host} ada, tapi tidak menerima sambungan. Coba lagi beberapa saat lagi.` },
    timeout: { title: 'Situs terlalu lama menjawab', text: (host) => `${host} tidak merespons. Situsnya mungkin sedang ramai, atau koneksimu lambat.` },
    cert: { title: 'Koneksi ke situs ini tidak aman', text: (host) => `Sertifikat ${host} tidak bisa diverifikasi. Sandi atau data yang kamu kirim bisa dibaca orang lain.` },
    blocked: { title: 'Halaman ini diblokir', text: (host) => `Pemblokir iklan menahan ${host}. Matikan di Pengaturan kalau kamu memang ingin membukanya.` },
    missing: { title: 'Halaman ini tidak ada', text: (host) => `Mungkin alamatnya salah ketik, atau ${host} sudah memindahkan halamannya.`, archive: true },
    server: { title: 'Situs sedang bermasalah', text: (host) => `Server ${host} gagal memproses permintaan. Masalahnya bukan di komputermu.`, archive: true },
    denied: { title: 'Kamu tidak punya akses', text: (host) => `${host} tidak mengizinkan halaman ini dibuka. Mungkin kamu perlu masuk dulu.`, photo: 'blocked' },
    crash: { title: 'Halaman ini berhenti', text: () => 'Prosesnya kehabisan memori atau mengalami gangguan. Tab lain tidak terpengaruh.' },
    site: { title: 'Situs ini terkunci', text: (host) => `Masukkan kata sandi kunci untuk membuka ${host}.` },
    focus: { title: 'Nanti dulu, kamu sedang fokus', text: (host) => `${host} ditahan sampai ${clockOf(lockState.focus?.until || Date.now())}.` },
    block: { title: 'Kamu memblokir situs ini', text: (host) => `${host} tidak dibuka karena ada di daftar blokirmu.`, photo: 'blocked' },
    generic: { title: 'Halaman tidak bisa dibuka', text: (host) => `Sambungan ke ${host} terputus sebelum halaman selesai dimuat.` }
};

function screenKindFor(code) {
    if (code === -106) return 'offline';
    if (code === -105 || code === -137) return navigator.onLine ? 'dns' : 'offline';
    if (code === -7 || code === -118) return 'timeout';
    if ([-100, -101, -102, -104, -109].includes(code)) return 'refused';
    if (code <= -200 && code > -300) return 'cert';
    if (code === -20) return 'blocked';
    if (code === 404 || code === 410) return 'missing';
    if (code === 401 || code === 403) return 'denied';
    if (code >= 500) return 'server';
    return 'generic';
}

function setTabScreen(id, screen) {
    tabScreens.set(id, screen);
    const title = !$(id)?.page && tabElement(id)?.querySelector('span');
    if (title) title.textContent = SCREEN_COPY[screen.kind].title;
    if (id === App.activeId) {
        renderTabScreen();
        updateOmnibox(currentUrl());
    }
    syncPanes();
}

function clearTabScreen(id) {
    if (!tabScreens.delete(id)) return;
    if (id === App.activeId) renderTabScreen();
    syncPanes();
}

function screenButton(label, onClick, primary) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn${primary ? ' primary' : ''}`;
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
}

function gamePolaroid() {
    const figure = document.createElement('figure');
    figure.className = 'polaroid game';
    const photo = document.createElement('div');
    photo.className = 'photo';
    const caption = document.createElement('figcaption');
    caption.textContent = 'spasi atau klik untuk balik arah';
    figure.append(photo, caption);
    stopOrbitGame = mountOrbitGame(photo);
    return figure;
}

// Webview yang prosesnya mati tidak bisa dipakai lagi, jadi tab diganti webview baru di posisi yang sama.
function replaceTab(id, url) {
    const old = tabElement(id);
    const next = createTab(url || HOME_PAGE, { pinned: old.classList.contains('pinned'), slot: $(id).login });
    old.before(tabElement(next));
    if (split) split.ids = split.ids.map((other) => (other === id ? next : other));
    syncPanes();
    closeTab(id, { silent: true });
}

function renderTabScreen() {
    const root = $('tab-screen');
    if (stopOrbitGame) {
        stopOrbitGame();
        stopOrbitGame = null;
    }
    root.replaceChildren();

    const id = App.activeId;
    const screen = tabScreens.get(id);
    root.classList.toggle('hidden', !screen);
    if (!screen) return;

    const copy = SCREEN_COPY[screen.kind];
    const webview = $(id);
    const host = hostOf(screen.url) || 'situs ini';
    const retry = () => {
        if (screen.kind === 'missing' || screen.kind === 'server' || screen.kind === 'denied') clearTabScreen(id);
        loadInto(webview, screen.url);
    };

    const text = document.createElement('div');
    text.className = 'screen-copy';
    const title = document.createElement('h1');
    title.textContent = copy.title;
    const lead = document.createElement('p');
    lead.textContent = copy.text(host);

    if (GUARD_SCREENS.includes(screen.kind)) {
        text.append(title, lead, ...guardScreenBody(id, screen));
        root.append(text, makePolaroid(copy.photo || screen.kind));
        return;
    }

    const actions = document.createElement('div');
    actions.className = 'screen-actions';
    if (screen.kind === 'cert') {
        actions.append(
            screenButton('Kembali ke aman', () => (canGoBack(webview) ? goBack() : loadInto(webview, HOME_PAGE)), true),
            screenButton('Tetap lanjutkan', async () => {
                if (await pufu.certificates.allow(screen.url)) loadInto(webview, screen.url);
                else toast('Sertifikat tidak bisa diizinkan. Muat ulang halamannya dulu.');
            })
        );
    } else {
        actions.append(screenButton(screen.kind === 'crash' ? 'Muat ulang' : 'Coba lagi', retry, true));
        if (copy.search) actions.append(screenButton('Cari namanya', () => loadInto(webview, searchUrl(host.replace(/^www\./, '')))));
        if (copy.archive) actions.append(screenButton('Cari versi arsip', () => loadInto(webview, `https://web.archive.org/web/${screen.url}`)));
        if (screen.kind === 'blocked') actions.append(screenButton('Buka pengaturan', () => openPageView('settings')));
        actions.append(screenButton('Ke beranda', () => loadInto(webview, HOME_PAGE)));
    }

    const detail = document.createElement('p');
    detail.className = 'screen-detail';
    detail.textContent = screen.detail || '';

    text.append(title, lead, actions, detail);
    root.append(text, screen.kind === 'offline' ? gamePolaroid() : makePolaroid(copy.photo || screen.kind));
}

window.addEventListener('online', () => {
    for (const [id, screen] of tabScreens) {
        if (screen.kind === 'offline') loadInto($(id), screen.url);
    }
});

/* ------------------------------------------------------------------ */
/* Palet perintah                                                      */
/* ------------------------------------------------------------------ */

const COMMANDS = [
    { group: 'Tab dan jendela', items: [
        ['new-tab', 'Tab baru', 'Ctrl+T'],
        ['wind-tab', 'Tab Angin, privat dan hilang sendiri', 'Ctrl+Shift+K'],
        ['other-login', 'Buka situs ini dengan login lain', ''],
        ['close-tab', 'Tutup tab', 'Ctrl+W'],
        ['reopen-tab', 'Buka lagi tab yang ditutup', 'Ctrl+Shift+T'],
        ['tab-list', 'Daftar tab', ''],
        ['close-twins', 'Tutup tab kembar', ''],
        ['group-sites', 'Grupkan tab per situs', ''],
        ['next-tab', 'Tab berikutnya', 'Ctrl+Tab'],
        ['prev-tab', 'Tab sebelumnya', 'Ctrl+Shift+Tab'],
        ['new-window', 'Jendela baru', 'Ctrl+N'],
        ['new-private-window', 'Jendela privat', 'Ctrl+Shift+N'],
        ['split', 'Layar terbagi', 'Ctrl+Shift+D'],
        ['detach', 'Lepas tab ke jendela baru', ''],
        ['return', 'Kembalikan tab ke jendela utama', ''],
        ['free-memory', 'Lepas tab lain dari memori', ''],
        ['tasks', 'Pengelola tab', 'Shift+Esc'],
        ['profiles', 'Ganti profil', 'Ctrl+Shift+M'],
        ['manage-profiles', 'Kelola profil', '']
    ] },
    { group: 'Navigasi', items: [
        ['palette', 'Cari tab dan perintah', 'Ctrl+Shift+A'],
        ['focus-omnibox', 'Ke address bar', 'Ctrl+L'],
        ['clip', 'Unduh video di halaman ini', ''],
        ['pick-video', 'Tunjuk video yang mau diunduh', ''],
        ['tools', 'Alat untuk situs ini', 'Alt+A'],
        ['qr', 'Buat kode QR', ''],
        ['copy-clean', 'Salin tautan bersih', ''],
        ['back', 'Kembali', 'Alt+Kiri'],
        ['forward', 'Maju', 'Alt+Kanan'],
        ['home', 'Beranda', 'Alt+Home'],
        ['reload', 'Muat ulang', 'Ctrl+R'],
        ['hard-reload', 'Muat ulang tanpa cache', 'Ctrl+Shift+R']
    ] },
    { group: 'Halaman', items: [
        ['reader', 'Mode baca', 'Ctrl+Shift+E'],
        ['translate', 'Terjemahkan halaman, atau kembalikan aslinya', 'Alt+T'],
        ['screenshot', 'Tangkap layar halaman', 'Ctrl+Shift+S'],
        ['pip', 'Video mengambang', 'Ctrl+Shift+P'],
        ['find', 'Temukan di halaman', 'Ctrl+F'],
        ['bookmark', 'Simpan atau hapus bookmark', 'Ctrl+D'],
        ['print', 'Cetak', 'Ctrl+P'],
        ['save-page', 'Simpan halaman', 'Ctrl+S'],
        ['view-source', 'Lihat kode sumber', 'Ctrl+U'],
        ['zoom-in', 'Perbesar', 'Ctrl++'],
        ['zoom-out', 'Perkecil', 'Ctrl+-'],
        ['zoom-reset', 'Ukuran normal', 'Ctrl+0'],
        ['fullscreen', 'Layar penuh', 'F11']
    ] },
    { group: 'Flow', items: [
        ['history', 'Riwayat', 'Ctrl+H'],
        ['bookmarks', 'Bookmark', 'Ctrl+Shift+O'],
        ['downloads', 'Unduhan', 'Ctrl+J'],
        ['bookmark-bar', 'Bar bookmark', 'Ctrl+Shift+B'],
        ['toggle-theme', 'Ganti tema terang atau gelap', ''],
        ['guard', 'Kunci dan fokus', ''],
        ['lock-now', 'Kunci sekarang', 'Ctrl+Shift+L'],
        ['settings', 'Pengaturan', ''],
        ['shortcuts', 'Pintasan keyboard', 'Ctrl+/'],
        ['clear-data', 'Hapus data penjelajahan', 'Ctrl+Shift+Delete'],
        ['devtools', 'Alat pengembang', 'F12'],
        ['game', 'Main Orbit Dodge', ''],
        ['about', 'Tentang Flow', '']
    ] }
];

let paletteItems = [];
let paletteIndex = 0;

function openPalette() {
    closeToolbarMenu();
    $('palette').classList.remove('hidden');
    $('palette-input').value = '';
    renderPalette();
    $('palette-input').focus();
}

function closePalette() {
    $('palette').classList.add('hidden');
}

function renderPalette() {
    const needle = $('palette-input').value.trim().toLowerCase();
    const tabs = allTabIds().map((id) => ({
        label: tabElement(id).querySelector('span').textContent,
        sub: hostOf(safeUrl($(id))),
        hint: id === App.activeId ? 'Tab ini' : 'Tab',
        run: () => switchTab(id)
    }));
    const commands = COMMANDS.flatMap((group) => group.items)
        .filter(([command]) => command !== 'palette')
        .map(([command, label, shortcut]) => ({ label, sub: '', hint: shortcutOf(command, shortcut), run: () => handleCommand(command) }));
    const bookmarks = needle ? App.bookmarkCache.map((bookmark) => ({
        label: bookmark.title, sub: hostOf(bookmark.url), hint: 'Bookmark', run: () => openUrl(bookmark.url)
    })) : [];

    paletteItems = [...tabs, ...bookmarks, ...commands]
        .filter((item) => `${item.label} ${item.sub}`.toLowerCase().includes(needle))
        .slice(0, 60);
    paletteIndex = 0;

    const list = $('palette-list');
    list.replaceChildren();
    if (!paletteItems.length) {
        const empty = document.createElement('p');
        empty.className = 'palette-empty';
        empty.textContent = 'Tidak ada yang cocok. Coba kata lain.';
        list.append(empty);
    }
    paletteItems.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'palette-item';
        row.setAttribute('role', 'option');
        ['label', 'sub', 'hint'].forEach((key) => {
            const cell = document.createElement('span');
            cell.className = `palette-${key}`;
            cell.textContent = item[key] || '';
            row.append(cell);
        });
        row.addEventListener('click', () => runPalette(index));
        list.append(row);
    });
    markPalette();
}

function markPalette() {
    $('palette-list').querySelectorAll('.palette-item').forEach((row, index) => {
        row.classList.toggle('selected', index === paletteIndex);
        row.setAttribute('aria-selected', String(index === paletteIndex));
        if (index === paletteIndex) row.scrollIntoView({ block: 'nearest' });
    });
}

function runPalette(index) {
    const item = paletteItems[index];
    if (!item) return;
    closePalette();
    item.run();
}

function initPalette() {
    $('palette-input').addEventListener('input', renderPalette);
    $('palette').addEventListener('mousedown', (event) => {
        if (event.target === $('palette')) closePalette();
    });
    $('palette').addEventListener('keydown', (event) => {
        event.stopPropagation();
        if (event.key === 'Escape') closePalette();
        else if (event.key === 'Enter') runPalette(paletteIndex);
        else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && paletteItems.length) {
            event.preventDefault();
            paletteIndex = (paletteIndex + (event.key === 'ArrowDown' ? 1 : -1) + paletteItems.length) % paletteItems.length;
            markPalette();
        }
    });
}

/* ------------------------------------------------------------------ */
/* Mode baca                                                           */
/* ------------------------------------------------------------------ */

let readerArticle = null;

// Dijalankan di dalam halaman web. Hasilnya hanya teks dan alamat gambar.
const READER_SCRIPT = `(() => {
    const weight = (el) => [...el.querySelectorAll('p')].reduce((sum, p) => sum + p.innerText.trim().length, 0);
    const candidates = [...document.querySelectorAll('article, main, [role=main], .post-content, .entry-content, #content, #mw-content-text')];
    // Wadah terdalam yang masih memuat artikelnya, supaya menu dan daftar bahasa di wadah luar tidak ikut.
    const top = Math.max(...candidates.map(weight), 0);
    const root = candidates.filter((el) => weight(el) >= top * .9).pop() || document.body;
    const blocks = [];
    root.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, pre, figure img, p img').forEach((el) => {
        if (blocks.length >= 1500 || el.closest('nav, aside, footer, form, [aria-hidden=true]')) return;
        if (el.tagName === 'IMG') {
            if (el.naturalWidth > 200) blocks.push({ tag: 'img', text: el.alt || '', src: el.currentSrc || el.src });
            return;
        }
        if (el.tagName === 'P' && el.closest('li, blockquote')) return;
        const text = el.innerText.trim();
        if (text) blocks.push({ tag: el.tagName.toLowerCase(), text });
    });
    return { title: (document.querySelector('h1') || {}).innerText || document.title, length: weight(root), blocks };
})()`;

async function openReader() {
    const webview = activeWebview();
    const url = safeUrl(webview);
    if (!isHttp(url) || tabScreens.has(App.activeId)) {
        toast('Buka artikel dulu, lalu nyalakan mode baca.');
        return;
    }
    let article = null;
    try {
        article = await webview.executeJavaScript(READER_SCRIPT);
    } catch (error) { }
    if (!article || article.length < 400) {
        toast('Halaman ini tidak punya artikel yang cukup panjang untuk mode baca.');
        return;
    }
    readerArticle = Object.assign(article, { host: hostOf(url) });
    openPageView('reader', true);
}

function renderReaderPage(body, actions) {
    if (!readerArticle) { renderMissingPage(body); return; }
    const sizes = [17, 19, 21, 24];
    let size = sizes.indexOf(App.settings.readerSize);
    if (size < 0) size = 1;

    const article = document.createElement('article');
    article.className = 'reader';

    const applySize = (step) => {
        size = clamp(size + step, 0, sizes.length - 1);
        article.style.fontSize = `${sizes[size]}px`;
        App.settings.readerSize = sizes[size];
        if (step) saveSettings();
    };
    actions.append(screenButton('Kecilkan teks', () => applySize(-1)), screenButton('Besarkan teks', () => applySize(1)));

    const title = document.createElement('h1');
    title.textContent = String(readerArticle.title);
    const words = readerArticle.blocks.reduce((sum, block) => sum + String(block.text).split(/\s+/).length, 0);
    const meta = document.createElement('p');
    meta.className = 'reader-meta';
    meta.textContent = `Dari ${readerArticle.host}, sekitar ${Math.max(1, Math.round(words / 200))} menit baca`;
    article.append(title, meta);

    const allowed = new Set(['h2', 'h3', 'h4', 'p', 'li', 'blockquote', 'pre']);
    let list = null;
    readerArticle.blocks.forEach((block) => {
        if (block.tag === 'img') {
            if (!isHttp(block.src)) return;
            const image = document.createElement('img');
            image.src = block.src;
            image.alt = String(block.text);
            article.append(image);
            return;
        }
        if (!allowed.has(block.tag)) return;
        const el = document.createElement(block.tag);
        el.textContent = String(block.text);
        if (block.tag === 'li') {
            if (!list || article.lastElementChild !== list) {
                list = document.createElement('ul');
                article.append(list);
            }
            list.append(el);
        } else {
            article.append(el);
        }
    });

    applySize(0);
    body.append(article);
}

/* ------------------------------------------------------------------ */
/* Tangkap layar dan video mengambang                                  */
/* ------------------------------------------------------------------ */

async function takeScreenshot() {
    const webview = activeWebview();
    if (!webview || tabScreens.has(App.activeId)) return;
    const name = await pufu.page.capture(Number(webview.dataset.webContentsId || 0));
    toast(name ? `Disimpan ke folder unduhan: ${name}` : 'Tangkapan layar gagal disimpan. Periksa folder unduhan.');
}

async function togglePictureInPicture() {
    const webview = activeWebview();
    if (!webview) return;
    let result = 'none';
    try {
        result = await webview.executeJavaScript(`(async () => {
            if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return 'closed'; }
            const video = [...document.querySelectorAll('video')].filter((v) => v.readyState > 0)
                .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
            if (!video) return 'none';
            video.disablePictureInPicture = false;
            await video.requestPictureInPicture();
            return 'open';
        })()`, true);
    } catch (error) {
        result = 'failed';
    }
    if (result === 'none') toast('Tidak ada video di halaman ini.');
    if (result === 'failed') toast('Video ini tidak bisa dibuat mengambang.');
}

/* ------------------------------------------------------------------ */
/* Halaman: pintasan, pengelola tab, tentang, sambutan, tidak ditemukan */
/* ------------------------------------------------------------------ */

function narrowWrap(body) {
    const wrap = document.createElement('div');
    wrap.className = 'container-narrow';
    body.append(wrap);
    return wrap;
}

async function renderTasksPage(body, actions) {
    actions.append(screenButton('Perbarui', refreshActivePageView));
    const stats = await pufu.data.tabMemory();
    if (activePage !== 'tasks') return;

    body.replaceChildren();
    const wrap = narrowWrap(body);
    const toMb = (kb) => `${Math.round(kb / 1024)} MB`;
    const total = document.createElement('p');
    total.className = 'page-lead';
    total.textContent = `Flow memakai ${toMb(stats.total)} memori untuk semua jendela. Tutup tab yang berat untuk meringankan komputer.`;
    wrap.append(total);

    const card = document.createElement('div');
    card.className = 'card';
    allTabIds()
        .map((id) => ({ id, memory: stats.tabs[$(id).dataset.webContentsId] || 0 }))
        .sort((a, b) => b.memory - a.memory)
        .forEach(({ id, memory }) => {
            const url = safeUrl($(id));
            const row = makeListRow({
                faviconUrl: isHttp(url) ? faviconUrlFor(url) : '',
                title: tabElement(id).querySelector('span').textContent,
                sub: memory ? toMb(memory) : 'Tidak aktif',
                actions: [
                    { label: 'Buka', onClick: () => switchTab(id) },
                    { label: 'Tutup tab', danger: true, onClick: () => { closeTab(id); refreshActivePageView(); } }
                ]
            });
            card.append(row);
        });
    wrap.append(card);
}

function renderAboutPage(body) {
    const wrap = narrowWrap(body);
    wrap.className = 'split-page';
    const text = document.createElement('div');
    text.className = 'screen-copy';
    const title = document.createElement('h1');
    title.textContent = 'Flow Browser';
    const lead = document.createElement('p');
    const story = document.createElement('p');
    story.textContent = 'Namanya dari udara yang mengalir, logonya kipas dengan empat bilah. Kipas yang baik terasa anginnya, bukan bunyinya; browser ini maunya begitu juga. Dulu namanya Pufutara Browser.';
    lead.textContent = `Versi ${pufu.config.version}. Dibuat oleh Putra Azzam Elfathin, ditulis dengan Rust dan berjalan di atas mesin Chromium milik Windows (WebView2). Lisensi MIT.`;
    const actions = document.createElement('div');
    actions.className = 'screen-actions';
    actions.append(
        screenButton('Lihat pintasan', () => openPageView('shortcuts'), true),
        screenButton('Main Orbit Dodge', () => openPageView('game'))
    );
    actions.append(screenButton('Periksa pembaruan', () => { settingsAt = 'utama'; openPageView('settings'); pufu.update.check(); }));
    text.append(title, story, lead, actions);

    // Kipasnya berputar sekali tiap diklik.
    const fan = Object.assign(document.createElement('button'), { type: 'button', className: 'about-fan', innerHTML: LOGO_MARK });
    fan.setAttribute('aria-label', 'Putar kipas');
    let turns = 0;
    fan.addEventListener('click', () => { turns += 2; fan.firstChild.style.transform = `rotate(${turns}turn)`; });
    wrap.append(text, fan);
}

function renderGamePage(body) {
    const wrap = narrowWrap(body);
    wrap.className = 'split-page center';
    if (stopOrbitGame) stopOrbitGame();
    wrap.append(gamePolaroid());
}

function renderMissingPage(body) {
    const wrap = narrowWrap(body);
    wrap.className = 'split-page';
    const text = document.createElement('div');
    text.className = 'screen-copy';
    const title = document.createElement('h1');
    title.textContent = 'Halaman Flow ini tidak ada';
    const lead = document.createElement('p');
    lead.textContent = 'Yang tersedia: pengaturan, riwayat, bookmark, unduhan, extension, pintasan, tugas, profil, sambutan, game, dan tentang. Tulis setelah flow://';
    const actions = document.createElement('div');
    actions.className = 'screen-actions';
    actions.append(screenButton('Buka pengaturan', () => openPageView('settings'), true), screenButton('Tutup', closePageView));
    text.append(title, lead, actions);
    wrap.append(text, makePolaroid('missing'));
}

document.addEventListener('DOMContentLoaded', initPalette);
