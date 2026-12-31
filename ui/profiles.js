/* Flow Browser - tombol, panel, dan halaman profil */

let activeProfile = null;

function sendProfileToHome(webview) {
    try {
        if (activeProfile && webview.getURL().startsWith(HOME_PAGE)) webview.send('home-profile', { ...activeProfile, private: App.isPrivate || Boolean(webview.wind), guest: App.isGuest, look: homeLook() });
    } catch (error) { /* webview belum siap; dom-ready akan mengirim lagi */ }
}

async function refreshProfileButton() {
    const { current, items } = await pufu.profiles.list();
    const profile = App.isGuest ? GUEST_PROFILE : items.find((item) => item.id === current);
    if (!profile) return;
    activeProfile = profile;
    accounts = App.isPrivate || App.isGuest ? [] : items.filter((item) => item.lend);
    accounts.forEach(({ id, color }) => document.body.style.setProperty(`--login-${id}`, PROFILE_COLORS[color]));
    document.querySelectorAll('webview').forEach(({ id, login }) => { if (isAccount(login)) { const mark = tabElement(id)?.querySelector('.login-ke'); if (mark) { mark.textContent = loginMark(login); mark.title = mark.ariaLabel = loginNote(login); } } });
    document.querySelectorAll('webview').forEach(sendProfileToHome);
    LOGINS.slice(1).forEach((slot) => document.body.style.setProperty(`--login-${slot}`, PROFILE_COLORS[loginColor(slot)]));
    $('profile-btn').title = `Profil: ${profile.name} (Ctrl+Shift+M)`;
    $('profile-btn').replaceChildren();
    paintLogins();
    requestIdleCallback(() => sendTaskbarIcon(profile, App.isGuest || items.length > 1), { timeout: 3000 });
}

let taskbarMark = null;

/** Ikon taskbar: logo Flow dengan gambar profil di sudutnya. Hanya kalau profilnya lebih dari satu. */
async function sendTaskbarIcon({ name, color, icon }, many) {
    const mark = many ? JSON.stringify([name, color, icon]) : '';
    if (mark === taskbarMark) return;
    taskbarMark = mark;
    if (!many) { pufu.profiles.icon([]); return; }
    const logo = Object.assign(new Image(), { src: 'assets/logo.svg' });
    await Promise.all([logo.decode(), document.fonts.load('700 20px Inter')]);
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
    pufu.profiles.icon([16, 20, 24, 32, 40, 48, 64, 256].map((size) => {
        canvas.width = canvas.height = size;
        const r = size * .31, at = size - r;
        const circle = (radius) => { pen.beginPath(); pen.arc(at, at, radius, 0, 7); pen.fill(); };
        pen.drawImage(logo, 0, 0, size * .9, size * .9);
        pen.globalCompositeOperation = 'destination-out';
        circle(r + Math.max(1, size * .04));
        pen.globalCompositeOperation = 'source-over';
        pen.fillStyle = PROFILE_COLORS[color] || PROFILE_COLORS[0];
        circle(r);
        pen.fillStyle = '#fff';
        if (Object.hasOwn(PROFILE_ICONS, icon || '')) {
            const wide = r * 1.24;
            pen.setTransform(wide / 24, 0, 0, wide / 24, at - wide / 2, at - wide / 2);
            pen.fill(new Path2D(PROFILE_ICONS[icon]), 'evenodd');
        } else {
            pen.font = `700 ${r * 1.35}px Inter, sans-serif`;
            pen.textAlign = 'center';
            const letter = Array.from(name)[0].toUpperCase(), box = pen.measureText(letter);
            pen.fillText(letter, at, at + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
        }
        return [size, Array.from(atob(canvas.toDataURL().split(',')[1]), (byte) => byte.charCodeAt(0).toString(16).padStart(2, '0')).join('')];
    }));
}

/** Warna login lain tidak pernah sama dengan warna profilnya. */
const loginColor = (slot) => [1, 10, 3].filter((color) => color !== activeProfile.color)[LOGINS.indexOf(slot) - 1];
const loginAvatar = (slot) => makeAvatar(isAccount(slot) ? accountOf(slot) : slot ? { name: String(slot), color: loginColor(slot) } : App.isPrivate ? PRIVATE_PROFILE : activeProfile);

/** Satu gambar untuk tiap login yang tabnya terbuka; milik tab aktif di depan. Dipanggil tiap kali tab berubah. */
function paintLogins() {
    if (!activeProfile || !App.settings) return; // applyLook memanggil lagi setelah setelan dimuat.
    const button = $('profile-btn');
    const used = new Set(allTabIds().map((id) => $(id)?.login));
    const logins = App.settings.showLogins === false ? [0] : [0, ...[...LOGINS.slice(1), ...[...used].filter(isAccount)].filter((slot) => used.has(slot))];
    const own = activeWebview()?.login || 0;
    const state = `${logins} ${own}`;
    if (button.childElementCount && button.dataset.logins === state) return;
    button.dataset.logins = state;
    document.body.classList.toggle('many-logins', logins.length > 1);
    button.replaceChildren(...logins.map((slot) => {
        const avatar = loginAvatar(slot);
        avatar.classList.toggle('own', slot === own);
        if (slot) avatar.title = loginNote(slot);
        return avatar;
    }), Object.assign(document.createElement('span'), { className: 'profile-name', textContent: App.isPrivate ? 'Privat' : activeProfile.name }));
}

function closeProfilePanel() {
    $('profile-panel').classList.add('hidden');
    $('profile-btn').setAttribute('aria-expanded', 'false');
}

function profileMenuItem(label, onClick, mark, note) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-item';
    const text = document.createElement('span');
    text.className = 'profile-name';
    text.textContent = label;
    if (typeof mark === 'string') button.innerHTML = mark; else button.append(mark);
    button.append(text);
    if (note) button.append(Object.assign(document.createElement('span'), { className: 'menu-shortcut', textContent: note }));
    button.addEventListener('click', () => {
        closeProfilePanel();
        closeToolbarMenu();
        onClick();
    });
    return button;
}

