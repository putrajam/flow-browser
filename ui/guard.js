/* Flow Browser - layar kunci profil, situs terkunci, dan mode fokus. Penjagaannya ada di guard.rs; ini hanya tampilannya. */

let lockState = { exists: false, sites: [], focus: null };
let focusTimer = null;
const GUARD_SCREENS = ['site', 'focus', 'block'];
const FOCUS_LENGTHS = { 15: '15 menit', 25: '25 menit', 50: '50 menit', 90: '1,5 jam', 180: '3 jam' };
const LOCK_LIMITS = 'Kunci ini menahan orang yang memakai browsermu. Berkas profil di komputer tidak ikut dienkripsi; untuk sandi, pakai brankas.';
const clockOf = (time) => new Date(time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const focusLeft = () => Math.max(0, Math.ceil(((lockState.focus?.until || 0) - Date.now()) / 60000));

/** Formulir satu kata sandi. `run` mengembalikan jawaban Rust: { ok, wait }. */
function lockForm(label, buttonText, run) {
    const form = document.createElement('form');
    form.className = 'lock-form';
    const input = passwordInput();
    const button = Object.assign(document.createElement('button'), { className: 'btn primary', textContent: buttonText });
    const error = document.createElement('p');
    error.className = 'vault-error';
    error.setAttribute('role', 'alert');
    const row = document.createElement('div');
    row.append(input, button);
    form.append(vaultField(label, row), error);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (button.disabled) return;
        button.disabled = true;
        const answer = await run(input.value);
        button.disabled = false;
        if (answer?.ok) return;
        error.textContent = lockError(answer);
        input.select();
    });
    form.focusInput = () => input.focus();
    return form;
}
const lockError = (answer) => (answer?.wait ? `Terlalu banyak percobaan. Coba lagi ${answer.wait < 90 ? `${answer.wait} detik` : `${Math.ceil(answer.wait / 60)} menit`} lagi.` : 'Kata sandinya salah.');

/* ---------------- Layar kunci profil ---------------- */

let resolveUnlocked;
const profileUnlocked = new Promise((resolve) => { resolveUnlocked = resolve; });

async function showLockScreen() {
    if ($('lock-screen')) return;
    const root = document.createElement('section');
    root.id = 'lock-screen';
    root.setAttribute('aria-label', 'Profil terkunci');
    root.innerHTML = '<div class="onboarding-main"><div class="onboarding-logo"><b>Flow</b></div><div class="lock-body"></div><footer></footer></div><div class="onboarding-art"></div><div class="lock-window"><button type="button" title="Minimalkan">&#xE921;</button><button type="button" title="Tutup">&#xE8BB;</button></div>';
    root.querySelector('.onboarding-logo').insertAdjacentHTML('afterbegin', LOGO_MARK);
    const [minimize, close] = root.querySelectorAll('.lock-window button');
    minimize.addEventListener('click', () => pufu.window.minimize());
    close.addEventListener('click', () => pufu.window.close());
    const form = lockForm('Kata sandi kunci', 'Buka', (password) => pufu.lock.unlock(password));
    const title = document.createElement('h1');
    title.textContent = 'Profil ini terkunci.';
    root.querySelector('.lock-body').append(title, form);
    root.querySelector('footer').append(
        settingButton('Mode tamu', () => pufu.profiles.open('guest')),
        settingButton('Profil lain', () => pufu.profiles.open('picker')));
    // Yang di belakangnya tidak bisa disentuh, difokus, atau dibaca pembaca layar.
    [...document.body.children].forEach((element) => { if (element.tagName !== 'SCRIPT') element.inert = true; });
    document.body.append(root);
    form.focusInput();
    const art = root.querySelector('.onboarding-art');
    if (art.clientWidth) drawTegel(art, { size: Math.round(art.clientHeight / 8), seed: 5, blocks: ['kincir', 'bulat'] });

    const { items, current } = await pufu.profiles.list();
    const profile = items.find((item) => item.id === current);
    if (!profile || !root.isConnected) return;
    title.textContent = `Profil ${profile.name} terkunci.`;
    title.before(makeAvatar(profile));
}

function hideLockScreen() {
    const root = $('lock-screen');
    if (root) {
        root.remove();
        [...document.body.children].forEach((element) => { element.inert = false; });
    }
    resolveUnlocked();
}

// Pintasan browser tidak boleh jalan di belakang layar kunci. Mengetik di isiannya tetap bisa.
window.addEventListener('keydown', (event) => { if ($('lock-screen')) event.stopImmediatePropagation(); }, true);

