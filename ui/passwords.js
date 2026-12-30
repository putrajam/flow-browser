/* Flow Browser - halaman kata sandi (brankas terenkripsi) */

function vaultField(labelText, input) {
    const label = document.createElement('label');
    label.className = 'vault-field';
    const span = document.createElement('span');
    span.textContent = labelText;
    label.append(span, input);
    return label;
}

function passwordInput(placeholder) {
    const input = document.createElement('input');
    input.type = 'password';
    input.className = 'text-input';
    input.autocomplete = 'off';
    input.spellcheck = false;
    if (placeholder) input.placeholder = placeholder;
    return input;
}

function renderVaultSetup(wrap) {
    const card = document.createElement('div');
    card.className = 'card vault-card';

    const lead = document.createElement('p');
    lead.className = 'page-lead';
    lead.textContent = 'Buat kata sandi utama. Semua sandi dikunci dengannya dan tak bisa dibuka tanpa itu, bahkan oleh program lain di komputer ini. Lupa kata sandi utama = semua sandi hilang dan tidak bisa dipulihkan.';

    const first = passwordInput('Minimal 8 karakter');
    const second = passwordInput('Ketik ulang');
    const error = document.createElement('p');
    error.className = 'vault-error';

    const submit = screenButton('Buat kata sandi utama', async () => {
        error.textContent = '';
        if (first.value.length < 8) { error.textContent = 'Kata sandi utama minimal 8 karakter.'; return; }
        if (first.value !== second.value) { error.textContent = 'Dua isian tidak sama.'; return; }
        if (await pufu.vault.setup(first.value)) { toast('Brankas sandi dibuat.'); refreshActivePageView(); }
        else error.textContent = 'Gagal membuat brankas.';
    }, true);

    second.addEventListener('keydown', (event) => { if (event.key === 'Enter') submit.click(); });
    card.append(lead, vaultField('Kata sandi utama', first), vaultField('Ulangi', second), error, submit);
    wrap.append(card);
    first.focus();
}

function renderVaultUnlock(wrap) {
    const card = document.createElement('div');
    card.className = 'card vault-card';

    const lead = document.createElement('p');
    lead.className = 'page-lead';
    lead.textContent = 'Masukkan kata sandi utama untuk membuka brankas.';

    const input = passwordInput('Kata sandi utama');
    const error = document.createElement('p');
    error.className = 'vault-error';

    const submit = screenButton('Buka', async () => {
        error.textContent = '';
        if (await pufu.vault.unlock(input.value)) { toast('Brankas terbuka.'); refreshActivePageView(); }
        else { error.textContent = 'Kata sandi utama salah.'; input.select(); }
    }, true);

    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') submit.click(); });
    card.append(lead, vaultField('Kata sandi utama', input), error, submit);
    wrap.append(card);
    input.focus();
}

function openLoginForm(entry) {
    const body = $('page-view-body');
    const actions = $('page-view-actions');
    body.replaceChildren();
    actions.replaceChildren();
    const wrap = narrowWrap(body);

    const card = document.createElement('div');
    card.className = 'card vault-card';
    const title = document.createElement('div');
    title.className = 'section-title';
    title.textContent = entry ? 'Ubah sandi' : 'Tambah sandi';

    const origin = document.createElement('input');
    origin.type = 'text';
    origin.className = 'text-input';
    origin.placeholder = 'https://contoh.com';
    origin.value = entry ? entry.origin : '';

    const username = document.createElement('input');
    username.type = 'text';
    username.className = 'text-input';
    username.placeholder = 'Nama pengguna atau email';
    username.value = entry ? entry.username : '';

    const password = passwordInput('Sandi');
    const show = document.createElement('button');
    show.type = 'button';
    show.className = 'row-action';
    show.textContent = 'Lihat';
    show.addEventListener('click', () => {
        password.type = password.type === 'password' ? 'text' : 'password';
        show.textContent = password.type === 'password' ? 'Lihat' : 'Sembunyikan';
    });
    const passwordRow = document.createElement('div');
    passwordRow.className = 'vault-password-row';
    passwordRow.append(password, show);

    if (entry) pufu.vault.reveal(entry.id).then((value) => { password.value = value || ''; });

    const error = document.createElement('p');
    error.className = 'vault-error';

    const save = screenButton('Simpan', async () => {
        error.textContent = '';
        if (!password.value) { error.textContent = 'Sandi tidak boleh kosong.'; return; }
        if (entry) await pufu.vault.update(entry.id, { origin: origin.value.trim(), username: username.value.trim(), password: password.value });
        else await pufu.vault.add({ origin: origin.value.trim(), username: username.value.trim(), password: password.value });
        toast('Sandi disimpan.');
        openPageView('passwords');
    }, true);
    const cancel = screenButton('Batal', () => openPageView('passwords'));

    const buttons = document.createElement('div');
    buttons.className = 'vault-buttons';
    buttons.append(save, cancel);

    card.append(title, vaultField('Alamat situs', origin), vaultField('Nama pengguna', username), vaultField('Sandi', passwordRow), error, buttons);
    wrap.append(card);
    origin.focus();
}