/** Isi panel akun. Dipakai juga oleh menu titik tiga. */
async function accountNodes() {
    const { current, items } = await pufu.profiles.list();
    const active = App.isGuest ? activeProfile : items.find((item) => item.id === current);
    if (!active) return [];
    const box = (className, ...content) => { const node = document.createElement('div'); node.className = className; node.append(...content); return node; };

    const head = accountBanner(active, App.isPrivate ? 'Jendela privat' : App.isGuest ? 'Semua dihapus saat ditutup' : 'Sedang dipakai');
    if (!App.isGuest) head.append(Object.assign(document.createElement('button'), { type: 'button', textContent: 'Ubah', onclick: () => { closeProfilePanel(); closeToolbarMenu(); editProfile(active); } }));
    const others = items.filter((item) => item.id !== current).map((item) => profileMenuItem(item.name, () => pufu.profiles.open(item.id), makeAvatar(item), item.open ? 'Sedang terbuka' : item.locked ? 'Terkunci' : ''));
    const webview = activeWebview();
    const logins = otherLogins(webview).map((slot) => profileMenuItem(loginName(slot), () => openLogin(App.activeId, slot), loginAvatar(slot)));
    const modes = [
        ...(App.isPrivate ? [] : [profileMenuItem('Jendela privat', () => pufu.window.createNew({ private: true }), makeAvatar(PRIVATE_PROFILE))]),
        ...(App.isGuest ? [] : [profileMenuItem('Mode tamu', () => pufu.profiles.open('guest'), makeAvatar(GUEST_PROFILE))])];
    const ends = App.isGuest ? [profileMenuItem('Tutup mode tamu', () => pufu.window.close(), icon(ICONS.close, 16))] : [
        profileMenuItem('Tambah akun', addProfile, icon('<path d="M12 5v14M5 12h14"/>', 16)),
        profileMenuItem('Kelola akun', () => openPageView('profiles'), glyph('user', 16))];
    return [head, ...(logins.length ? [box('account-list', ...logins)] : []), ...(others.length ? [box('account-list', ...others)] : []), box('account-modes', ...modes), box('account-ends', ...ends)];
}

async function toggleProfilePanel() {
    const panel = $('profile-panel');
    if (!panel.classList.contains('hidden')) {
        closeProfilePanel();
        return;
    }
    closeToolbarMenu();
    closeFindBar();
    toggleDownloadPanel(false);
    panel.replaceChildren(...await accountNodes());
    if (!panel.childElementCount) return;
    panel.classList.remove('hidden');
    $('profile-btn').setAttribute('aria-expanded', 'true');
    panel.querySelector('button').focus();
}

const addProfile = () => editProfile(null);

function swatchRow(label, values, chosen, draw) {
    const field = document.createElement('div');
    field.className = 'vault-field';
    const box = document.createElement('div');
    box.className = 'swatches';
    const state = { value: chosen };
    const paint = () => box.replaceChildren(...values.map((value) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = button.ariaLabel = `${label}: ${typeof value === 'number' ? value + 1 : value || 'huruf'}`;
        button.setAttribute('aria-pressed', String(value === state.value));
        button.append(draw(value));
        button.addEventListener('click', () => { state.value = value; state.changed(); });
        return button;
    }));
    state.paint = paint;
    field.append(Object.assign(document.createElement('span'), { textContent: label }), box);
    return [field, state];
}

