/* Flow Browser - tampilan yang diatur pengguna: warna, bentuk, huruf, letak tab, dan beranda */

const LOOK_PRESETS = {
    polos: { label: 'Polos', accent: '', tint: '' },
    laut: { label: 'Laut', accent: '#2f7fb8', tint: '#1d5f8f' },
    hutan: { label: 'Hutan', accent: '#3f8f5b', tint: '#2f6b45' },
    senja: { label: 'Senja', accent: '#d2603a', tint: '#9c4526' },
    anggur: { label: 'Anggur', accent: '#8a5bb0', tint: '#5f3c80' },
    tinta: { label: 'Tinta', accent: '#3b4a63', tint: '#26334a' },
    langit: { label: 'Langit', accent: '#3a78d6', tint: '#2a5aa6' },
    bata: { label: 'Bata', accent: '#b0483a', tint: '#7f3227' },
    zaitun: { label: 'Zaitun', accent: '#76803a', tint: '#535b27' },
    mawar: { label: 'Mawar', accent: '#c93d72', tint: '#8f2850' },
    madu: { label: 'Madu', accent: '#c08a1e', tint: '#80601c' },
    batu: { label: 'Batu', accent: '#64788c', tint: '#465666' }
};
const LOOK_FONTS = { inter: "'Inter', 'Segoe UI', sans-serif", segoe: "'Segoe UI', sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "'Cascadia Code', Consolas, monospace", tangan: "'Caveat', cursive" };
const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value || '');

function textOn(color) {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
    return r * .299 + g * .587 + b * .114 > 150 ? '#0a0a0a' : '#ffffff';
}

function applyLook() {
    const look = App.settings;
    const body = document.body;
    const put = (name, value) => (value ? body.style.setProperty(name, value) : body.style.removeProperty(name));

    const accent = isColor(look.accent) ? look.accent : '';
    put('--accent', accent);
    put('--accent-hover', accent && `color-mix(in srgb, ${accent} 82%, var(--text-main))`);
    put('--on-accent', accent && textOn(accent));

    const tint = App.isPrivate ? '#4b3a78' : App.isGuest ? '#3b4a5a' : isColor(look.tint) ? look.tint : '';
    const base = App.theme === 'dark'
        ? { '--app-bg': ['#0f0f0f', 26], '--title-bg': ['#0f0f0f', 26], '--toolbar-bg': ['#1c1c1c', 20], '--tab-active-bg': ['#1c1c1c', 20], '--tab-hover': ['#232323', 24], '--surface': ['#1c1c1c', 12], '--surface-soft': ['#2a2a2a', 18] }
        : { '--app-bg': ['#ececea', 24], '--title-bg': ['#ececea', 24], '--toolbar-bg': ['#ffffff', 7], '--tab-active-bg': ['#ffffff', 7], '--tab-hover': ['#f5f5f4', 14], '--surface-soft': ['#f5f5f4', 10] };
    ['--app-bg', '--title-bg', '--toolbar-bg', '--tab-active-bg', '--tab-hover', '--surface', '--surface-soft']
        .forEach((name) => put(name, tint && base[name] && `color-mix(in srgb, ${base[name][0]}, ${tint} ${base[name][1]}%)`));

    put('--font', LOOK_FONTS[look.font]);
    put('--tab-w', `${clamp(Number(look.tabWidth) || 190, 120, 320)}px`);
    put('--side-w', `${clamp(Number(look.sideWidth) || 210, 150, 340)}px`);
    body.dataset.radius = look.radius;
    body.dataset.density = look.density;
    const beside = look.tabPosition === 'samping';
    body.classList.toggle('side-tabs', beside);
    body.classList.toggle('side-auto', beside && look.sideAuto !== false);
    body.classList.toggle('side-gone', beside && look.sideAuto === 'hilang');
    // Tab di samping mengosongkan bar judul, jadi toolbar naik ke sana dan halaman web lebih tinggi satu baris.
    if (beside !== ($('toolbar').parentElement === $('title-bar'))) {
        if (beside) $('drag-region').after($('toolbar')); else $('title-bar').after($('toolbar'));
    }
    body.classList.toggle('bm-icons', look.bookmarkIconsOnly === true);
    body.classList.toggle('no-home', look.showHome === false);
    body.classList.toggle('no-downloads', look.showDownloads === false);
    body.classList.toggle('no-profile-name', look.showName !== true && !App.isPrivate && !App.isGuest);
    body.classList.toggle('no-profile', look.showProfile !== true && !App.isPrivate && !App.isGuest); // Privat dan tamu selalu diberi label.
    paintLogins();
    body.classList.toggle('no-memory', look.showMemory !== true);
    body.classList.toggle('no-extensions', look.showExtensions === false);
    body.classList.toggle('no-video', look.showVideo === false);
    body.classList.toggle('no-reload', look.showReload === false);
    body.classList.toggle('no-forward', look.showForward === false);
    body.classList.toggle('no-split', look.showSplit === false);
    body.classList.toggle('no-tools', look.showTools === false);
    body.classList.toggle('no-tab-list', look.showTabList === false);
    body.classList.toggle('no-star', look.showStar === false);
    body.classList.toggle('no-translate', look.showTranslate === false);
    // Kerangka tab baru mengikuti isi beranda yang dipilih.
    const empty = App.isPrivate ? { jam: false, situs: false, sering: false, catatan: false } : { jam: look.homeClock, situs: look.homeSites, sering: look.homeRecent, catatan: look.homeNote };
    body.dataset.beranda = [look.homeLayout === 'kiri' && 'kiri', look.homeTitle === false && 'tanpa-sapa', ...Object.keys(empty).map((name) => empty[name] === false && `tanpa-${name}`)].filter(Boolean).join(' ');
    const scene = !App.isPrivate && (look.homeBackground === 'gambar' ? '#171717' : HOME_SCENES[look.homeBackground]);
    body.classList.toggle('beranda-gambar', Boolean(scene));
    body.classList.toggle('beranda-polos', Boolean(scene) || ['polos', 'kertas'].includes(look.homeBackground));
    put('--t-latar', scene);
    put('--t-redup', String((look.homeDim ?? 30) / 100));
    put('--t-warna', isColor(look.tint) ? look.tint : '');
    put('--t-ikon', { kecil: '42px', besar: '66px' }[look.homeIconSize]);
    put('--t-cari', { sedang: '16px', kotak: '4px' }[look.homeSearchShape]);
    body.dataset.tabs = look.tabShape;
    body.dataset.close = look.tabClose;
    body.dataset.address = look.addressAlign;
    renderAddress();
    $('bookmark-bar').classList.toggle('show', Boolean(look.bookmarkBarVisible));
    document.querySelectorAll('webview').forEach(sendProfileToHome);
}