async function lockNow() {
    if (await pufu.lock.now()) {
        if (!lockState.profile) toast('Situs terkunci sudah dikunci lagi.');
        return;
    }
    openPageView('guard');
    toast(lockState.exists ? 'Nyalakan dulu kunci profil, atau tambahkan situs.' : 'Buat dulu kata sandi kuncinya.');
}

/* ---------------- Tab yang ditahan ---------------- */

function gateTab(id, { url, reason }) {
    // Galat dari navigasi yang baru dibatalkan tidak boleh menimpa layar ini. Dihapus saat navigasi berikutnya mulai.
    $(id).dataset.gated = 'true';
    if (tabScreens.get(id)?.kind === reason && tabScreens.get(id).url === url) return;
    setTabScreen(id, { kind: reason, url });
}

/** Halaman yang sudah terbuka di balik layar tinggal ditampilkan lagi, jadi isian di dalamnya tidak hilang. */
function releaseTab(id) {
    const webview = $(id);
    const { url } = tabScreens.get(id);
    if (!webview.pufuState.committed || safeUrl(webview) !== url) { loadInto(webview, url); return; }
    clearTabScreen(id);
    tabElement(id).querySelector('span').textContent = tabElement(id).title || hostOf(url);
}

function leaveGate(id) {
    const webview = $(id);
    const under = safeUrl(webview);
    if (!webview.pufuState.committed || under === tabScreens.get(id).url) { loadInto(webview, HOME_PAGE); return; }
    clearTabScreen(id);
    tabElement(id).querySelector('span').textContent = isHome(under) ? 'Beranda' : tabElement(id).title || hostOf(under);
    updateOmnibox(under);
}

/** Isi layar tab untuk situs terkunci dan mode fokus. Dipanggil renderTabScreen. */
function guardScreenBody(id, screen) {
    const actions = document.createElement('div');
    actions.className = 'screen-actions';
    const leave = screenButton('Ke halaman lain', () => leaveGate(id), screen.kind !== 'site');
    actions.append(leave);
    if (screen.kind === 'focus') {
        if (lockState.focus && !lockState.focus.strict) actions.append(screenButton('Hentikan fokus', stopFocus));
        return [actions];
    }
    if (screen.kind === 'block') {
        actions.append(screenButton('Buka blokirnya', () => toggleSiteIn('blockedSites', hostOf(screen.url), false)));
        return [actions];
    }
    const form = lockForm('Kata sandi kunci', 'Buka situs', (password) => pufu.lock.site(screen.url, password));
    if (!activePage && !$('onboarding') && !$('lock-screen')) setTimeout(form.focusInput);
    return [form, actions];
}

async function applyLock(state) {
    if (!state) return;
    const ended = lockState.focus && !state.focus;
    lockState = state;
    if (state.locked) { showLockScreen(); return; }
    hideLockScreen();
    if (!App.settings) return;
    drawFocus();
    if (ended) toast('Sesi fokus selesai.');
    for (const [id, screen] of [...tabScreens]) {
        // Di balik halaman Flow layar kuncinya dibiarkan; diperiksa lagi setelah halamannya ditinggal.
        if (!GUARD_SCREENS.includes(screen.kind) || $(id).page) continue;
        const reason = await pufu.lock.gate(screen.url);
        if (!tabScreens.has(id)) continue;
        if (!reason) releaseTab(id);
        else gateTab(id, { url: screen.url, reason });
    }
    if (activePage === 'guard') refreshActivePageView();
}

/* ---------------- Mode fokus ---------------- */

function drawFocus() {
    const button = $('focus-btn');
    button.classList.toggle('hidden', !lockState.focus);
    clearInterval(focusTimer);
    focusTimer = null;
    if (!lockState.focus) return;
    const tick = async () => {
        button.textContent = `Fokus ${focusLeft()} mnt`;
        if (lockState.focus.until <= Date.now()) { clearInterval(focusTimer); applyLock(await pufu.lock.status()); }
    };
    button.title = `Mode fokus sampai ${clockOf(lockState.focus.until)}`;
    focusTimer = setInterval(tick, 5000);
    tick();
}

async function startFocus() {
    const { focusMinutes: minutes, focusStrict: strict, focusSites: sites } = App.settings;
    if (strict) {
        const ok = await openDialog({ title: `Fokus ketat ${FOCUS_LENGTHS[minutes] || `${minutes} menit`}?`, message: 'Sesi ini tidak bisa dihentikan sebelum waktunya habis, juga dengan membuka ulang Flow.', okText: 'Mulai' });
        if (ok !== true) return;
    }
    const { ok } = await pufu.lock.focus({ minutes, strict, sites }) || {};
    toast(ok ? `Fokus dimulai, sampai ${clockOf(Date.now() + minutes * 60000)}.` : 'Isi dulu situs yang mau ditahan.');
}

