/* Warna dan gambar profil. Dipakai shell, beranda, dan pemilih profil; urutan warna disimpan sebagai nomor. */
const PROFILE_COLORS = ['#404040', '#2f6690', '#a4452c', '#3f7350', '#75508f', '#8d6212', '#0f766e', '#b4235a', '#3b4a8f', '#5c7c1e', '#c2570c', '#4a5a6a'];
const PROFILE_ICONS = {
    buku: 'M3 5h8v14H3zM13 5h8v14h-8z',
    rumah: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z',
    kerja: 'M8 4h8v4h5v12H3V8h5zM10 6v2h4V6z',
    game: 'M6 7h12a5 5 0 0 1 4 8l-1 3-4-3H7l-4 3-1-3a5 5 0 0 1 4-8z',
    musik: 'M9 4h11v12a3.500 3.500 0 1 1-3-3.400V8h-5v9a3.500 3.500 0 1 1-3-3.400z',
    hati: 'M12 21l-8-8a5 5 0 0 1 8-6 5 5 0 0 1 8 6z',
    bintang: 'M12 2l3 7 7 .6-5.400 4.800L18.500 22 12 18l-6.500 4 1.900-7.600L2 9.600 9 9z',
    bulan: 'M20 14A9 9 0 1 1 10 4a7 7 0 0 0 10 10z',
    petir: 'M13 2L5 14h6l-1 8 9-13h-6z',
    kamera: 'M4 7h4l2-3h4l2 3h4v13H4zM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    daun: 'M4 20C4 9 11 4 21 3c0 11-5 17-13 16l-2 2z',
    kode: 'M8 6l-6 6 6 6 2-2-4-4 4-4zM16 6l6 6-6 6-2-2 4-4-4-4z',
    tamu: 'M12 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM3 21c0-5 4-7 9-7s9 2 9 7z',
    privat: 'M7 4h10l2 6H5zM2 11h20v2H2zM7 14a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM17 14a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM10 16h4v1.500h-4z'
};

function fillAvatar(avatar, { name, color, icon }) {
    avatar.style.background = PROFILE_COLORS[color] || PROFILE_COLORS[0];
    const path = Object.hasOwn(PROFILE_ICONS, icon || '') ? PROFILE_ICONS[icon] : '';
    if (path) avatar.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" width="58%" height="58%" aria-hidden="true"><path d="${path}"/></svg>`;
    else avatar.textContent = Array.from(name)[0].toUpperCase();
}

function makeAvatar(profile, big) {
    const avatar = document.createElement('span');
    avatar.className = `avatar${big ? ' big' : ''}`;
    fillAvatar(avatar, profile);
    return avatar;
}

/** Baris profil untuk dipilih. */
function makeProfileRow(profile, note, onOpen) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'profile-row';
    row.setAttribute('aria-label', `Buka profil ${profile.name}${note ? `, ${note.toLowerCase()}` : ''}`);
    const text = document.createElement('span');
    text.append(Object.assign(document.createElement('strong'), { textContent: profile.name }), Object.assign(document.createElement('small'), { textContent: note }));
    row.append(makeAvatar(profile), text);
    row.addEventListener('click', onOpen);
    return row;
}

/** Bidang besar berwarna profil, dengan gambarnya terpotong di sudut. */
function paintProfileStage(stage, profile, note) {
    const mark = document.createElement('span');
    mark.className = 'stage-mark';
    mark.setAttribute('aria-hidden', 'true');
    fillAvatar(mark, profile);
    mark.style.background = '';
    stage.style.background = PROFILE_COLORS[profile.color] || PROFILE_COLORS[0];
    const text = document.createElement('div');
    text.append(Object.assign(document.createElement('strong'), { textContent: profile.name }), Object.assign(document.createElement('small'), { textContent: note }));
    stage.replaceChildren(mark, text);
}

const PRIVATE_PROFILE = { name: 'Privat', color: 4, icon: 'privat' };
const GUEST_PROFILE = { name: 'Tamu', color: 11, icon: 'tamu' };

/** Isi sebuah kotak dengan bidang berwarna akun: avatar putih, nama, dan bilah kipas di ujungnya. */
function paintAccount(box, profile, note) {
    const color = PROFILE_COLORS[profile.color] || PROFILE_COLORS[0];
    box.style.background = color;
    box.innerHTML = LOGO_MARK;
    const avatar = makeAvatar(profile);
    Object.assign(avatar.style, { background: '#fff', color });
    const text = document.createElement('span');
    text.append(Object.assign(document.createElement('strong'), { textContent: profile.name }), Object.assign(document.createElement('small'), { textContent: note }));
    box.append(avatar, text);
    return box;
}

const accountBanner = (profile, note) => paintAccount(Object.assign(document.createElement('div'), { className: 'account-banner' }), profile, note);