function homeLook() {
    const { homeLayout, homeRecent, homeIconSize, homeSearchShape, aiProvider, customAi, bangs, customBangs, homeGreeting, homeClock, homeClock24, homeNote, homeSites, homeTitle, homeBackground, homeDim, homeApps, homeStamp, accent, tint, font } = App.settings;
    const color = isColor(accent) ? accent : '';
    return { homeApps, homeStamp, homeLayout, homeRecent, homeIconSize, homeSearchShape, aiProvider, customAi, bangs, customBangs, homeGreeting, homeClock, homeClock24, homeNote, homeSites, homeTitle, homeBackground, homeDim, accent: color, onAccent: color && textOn(color), tint: isColor(tint) ? tint : '', font: LOOK_FONTS[font] || '' };
}

function setSetting(key, value) {
    App.settings[key] = value;
    applyLook();
    return saveSettings();
}

/* ---------------- Tab tidur: tab yang lama ditinggal dilepas dari memori kerja ---------------- */

const lastSeen = new Map();
setInterval(() => {
    const minutes = Number(App.settings?.sleepMinutes) || 0;
    const now = Date.now();
    // Jendela yang diminimalkan: tab yang terakhir dilihat pun boleh tidur, setelah waktu yang sama.
    const seen = (id) => tabShown(id) && !(document.hidden && App.settings?.sleepMinimized);
    allTabIds().forEach((id) => {
        const { element, webview } = tabEntry(id);
        const busy = seen(id) || element.dataset.loading === 'true' || siteIn('keepAwake', hostOf(safeUrl(webview)));
        if (busy || !lastSeen.has(id)) lastSeen.set(id, now);
        else if (minutes && now - lastSeen.get(id) > minutes * 60000 && !element.classList.contains('asleep')) {
            // Rust menolak kalau tabnya sedang bersuara.
            if (!webview.pufuState.made) return;
            webview.suspend().then((result) => element.classList.toggle('asleep', result !== false));
        }
        if (seen(id)) element.classList.remove('asleep');
    });
}, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) allTabIds().filter(tabShown).forEach((id) => { lastSeen.set(id, Date.now()); tabElement(id).classList.remove('asleep'); }); });

/* ---------------- Batas memori: tab latar yang paling lama tidak dilihat dilepas sampai di bawah batas ---------------- */

/** Berjalan di dalam halaman: ada isian yang sudah diketik tapi belum dikirim? */
const hasDraft = () => [...document.querySelectorAll('input, textarea')].some((el) => (/^(checkbox|radio)$/.test(el.type) ? el.checked !== el.defaultChecked : !/^(hidden|submit|button|reset)$/.test(el.type) && el.value !== el.defaultValue))
    || [...document.querySelectorAll('[contenteditable=""], [contenteditable="true"]')].some((el) => el.textContent.trim());