async function stopFocus() {
    if (lockState.focus?.strict) { toast(`Fokus ketat berjalan sampai ${clockOf(lockState.focus.until)}.`); return; }
    const ok = await openDialog({ title: 'Hentikan fokus sekarang?', message: `Masih ada ${focusLeft()} menit lagi.`, okText: 'Hentikan', cancelText: 'Lanjut fokus' });
    if (ok === true) await pufu.lock.stopFocus();
}

/* ---------------- Halaman Kunci dan fokus ---------------- */

/** Melonggarkan kunci selalu ditanya kata sandinya. */
async function loosenLock(patch, title, message, danger) {
    const password = await openDialog({ title, message, input: true, password: true, placeholder: 'Kata sandi kunci', okText: danger ? 'Hapus' : 'Simpan', danger });
    if (typeof password !== 'string') { refreshActivePageView(); return; }
    const answer = await pufu.lock.configure(patch, password);
    if (!answer?.ok) { toast(lockError(answer)); refreshActivePageView(); }
}

async function changeLockPassword() {
    const old = await openDialog({ title: 'Ganti kata sandi kunci', message: 'Tulis kata sandi yang sekarang.', input: true, password: true, okText: 'Lanjut' });
    if (typeof old !== 'string') return;
    const next = await openDialog({ title: 'Kata sandi baru', message: 'Minimal 4 karakter.', input: true, password: true, okText: 'Lanjut' });
    if (typeof next !== 'string') return;
    if ([...next].length < 4) { toast('Kata sandi baru minimal 4 karakter.'); return; }
    const again = await openDialog({ title: 'Ulangi kata sandi baru', input: true, password: true, okText: 'Ganti' });
    if (typeof again !== 'string') return;
    if (again !== next) { toast('Dua isian tidak sama, jadi tidak diganti.'); return; }
    const answer = await pufu.lock.change(old, next);
    toast(answer?.ok ? 'Kata sandi kunci diganti.' : lockError(answer));
}

/** Formulir membuat kata sandi. Dipakai halaman ini. */
function lockSetup(buttonText, patch, done) {
    const form = document.createElement('form');
    form.className = 'lock-setup';
    const first = passwordInput('Minimal 4 karakter');
    const second = passwordInput('Ketik ulang');
    const error = document.createElement('p');
    error.className = 'vault-error';
    error.setAttribute('role', 'alert');
    const button = Object.assign(document.createElement('button'), { className: 'btn', textContent: buttonText });
    form.append(vaultField('Kata sandi kunci', first), vaultField('Ulangi', second), button, error);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if ([...first.value].length < 4) { error.textContent = 'Minimal 4 karakter.'; first.focus(); return; }
        if (first.value !== second.value) { error.textContent = 'Dua isian tidak sama.'; second.focus(); return; }
        button.disabled = true;
        const made = await pufu.lock.setup(first.value);
        if (made?.ok) { await pufu.lock.configure(patch, ''); lockState = await pufu.lock.status(); done(); return; }
        button.disabled = false;
        error.textContent = 'Kunci gagal dibuat.';
    });
    return form;
}