function editProfile(profile) {
    openPageView('profiles');
    const editing = profile || { name: '', color: Math.floor(Math.random() * PROFILE_COLORS.length), icon: '' };
    $('page-view-title').textContent = profile ? 'Ubah profil' : 'Tambah profil';
    // Mencegah daftar profil yang sedang dimuat menimpa formulir ini.
    activePage = 'profile-editor';
    $('page-view-actions').replaceChildren();
    $('page-view-body').replaceChildren();
    const wrap = narrowWrap($('page-view-body'));
    const card = document.createElement('div');
    card.className = 'card profile-editor';

    const name = Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', maxLength: 30, value: editing.name, placeholder: 'Nama, misalnya Sekolah' });
    const current = () => ({ name: name.value.trim() || 'P', color: colors.value, icon: icons.value });
    const [colorField, colors] = swatchRow('Warna', PROFILE_COLORS.map((_, index) => index), editing.color, (color) => makeAvatar({ ...current(), color }));
    const [iconField, icons] = swatchRow('Gambar', ['', ...Object.keys(PROFILE_ICONS).filter((icon) => !['tamu', 'privat'].includes(icon))], editing.icon || '', (icon) => makeAvatar({ ...current(), icon }));
    const stage = document.createElement('div');
    const paint = () => { colors.paint(); icons.paint(); stage.replaceChildren(accountBanner({ ...current(), name: name.value.trim() || 'Profil baru' }, 'Begini tampilnya nanti')); };
    colors.changed = icons.changed = paint;
    name.addEventListener('input', paint);
    paint();

    const back = () => { refreshProfileButton(); openPageView('profiles'); };
    const save = screenButton(profile ? 'Simpan' : 'Buat dan buka', async () => {
        if (!name.value.trim()) { toast('Isi dulu nama profilnya.'); name.focus(); return; }
        const ok = profile ? await pufu.profiles.update(profile.id, current()) : await pufu.profiles.create(current());
        if (!ok) toast('Profil gagal disimpan.');
        back();
    }, true);
    name.addEventListener('keydown', (event) => { if (event.key === 'Enter') save.click(); });
    const actions = document.createElement('div');
    actions.className = 'screen-actions';
    actions.append(save, screenButton('Batal', back));
    card.append(vaultField('Nama', name), colorField, iconField, actions);
    wrap.append(stage, card);
    name.focus();
}

async function removeProfile(profile) {
    const ok = await openDialog({
        title: `Hapus profil ${profile.name}?`,
        message: 'Login, bookmark, riwayat, dan pengaturan profil ini dihapus permanen. Berkas di folder unduhan tetap ada.',
        okText: 'Hapus',
        danger: true
    });
    if (ok !== true) return;
    const result = await pufu.profiles.remove(profile.id);
    toast(result === 'removed' ? `Profil ${profile.name} dihapus.`
        : result === 'locked' ? `${profile.name} terkunci. Buka profil itu dan hapus kuncinya dulu.`
        : result === 'busy' ? `Tutup dulu semua jendela ${profile.name}, lalu hapus lagi.`
            : 'Profil ini tidak bisa dihapus.');
    refreshActivePageView();
}

async function renderProfilesPage(body, actions) {
    actions.append(screenButton('Tambah profil', addProfile, true));
    const { current, items, picker } = await pufu.profiles.list();
    if (activePage !== 'profiles') return;

    body.replaceChildren();
    const wrap = narrowWrap(body);
    const lead = document.createElement('p');
    lead.className = 'page-lead';
    lead.textContent = 'Pakai profil berbeda untuk sekolah, pribadi, atau orang lain di komputer ini. Klik namanya untuk membuka. Profil bisa dikunci dengan kata sandi lewat menu, Kunci dan fokus.';

    const ask = makeSettingsRow('Tanyakan profil saat dibuka', 'Pemilih profil muncul kalau ada lebih dari satu profil.', makeSwitch(picker, (checked) => pufu.profiles.setPicker(checked)));
    const askCard = document.createElement('div');
    askCard.className = 'card';
    askCard.append(ask);

    const active = items.find((item) => item.id === current);
    const stage = active && accountBanner(active, 'Sedang dipakai di jendela ini');
    const list = Object.assign(document.createElement('div'), { className: 'card profile-list' });
    if (active) {
        const tools = Object.assign(document.createElement('div'), { className: 'stage-tools' });
        tools.append(Object.assign(document.createElement('button'), { type: 'button', textContent: 'Ubah nama dan warna', onclick: () => editProfile(active) }));
        stage.append(tools);
    }
    items.filter((item) => item !== active).forEach((profile) => {
        const line = document.createElement('div');
        const tools = document.createElement('div');
        tools.className = 'profile-tools';
        const tool = (label, onclick) => tools.append(Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick }));
        tool('Ubah', () => editProfile(profile));
        if (profile.id !== 'default') tool('Hapus', () => removeProfile(profile));
        line.append(makeProfileRow(profile, profile.open ? 'Sedang terbuka' : profile.locked ? 'Terkunci' : '', () => pufu.profiles.open(profile.id)), tools);
        list.append(line);
    });
    wrap.append(lead, ...(active ? [stage] : []), ...(list.childElementCount ? [sectionTitle('Profil lain'), list] : []), askCard);
}

document.addEventListener('DOMContentLoaded', () => {
    refreshProfileButton();
    $('profile-btn').addEventListener('click', toggleProfilePanel);
    $('profile-panel').addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        closeProfilePanel();
        $('profile-btn').focus();
    });
    document.addEventListener('mousedown', (event) => {
        if (!event.target.closest('#profile-panel, #profile-btn')) closeProfilePanel();
    });
    // Klik di halaman web tidak sampai ke shell, tapi membuat shell kehilangan fokus.
    window.addEventListener('blur', closeProfilePanel);
    // Nama atau warna bisa diubah dari jendela profil lain.
    window.addEventListener('focus', refreshProfileButton);
});