let trimming = false;
async function trimMemory(limit) {
    if (!limit || trimming) return;
    trimming = true;
    try {
        const queue = allTabIds().filter((id) => !tabShown(id) && !tabEntry(id).element.classList.contains('pinned') && !$(id).wind).sort((a, b) => (lastSeen.get(a) || 0) - (lastSeen.get(b) || 0));
        for (const id of queue) {
            const usage = await pufu.data.tabMemory();
            if (!usage || usage.total <= limit) return;
            const { element, webview } = tabEntry(id) || {};
            if (!webview?.pufuState.made || tabScreens.has(id) || element.dataset.loading === 'true' || siteIn('keepAwake', hostOf(safeUrl(webview)))) continue;
            const draft = await Promise.race([webview.executeJavaScript(`(${hasDraft})()`).catch(() => true), new Promise((done) => setTimeout(done, 1500, true))]);
            // Tab yang bersuara, sedang diisi, atau baru saja dibuka lagi tidak dilepas.
            if (draft || tabShown(id) || await webview.suspend() === false) continue;
            await webview.discard();
            element.classList.add('asleep');
            await new Promise((done) => setTimeout(done, 1500));
        }
    } finally { trimming = false; }
}
setInterval(() => trimMemory((Number(App.settings?.memoryLimit) || 0) * 1024), 15000);

const memoryText = async () => { const usage = await pufu.data.tabMemory(); return usage?.total ? formatBytes(usage.total * 1024) : ''; };
async function paintMemory() {
    const menu = $('toolbar-menu-panel').classList.contains('show');
    if (document.hidden || !(App.settings?.showMemory || menu)) return;
    const text = await memoryText() || 'Memori';
    ['memory-btn', 'menu-memory-btn'].forEach((id) => { $(id).innerHTML = LOGO_MARK; $(id).append(text); });
}
setInterval(paintMemory, 5000);

/** Lepas semua tab yang sedang tidak dilihat, tanpa menutupnya. */
async function freeMemory() {
    const before = await memoryText();
    await trimMemory(1);
    toast(`Memori sebelumnya ${before}, sekarang ${await memoryText()}. Tab yang bersuara atau sedang diisi dibiarkan.`, 5000);
    paintMemory();
}

/* ---------------- Kecepatan kipas: tiga setelan performa sekaligus ---------------- */

const FAN_SPEEDS = {
    hemat: ['Hemat', 'Tab ditinggal 1 menit langsung tidur, memori dibatasi 1 GB.', { sleepMinutes: 1, memoryLimit: 1024, saveMemory: true }],
    seimbang: ['Seimbang', 'Tab ditinggal 5 menit tidur, memori tidak dibatasi.', { sleepMinutes: 5, memoryLimit: 0, saveMemory: true }],
    kencang: ['Kencang', 'Tab tidak pernah tidur, halaman digambar kartu grafis. Untuk komputer kuat dan game.', { sleepMinutes: 0, memoryLimit: 0, saveMemory: false }]
};
const fanSpeed = () => Object.keys(FAN_SPEEDS).find((name) => Object.entries(FAN_SPEEDS[name][2]).every(([key, value]) => App.settings[key] === value)) || '';
async function setFanSpeed(name) {
    const redraw = App.settings.saveMemory !== FAN_SPEEDS[name][2].saveMemory;
    Object.assign(App.settings, FAN_SPEEDS[name][2]);
    await saveSettings();
    if (redraw && !$('onboarding')) toast('Cara menggambar halaman berubah setelah Flow dibuka ulang.', 5000);
}