/** CSV dengan tanda kutip, seperti ekspor Chrome, Edge, Firefox, dan Bitwarden. */
function parseCsv(text) {
    const rows = [[]];
    let [cell, quoted] = ['', false];
    for (let i = text.charCodeAt(0) === 0xFEFF ? 1 : 0; i < text.length; i += 1) {
        const char = text[i];
        if (quoted) { if (char !== '"') cell += char; else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; }
        else if (char === '"') quoted = true;
        else if (char === ',' || char === '\n') { rows.at(-1).push(cell); cell = ''; if (char === '\n') rows.push([]); }
        else if (char !== '\r') cell += char;
    }
    rows.at(-1).push(cell);
    return rows.filter((row) => row.length > 1);
}

function loginsFromCsv(text) {
    const [head = [], ...rows] = parseCsv(text);
    const column = (...names) => head.findIndex((name) => names.includes(name.trim().toLowerCase()));
    const [url, username, password] = [column('url', 'login_uri', 'website'), column('username', 'login_username', 'user'), column('password', 'login_password')];
    if (url < 0 || password < 0) return null;
    return rows.filter((row) => /^https?:\/\//.test(row[url]) && URL.canParse(row[url]) && row[password]).map((row) => ({ origin: new URL(row[url]).origin, username: row[username] || '', password: row[password] }));
}

function importLogins() {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv' });
    input.addEventListener('change', async () => {
        const logins = input.files[0] && loginsFromCsv(await input.files[0].text());
        if (!logins?.length) { toast('Berkas itu bukan ekspor sandi yang dikenal. Kolomnya harus memuat url, username, dan password.', 6000); return; }
        const known = new Set((await pufu.vault.list()).map(({ origin, username }) => `${origin}|${username}`));
        const fresh = logins.filter(({ origin, username }) => !known.has(`${origin}|${username}`));
        for (const login of fresh) await pufu.vault.add(login);
        refreshActivePageView();
        openDialog({ title: `${fresh.length} sandi diimpor`, message: `${logins.length - fresh.length} dilewati karena sudah ada. Hapus berkas CSV-nya sekarang: isinya sandi yang bisa dibaca siapa saja.`, okText: 'Mengerti' });
    });
    input.click();
}

async function renderVaultList(wrap, actions) {
    actions.append(
        screenButton('Impor CSV', importLogins),
        screenButton('Tambah sandi', () => openLoginForm(null), true),
        screenButton('Kunci', async () => { await pufu.vault.lock(); refreshActivePageView(); })
    );

    const entries = await pufu.vault.list();
    if (activePage !== 'passwords') return;

    const lead = document.createElement('p');
    lead.className = 'page-lead';
    lead.textContent = 'Sandi tersimpan terenkripsi. Saat kamu login di sebuah situs, Flow menawarkan menyimpannya, lalu mengisinya otomatis saat kamu kembali.';
    wrap.append(lead);

    if (!entries.length) {
        wrap.append(makeEmptyState('Belum ada sandi tersimpan.'));
    } else {
        const card = document.createElement('div');
        card.className = 'card';
        entries.forEach((entry) => {
            card.append(makeListRow({
                faviconUrl: faviconUrlFor(entry.origin || `https://${entry.host}`),
                title: entry.host || entry.origin,
                sub: entry.username || '(tanpa nama pengguna)',
                actions: [
                    { label: 'Salin', onClick: async () => { await pufu.page.copyText(await pufu.vault.reveal(entry.id) || ''); toast('Sandi disalin. Tempel segera; papan klip bisa dibaca aplikasi lain.'); } },
                    { label: 'Ubah', onClick: () => openLoginForm(entry) },
                    { label: 'Hapus', danger: true, onClick: async () => {
                        const ok = await openDialog({ title: `Hapus sandi ${entry.host}?`, message: 'Sandi ini dihapus permanen dari brankas.', okText: 'Hapus', danger: true });
                        if (ok === true) { await pufu.vault.remove(entry.id); refreshActivePageView(); }
                    } }
                ]
            }));
        });
        wrap.append(card);
    }

    const changeBtn = document.createElement('button');
    changeBtn.className = 'btn';
    changeBtn.type = 'button';
    changeBtn.textContent = 'Ganti kata sandi utama';
    changeBtn.style.marginTop = '20px';
    changeBtn.addEventListener('click', changeMasterPassword);
    wrap.append(changeBtn);
}

async function changeMasterPassword() {
    const old = await openDialog({ title: 'Ganti kata sandi utama', message: 'Masukkan kata sandi utama sekarang.', input: true, okText: 'Lanjut' });
    if (typeof old !== 'string') return;
    const next = await openDialog({ title: 'Kata sandi utama baru', message: 'Minimal 8 karakter. Catat baik-baik; lupa = semua sandi hilang.', input: true, okText: 'Simpan' });
    if (typeof next !== 'string') return;
    if (next.length < 8) { toast('Gagal: kata sandi baru minimal 8 karakter.'); return; }
    toast(await pufu.vault.changeMaster(old, next) ? 'Kata sandi utama diganti.' : 'Gagal: kata sandi utama sekarang salah.');
}

async function renderPasswordsPage(body, actions) {
    const status = await pufu.vault.status();
    if (activePage !== 'passwords') return;
    body.replaceChildren();
    const wrap = narrowWrap(body);
    if (!status.exists) renderVaultSetup(wrap);
    else if (!status.unlocked) renderVaultUnlock(wrap);
    else await renderVaultList(wrap, actions);
}

// Bilah tawaran "simpan sandi" setelah login. Password tidak pernah ada di sini,
// hanya tokennya; main yang menyimpan isi aslinya setelah kamu setuju.
function vaultSaveBar(payload) {
    const container = $('toast-container');
    if (!container) return;
    const card = document.createElement('div');
    card.className = 'toast restore';

    const title = document.createElement('strong');
    title.textContent = payload.update ? `Perbarui sandi ${payload.host}?` : `Simpan sandi ${payload.host}?`;
    const sub = document.createElement('p');
    sub.textContent = payload.username || '(tanpa nama pengguna)';

    const answer = (label, className, run) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.textContent = label;
        button.addEventListener('click', () => { card.remove(); run(); });
        return button;
    };
    const buttons = document.createElement('div');
    buttons.append(
        answer('Tidak', 'permission-btn secondary', () => pufu.vault.saveDismiss(payload.token)),
        answer('Simpan', 'permission-btn primary', async () => {
            await pufu.vault.saveConfirm(payload.token);
            toast('Sandi disimpan di brankas.');
            if (activePage === 'passwords') refreshActivePageView();
        })
    );
    card.append(title, sub, buttons);
    container.prepend(card);
    setTimeout(() => card.remove(), 20000);
}

document.addEventListener('DOMContentLoaded', () => {
    pufu.on.vaultSaveOffer(vaultSaveBar);
    pufu.on.vaultChanged(() => { if (activePage === 'passwords') refreshActivePageView(); });
});