const siteName = (value) => { try { return new URL(/^https?:\/\//.test(value) ? value : `https://${value}`).hostname.replace(/^www\./, ''); } catch { return ''; } };

function lockedSiteList() {
    const box = document.createElement('div');
    box.className = 'locked-sites';
    const form = document.createElement('form');
    const input = Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', placeholder: 'contoh.com', spellcheck: false });
    input.setAttribute('aria-label', 'Situs yang mau dikunci');
    form.append(input, Object.assign(document.createElement('button'), { className: 'btn', textContent: 'Kunci situs' }));
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const site = siteName(input.value.trim());
        if (!site.includes('.') && site !== 'localhost') { toast('Tulis alamat situsnya, misalnya contoh.com.'); return; }
        await pufu.lock.configure({ sites: [...lockState.sites, site] }, '');
    });
    const list = document.createElement('ul');
    lockState.sites.forEach((site) => {
        const item = document.createElement('li');
        item.append(Object.assign(new Image(), { src: siteIcon(`https://${site}/`), alt: '', onerror() { this.src = 'assets/logo.svg'; } }), Object.assign(document.createElement('span'), { textContent: site }),
            settingButton('Lepas', () => loosenLock({ sites: lockState.sites.filter((other) => other !== site) }, `Lepas kunci ${site}?`, 'Situs ini bisa dibuka lagi tanpa kata sandi.')));
        list.append(item);
    });
    box.append(form, list);
    return box;
}

function focusRows() {
    if (lockState.focus) {
        return [makeSettingsRow(`Fokus sampai ${clockOf(lockState.focus.until)}`, `${lockState.focus.sites.length} situs ditahan. ${lockState.focus.strict ? 'Sesi ketat, jadi tidak bisa dihentikan.' : ''}`,
            lockState.focus.strict ? document.createElement('span') : settingButton('Hentikan', stopFocus))];
    }
    return [
        settingRow.pick('focusMinutes', 'Lama sesi', '', FOCUS_LENGTHS, Number),
        settingRow.lines('focusSites', 'Situs yang ditahan', 'Satu alamat per baris. Subdomainnya ikut tertahan.'),
        settingRow.toggle('focusStrict', 'Ketat', 'Sesi tidak bisa dihentikan sebelum waktunya habis.'),
        makeSettingsRow('Mulai fokus', 'Tab yang sudah terbuka ikut ditutup layar, tapi isinya tidak hilang.', settingButton('Mulai', startFocus))];
}

function renderGuardPage(body) {
    const wrap = narrowWrap(body);
    const card = (...rows) => { const box = document.createElement('div'); box.className = 'card'; box.append(...rows); return box; };
    wrap.append(sectionTitle('Mode fokus'), card(...focusRows()));
    if (App.isGuest) return;

    wrap.append(sectionTitle('Kunci'));
    const note = Object.assign(document.createElement('p'), { className: 'page-lead', textContent: `${LOCK_LIMITS} Lupa kata sandinya berarti kamu tidak bisa membukanya dari Flow.` });
    if (!lockState.exists) {
        const box = card(note, lockSetup('Buat kata sandi', {}, refreshActivePageView));
        box.classList.add('vault-card');
        wrap.append(box);
        return;
    }
    wrap.append(note, card(
        makeSettingsRow('Kunci profil ini', 'Kata sandi diminta tiap kali profil ini dibuka.', makeSwitch(lockState.profile, (on) => (on ? pufu.lock.configure({ profile: true }, '') : loosenLock({ profile: false }, 'Matikan kunci profil?', 'Siapa pun yang memakai komputer ini bisa membuka profil ini.')))),
        makeSettingsRow('Kunci otomatis', 'Saat komputer tidak disentuh. Tidak berlaku selama ada tab yang bersuara.', makeSelect([[0, 'Jangan'], [1, 'Setelah 1 menit'], [5, 'Setelah 5 menit'], [15, 'Setelah 15 menit'], [30, 'Setelah 30 menit']].map(([value, label]) => ({ value: String(value), label })), String(lockState.idle), async (value) => {
            const answer = await pufu.lock.configure({ idle: Number(value) }, '');
            if (!answer?.ok) loosenLock({ idle: Number(value) }, 'Longgarkan kunci otomatis?', '');
        })),
        makeSettingsRow('Kunci sekarang', 'Ctrl+Shift+L', settingButton('Kunci', lockNow)),
        makeSettingsRow('Kata sandi kunci', '', settingButton('Ganti', changeLockPassword)),
        makeSettingsRow('Hapus kunci', 'Melepas kunci profil dan semua situs.', settingButton('Hapus', () => loosenLock({ remove: true }, 'Hapus semua kunci?', 'Profil dan situsmu bisa dibuka lagi tanpa kata sandi.', true), true))));
    wrap.append(sectionTitle('Situs terkunci'), Object.assign(document.createElement('p'), { className: 'page-lead', textContent: 'Kata sandi diminta sekali, lalu situsnya terbuka sampai Flow ditutup atau dikunci lagi. Berlaku di profil ini, bukan di mode tamu atau browser lain.' }), card(lockedSiteList()));
}

document.addEventListener('DOMContentLoaded', () => {
    pufu.on.lockChanged(applyLock);
    if (pufu.config.locked) {
        const theme = pufu.config.look?.theme;
        document.body.classList.toggle('dark-theme', theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches));
        showLockScreen();
    } else resolveUnlocked();
    $('focus-btn').addEventListener('click', () => (lockState.focus?.strict ? stopFocus() : openPageView('guard')));
    setInterval(() => { if (lockState.profile && lockState.idle && !lockState.locked) pufu.lock.idle(); }, 15000);
});
