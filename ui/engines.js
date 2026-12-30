/* Flow Browser - mesin pencari yang bisa ditambah, diubah, dan dihapus, serta browser utama Windows */

const ownEngines = () => App.settings.customBangs || [];

/** Pilihan mesin utama dan daftar mesin sendiri. Menggambar ulang dirinya, jadi halaman tidak melompat ke atas. */
function engineManager() {
    const box = Object.assign(document.createElement('div'), { className: 'engine-list' });
    const save = async (list, engine = App.settings.searchEngine) => {
        App.settings.customBangs = list;
        await setSetting('searchEngine', engine);
        paint();
    };
    const paint = () => {
        const engines = [...Object.entries(SEARCH_ENGINES).map(([value, { name }]) => ({ value, label: name })), ...ownEngines().map(({ key, name }) => ({ value: `bang:${key}`, label: name }))];
        box.replaceChildren(
            iconRow('search', makeSettingsRow('Mesin pencari utama', 'Dipakai di kotak alamat dan beranda.', makeSelect(engines, App.settings.searchEngine, (value) => save(ownEngines(), value)))),
            ...ownEngines().map((item) => makeListRow({
                faviconUrl: siteIcon(item.url.replace('%s', '')), title: item.name, sub: `!${item.key}   ${item.url}`,
                actions: [
                    ...(App.settings.searchEngine === `bang:${item.key}` ? [] : [{ label: 'Jadikan utama', onClick: () => save(ownEngines(), `bang:${item.key}`) }]),
                    { label: 'Ubah', onClick: () => edit(item) },
                    { label: 'Hapus', danger: true, onClick: () => save(ownEngines().filter((other) => other !== item), App.settings.searchEngine === `bang:${item.key}` ? 'google' : App.settings.searchEngine) }
                ]
            })),
            iconRow('star', makeSettingsRow('Mesin pencari sendiri', 'Situs apa saja yang punya pencarian. Kodenya bisa langsung dipakai, misalnya !toko sepatu.', settingButton('Tambah', () => edit()))));
    };
    const edit = (item) => {
        const field = (value, placeholder) => Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', value: value || '', placeholder, spellcheck: false, maxLength: 300 });
        const name = field(item?.name, 'Tokoku');
        const key = field(item?.key, 'toko');
        const url = field(item?.url, 'https://tokoku.id/cari?q=%s');
        const error = Object.assign(document.createElement('p'), { className: 'vault-error' });
        error.setAttribute('role', 'alert');
        const form = Object.assign(document.createElement('form'), { className: 'vault-card engine-form' });
        const buttons = Object.assign(document.createElement('div'), { className: 'vault-buttons' });
        const submit = Object.assign(settingButton('Simpan', () => { }), { type: 'submit' });
        buttons.append(submit, settingButton('Batal', paint));
        form.append(vaultField('Nama', name), vaultField('Kode', key), vaultField('Alamat pencarian, dengan %s di tempat kata kunci', url), error, buttons);
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const next = checkEngine({ name: name.value, key: key.value, url: url.value }, ownEngines().filter((other) => other !== item));
            if (next.error) { error.textContent = next.error; return; }
            const list = item ? ownEngines().map((other) => (other === item ? next : other)) : [...ownEngines(), next];
            save(list, item && App.settings.searchEngine === `bang:${item.key}` ? `bang:${next.key}` : App.settings.searchEngine);
        });
        box.replaceChildren(form);
        name.focus();
    };
    paint();
    return box;
}

function checkEngine({ name, key, url }, others) {
    const code = key.trim().replace(/^!/, '').toLowerCase();
    const address = url.trim();
    if (!/^[\w.-]+$/.test(code)) return { error: 'Kode hanya boleh huruf, angka, titik, atau garis, tanpa spasi.' };
    if (others.some((other) => other.key === code)) return { error: `Kode !${code} sudah dipakai.` };
    if (!address.includes('%s')) return { error: 'Cari sesuatu di situsnya, salin alamat hasilnya, lalu ganti kata kuncinya dengan %s.' };
    if (!/^https?:\/\//i.test(address) || !hostOf(address.replace('%s', ''))) return { error: 'Alamat harus diawali https:// dan nama situs yang benar.' };
    return { key: code, name: name.trim() || siteName(address.replace('%s', '')), url: address };
}

/* ---------------- Browser utama ---------------- */

async function askDefaultBrowser() {
    if (await pufu.browser.askDefault()) toast('Di jendela Setelan Windows, pilih Flow Browser, lalu tekan "Atur default".', 9000);
    else toast('Windows menolak pendaftarannya. Coba pasang ulang Flow.', 6000);
}

function defaultBrowserRow() {
    const button = settingButton('Jadikan utama', askDefaultBrowser);
    const row = makeSettingsRow('Browser utama Windows', 'Memeriksa.', button);
    const check = async () => {
        const ours = await pufu.browser.isDefault();
        row.querySelector('span').textContent = ours ? 'Tautan dari program lain sudah terbuka di Flow.' : 'Tautan dari WhatsApp, email, dan program lain belum terbuka di Flow.';
        button.disabled = ours;
    };
    check();
    // Pilihannya dibuat di Setelan Windows, jadi diperiksa lagi saat pengguna kembali ke sini.
    const again = () => { if (row.isConnected) check(); else removeEventListener('focus', again); };
    addEventListener('focus', again);
    return row;
}

/** Tawaran di awal. "Nanti" menunda seminggu, "Jangan tanya lagi" menghentikannya. */
async function offerDefaultBrowser() {
    if (App.isPrivate || App.isGuest || !App.settings.askDefault || Date.now() < App.settings.askDefaultAfter || await pufu.browser.isDefault()) return;
    askCard('Jadikan Flow browser utama?', 'Tautan dari WhatsApp, email, dan program lain langsung terbuka di sini.', [
        ['Jangan tanya lagi', () => setSetting('askDefault', false)],
        ['Nanti', () => setSetting('askDefaultAfter', Date.now() + 7 * 864e5)],
        ['Jadikan utama', () => { setSetting('askDefaultAfter', Date.now() + 7 * 864e5); askDefaultBrowser(); }]
    ]);
}