/** Kartu grafis yang dipakai halaman 3D, dan apakah WebGL serta WebGPU menyala. */
async function graphicsText() {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (App.settings.useGpu === false) return 'Akselerasi perangkat keras dimatikan, jadi game 3D akan berat. Nyalakan di bawah.';
    if (!gl) return 'WebGL mati, jadi game 3D tidak jalan. Coba perbarui driver kartu grafismu.';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const card = name.match(/ANGLE \([^,]*, (.+?)(?: \(0x| Direct3D|,)/)?.[1] || name;
    if (/swiftshader|basic render|llvmpipe/i.test(name)) return `Digambar prosesor (${card}), jadi game 3D akan berat. Coba perbarui driver kartu grafismu.`;
    const gpu = await navigator.gpu?.requestAdapter().catch(() => null);
    return `${card}. WebGL 2 menyala${gpu ? ', WebGPU menyala' : ''}. Siap untuk game 3D.`;
}

/* ---------------- Tab Angin: privat, lalu hilang sendiri ---------------- */

const openWind = () => (App.isPrivate ? createTab() : createTab(HOME_PAGE, { wind: true }));
function startWind(id, webview, element) {
    const end = Date.now() + (Number(App.settings.windMinutes) || 10) * 60000;
    webview.wind = end;
    element.classList.add('angin');
    const left = Object.assign(document.createElement('b'), { className: 'wind-left' });
    element.querySelector('.close-tab').before(left);
    const tick = () => {
        if (!element.isConnected) { clearInterval(timer); return; }
        const minutes = Math.ceil((end - Date.now()) / 60000);
        left.textContent = `${minutes}m`;
        left.title = `Tab Angin: hilang sendiri dalam ${minutes} menit, tanpa riwayat`;
        if (minutes > 0) return;
        clearInterval(timer);
        closeTab(id);
        toast('Tab Angin sudah berlalu. Riwayat dan cookie-nya ikut hilang.');
    };
    const timer = setInterval(tick, 5000);
    setTimeout(tick);
}

/* ---------------- Latar beranda dari tab baru ---------------- */

/** Beranda hanya boleh mengubah setelan tampilannya sendiri. Isinya "nama=nilai". */
function setFromHome(text) {
    const [key, value] = String(text).split('=');
    const allowed = { homeBackground: Object.keys(HOME_BACKGROUNDS), homeLayout: ['kiri', 'tengah'], homeApps: ['google', 'pufutara'] };
    if (allowed[key]?.includes(value)) setSetting(key, value);
    else if (key === 'homeDim' && Number(value) >= 0 && Number(value) <= 80) setSetting(key, Number(value));
}
async function pickBackground() {
    if (!await pufu.settings.pickBackground()) return;
    App.settings.homeStamp = Date.now(); // Alamat gambarnya ikut berganti, supaya gambar lama tidak dipakai lagi.
    await setSetting('homeBackground', 'gambar');
    toast('Gambar latar dipasang.');
    refreshActivePageView();
}

/* ---------------- Pembaruan ---------------- */

let updateState = {};
function showUpdateState(state) {
    const first = state?.state === 'siap' && updateState.state !== 'siap';
    updateState = { ...state, version: state?.version || updateState.version || '' };
    $('update-item').classList.toggle('hidden', updateState.state !== 'siap');
    $('update-btn').classList.toggle('hidden', updateState.state !== 'siap');
    if (first) toast(`Versi ${updateState.version || 'baru'} sudah terpasang. Dipakai saat Flow dibuka lagi.`, 7000);
    if (activePage === 'settings') $('update-status').textContent = updateText();
}
const updateText = () => ({
    siap: `Versi ${updateState.version || 'baru'} sudah terpasang. Buka ulang untuk memakainya.`,
    terbaru: `Versi ${pufu.config.version} sudah yang terbaru.`,
    gagal: updateState.error, memeriksa: 'Memeriksa pembaruan.'
}[updateState.state] || `Versi ${pufu.config.version}.`);

// Tulis ulang tiap rilis. Tampil sekali setelah pengguna memakai versi ini.
const NEWS = [
    'Buka tab dengan login akun Flow lain: klik kanan tab, lalu pilih akunnya. Semua situs di tab itu memakai login akun tersebut.',
    'Dua tab yang sedang berbagi layar sekarang menyatu di bar tab.',
    'Agen AI lewat MCP bisa menunggu halaman, menjalankan beberapa langkah sekaligus, dan memilih profil. Buka ulang aplikasi AI-mu supaya alat barunya terbaca.',
    'Flow tidak lagi gagal dibuka ulang setelah setelan Performa diganti.'
];

async function tellNews() {
    const { version, isPrivate, isGuest, welcome } = pufu.config;
    if (isPrivate || isGuest || App.settings.seenVersion === version) return;
    await setSetting('seenVersion', version);
    if (welcome) return;
    const tour = await openDialog({ title: `Flow diperbarui ke ${version}`, message: `${NEWS.map((line) => `• ${line}`).join('\n')}\n\nLogin, bookmark, dan sandimu tidak berubah.`, okText: 'Lihat panduan', cancelText: 'Tutup' });
    if (tour === true) openOnboarding();
}

async function askRestart() {
    const ok = await openDialog({ title: `Pasang versi ${updateState.version || 'baru'} sekarang?`, message: 'Flow ditutup sebentar lalu terbuka lagi dengan tab yang sama. Login tetap ada. Kalau ada formulir yang belum dikirim, kirim dulu.', okText: 'Buka ulang', cancelText: 'Nanti' });
    if (ok === true) restartForUpdate();
}

async function restartForUpdate() {
    saveTabs();
    await pufu.update.restart();
}

document.addEventListener('DOMContentLoaded', async () => {
    $('update-btn').addEventListener('click', askRestart);
    pufu.on.updateState(showUpdateState);
    showUpdateState(await pufu.update.state());
    pufu.on.settingsChanged((settings) => {
        App.settings = settings;
        applyTheme(settings.theme);
        paintMenuShortcuts();
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (App.settings?.theme === 'system') applyTheme('system');
    });
});
