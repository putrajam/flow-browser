/* Flow Browser - sambutan pertama kali. Tampil sebelum tab dibuat, supaya tidak ada beranda yang berkedip lewat. */

let onboardingStep = 0;

/* Adegan di atas tiap langkah. `gerak(jeda, dari)` memberi satu elemen gerak masuk sekali; tujuannya selalu tempat akhirnya. */
const gerak = (delay, from = '--y:14px') => `class="ada" style="--d:${delay}s;${from}"`;
const windowScene = (inner = '', bar = '') => `<div class="adegan-jendela"><header><i></i><i></i><i></i><b>${bar}</b></header><div>${inner}</div></div>`;
const ONBOARDING_SCENES = {
    kipas: () => `<div class="adegan-kipas">${LOGO_MARK}</div>`,
    jendela: () => miniWindow({ tabs: App.settings?.tabPosition || 'atas' }).outerHTML,
    cari: () => `<div class="adegan-cari"><p>${glyph('search', 20)}<span ${gerak(.15, '--x:-10px')}>resep nasi goreng</span></p><i ${gerak(.4)}></i><i ${gerak(.5)}></i></div>`,
    ai: () => `<div class="adegan-chat"><p ${gerak(.1, '--x:24px')}>Jelaskan inflasi pakai contoh warung</p><p ${gerak(.55, '--x:-24px')}>Kemarin gorengan 1.000, sekarang 1.500. Uangnya sama, dapatnya lebih sedikit.</p></div>`,
    agen: () => `<div class="adegan-baris"><span ${gerak(.1, '--x:-60px')}>${glyph('chat', 18)}Claude</span><u ${gerak(.35, '--s:.4')}>${glyph('bolt', 30)}</u>${windowScene(`<q></q><q></q><s ${gerak(.55, '--sx:0')}></s>`)}</div>`,
    alat: () => `<div class="adegan-baris">${keysOf('tools') ? `<div class="adegan-tombol">${keysOf('tools').split('+').map((key, index) => `<kbd ${gerak(.1 + index * .12, '--y:-22px')}>${key}</kbd>`).join('')}</div>` : ''}<div class="kisi alat">${[ICONS.translate, ICONS.read, ICONS.shot, ICONS.qr, ICONS.split, ICONS.pip, ICONS.link, ICONS.video].map((svg, index) => `<u ${gerak(.35 + index * .05, '--s:.5')}>${icon(svg, 20)}</u>`).join('')}</div></div>`,
    jalur: () => { const lanes = Number(App.settings?.downloadLanes) || 1; return `<div class="adegan-jalur"><u>${glyph('globe', 26)}</u><div>${Array.from({ length: lanes }, (_, index) => `<i ${gerak(.1 + (index * 7 % lanes) * .4 / lanes, '--sx:0')}></i>`).join('')}</div><u>${glyph('folder', 26)}</u></div>`; },
    bang: () => `<div class="adegan-baris"><kbd ${gerak(.1, '--x:-30px')}>!yt</kbd><u ${gerak(.35, '--s:.4')}>${icon(ICONS.arrow || '<path d="M4 12h15M13 6l6 6-6 6"/>', 26)}</u><span ${gerak(.55, '--x:-30px')}>${glyph('play', 30)}YouTube</span></div>`,
    video: () => windowScene(`<em>${glyph('play', 34)}</em><s ${gerak(.45, '--sx:0')}></s>`, `<u ${gerak(.2, '--y:-16px')}>${glyph('down', 13)}</u>`),
    extension: () => windowScene('<q></q><q></q><q></q>', ['puzzle', 'star', 'moon'].map((name, index) => `<u ${gerak(.15 + index * .14, '--y:44px;--r:50deg')}>${glyph(name, 13)}</u>`).join('')),
    performa: () => `<div class="adegan-batang">${[.95, .7, .45, .25].map((size, index) => `<span style="height:${size * 100}%"><i ${gerak(.1 + index * .12, '--sy:0')}></i></span>`).join('')}<div class="adegan-kipas">${LOGO_MARK}</div></div>`,
    angin: () => `<div class="adegan-baris angin"><span ${gerak(.1, '--x:-90px')}>${glyph('lock', 18)}Tab Angin<b>10m</b></span><u ${gerak(.4, '--x:-50px')}>${glyph('wind', 58)}</u></div>`,
    tautan: () => `<div class="adegan-baris"><div>${['chat', 'note', 'folder'].map((name, index) => `<span ${gerak(.1 + index * .13, '--x:-70px')}>${glyph(name, 18)}<s></s></span>`).join('')}</div>${windowScene('<q></q><q></q>')}</div>`,
    kunci: () => windowScene(`<em ${gerak(.2, '--s:.5')}>${glyph('lock', 40)}</em>`)
};

const ONBOARDING = [
    { scene: 'kipas', glyph: 'fan', title: 'Selamat datang di Flow.', text: 'Beberapa langkah pendek, satu hal di tiap langkah. Semuanya bisa diubah lagi di Pengaturan.', build: () => (pufu.config.isGuest ? [] : [
        languageRow(chooseLanguage), makeTranslateRow()]) },
    { scene: 'jendela', glyph: 'moon', title: 'Terang atau gelap?', text: 'Jendela ini langsung ikut berubah.', build: () => [modePick()] },
    { scene: 'jendela', glyph: 'drop', title: 'Pilih warnanya.', text: 'Warna tombol dan jendela. Warna lain bisa dibuat sendiri nanti.', build: () => {
        const presets = document.createElement('div');
        presets.append(presetGrid());
        presets.addEventListener('click', () => setTimeout(() => presets.replaceChildren(presetGrid())));
        return [presets];
    } },
    { scene: 'jendela', glyph: 'tabs', title: 'Tab di mana?', text: 'Di samping lebih lega kalau tabmu banyak.', build: () => {
        const pick = tabPlacePick();
        pick.addEventListener('click', () => setTimeout(drawOnboardingArt, 60));
        const bar = settingButton('', () => { setBookmarkBarVisible(!App.settings.bookmarkBarVisible); mark(); });
        const mark = () => { bar.textContent = `Bar bookmark: ${App.settings.bookmarkBarVisible ? 'tampil' : 'sembunyi'}`; bar.setAttribute('aria-pressed', String(App.settings.bookmarkBarVisible)); };
        bar.classList.add('onboarding-mini');
        mark();
        return [pick, bar];
    } },
    { scene: 'performa', glyph: 'fan', title: 'Seberapa kencang kipasnya?', text: 'Hemat untuk RAM kecil, Kencang untuk game dan komputer kuat.', build: () => [fanPick()] },
    { scene: 'cari', glyph: 'search', title: 'Mencari lewat apa?', text: 'Dipakai di kotak alamat dan beranda.', build: () => [
        onboardingChoice('Mesin pencari', Object.fromEntries(Object.entries(SEARCH_ENGINES).map(([id, { name }]) => [id, name])), () => App.settings.searchEngine, (value) => setSetting('searchEngine', value))] },
    { scene: 'ai', glyph: 'chat', title: 'Bertanya ke AI mana?', text: 'Jadi tombol di beranda. Akunnya tetap akunmu sendiri di situs itu.', build: () => [
        onboardingChoice('Tombol Tanya AI membuka', Object.fromEntries(Object.entries(AI_PROVIDERS).map(([id, { name }]) => [id, name])), () => App.settings.aiProvider, (value) => setSetting('aiProvider', value), (id) => siteIcon(AI_PROVIDERS[id].url))] },
    { scene: 'agen', glyph: 'bolt', title: 'Agen AI bisa memakai Flow.', text: 'Lewat MCP, Claude, Cursor, dan aplikasi AI lain bisa membuka situs, membaca, mengeklik, dan mengetik di tabnya sendiri. Sandi dan kartu tidak bisa diisinya.', build: () => {
        if (pufu.config.isGuest) return [];
        const row = document.createElement('div');
        row.className = 'choice-row';
        const allow = settingButton('', async () => { await setSetting('agentAccess', !App.settings.agentAccess); mark(); });
        const mark = () => { allow.textContent = App.settings.agentAccess ? 'Agen AI: diizinkan' : 'Agen AI: mati'; allow.setAttribute('aria-pressed', String(App.settings.agentAccess)); };
        row.append(allow, settingButton('Salin perintah Claude Code', copyAgentCommand));
        mark();
        return [row];
    } },
    { scene: 'alat', glyph: 'buttons', title: 'Satu tombol, banyak alat.', text: 'Tekan Alt+A di halaman mana pun, atau klik tombol Alat. Tanpa extension.', build: () => {
        const list = document.createElement('div');
        list.className = 'choice-row onboarding-tools';
        list.append(...[[ICONS.translate, 'Terjemahkan'], [ICONS.read, 'Mode baca'], [ICONS.shot, 'Tangkap layar'], [ICONS.qr, 'Buat kode QR'], [ICONS.split, 'Layar terbagi'], [ICONS.pip, 'Video mengambang'], [ICONS.link, 'Salin tautan bersih'], [ICONS.video, 'Unduh video']].map(([svg, name]) => {
            const item = Object.assign(document.createElement('span'), { textContent: name });
            item.insertAdjacentHTML('afterbegin', icon(svg, 16));
            return item;
        }));
        return [list];
    } },
    { scene: 'bang', glyph: 'bolt', title: 'Ketik !yt, langsung ke YouTube.', text: 'Tanda seru dan kode situs, namanya bang. Coba di sini.', build: () => {
        const box = document.createElement('div');
        box.className = 'bang-demo';
        const input = Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', value: '!yt lagu tidur', spellcheck: false });
        input.setAttribute('aria-label', 'Coba bang');
        const result = document.createElement('p');
        result.setAttribute('aria-live', 'polite');
        const show = () => {
            const bang = resolveBang(input.value, App.settings);
            if (!bang) result.textContent = `Mencari "${input.value.trim()}" di ${currentEngine().name}.`;
            else if (bang.clip !== undefined) result.textContent = 'Membuka pengunduh video untuk tautan itu.';
            else result.textContent = bang.query ? `Mencari "${bang.query}" di ${bang.name}.` : `Membuka ${bang.name}.`;
        };
        input.addEventListener('input', show);
        const examples = document.createElement('div');
        examples.className = 'choice-row';
        [['!ig kucing', 'Instagram'], ['!w Borobudur', 'Wikipedia'], ['!shopee sepatu', 'Shopee'], ['!ai jelaskan inflasi', 'AI pilihanmu']]
            .forEach(([text, name]) => examples.append(settingButton(name, () => { input.value = text; show(); })));
        box.append(input, result, examples);
        show();
        return [box];
    } },
    { scene: 'video', glyph: 'down', title: 'Unduh video dari halamannya.', text: 'Di YouTube, Instagram, TikTok, dan situs video lain, tombol unduh muncul di kotak alamat. Pemakaian pertama mengunduh alatnya, 23 MB.' },
    { scene: 'jalur', glyph: 'bolt', title: 'Unduhan lewat banyak jalur.', text: 'Berkas di atas 3 MB dibagi ke beberapa sambungan sekaligus, seperti IDM. Sudah ada di dalam Flow, tanpa aplikasi tambahan.', build: () => [
        onboardingChoice('Jumlah jalur unduhan', { 1: 'Mati', 4: '4 jalur', 8: '8 jalur', 16: '16 jalur' }, () => App.settings.downloadLanes, async (value) => { await setSetting('downloadLanes', Number(value)); drawOnboardingArt(); })] },
    { scene: 'angin', glyph: 'wind', title: 'Tab Angin: lewat, lalu hilang.', text: 'Ctrl+Shift+K membuka tab privat yang menutup dirinya sendiri setelah 10 menit. Riwayat dan cookie-nya tidak tersisa.' },
    { scene: 'extension', glyph: 'puzzle', title: 'Extension Chrome bisa dipasang.', text: 'Salin alamatnya dari Chrome Web Store, lalu buka menu, Extension, Dari tautan. Baca izin yang diminta sebelum mengaktifkan.' },
    { scene: 'tautan', glyph: 'globe', title: 'Jadikan browser utama?', text: 'Tautan dari WhatsApp, email, dan program lain langsung terbuka di Flow. Windows membuka halamannya, kamu yang memilih di sana.', build: () => [settingButton('Buka Setelan Windows', askDefaultBrowser)] },
    { scene: 'kunci', glyph: 'lock', title: 'Profil dan situs bisa dikunci.', text: 'Kata sandi diminta sebelum profil atau situs pilihanmu terbuka. Kalau mau memakainya, atur nanti di Pengaturan, Kunci dan fokus.' }
];

function onboardingChoice(label, options, read, write, icon) {
    const group = document.createElement('fieldset');
    const row = document.createElement('div');
    row.className = 'choice-row';
    const buttons = Object.entries(options).map(([value, name]) => {
        const button = settingButton(name, async () => { await write(value); mark(); });
        button.dataset.value = value;
        if (icon) button.prepend(Object.assign(new Image(), { src: icon(value), alt: '' }));
        return button;
    });
    const mark = () => buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.value === String(read()))));
    row.append(...buttons);
    group.setAttribute('aria-label', label);
    group.append(row);
    mark();
    return group;
}

function renderOnboarding() {
    const root = $('onboarding');
    const step = ONBOARDING[onboardingStep];
    const last = onboardingStep === ONBOARDING.length - 1;
    const progress = root.querySelector('.onboarding-progress');
    progress.replaceChildren(...ONBOARDING.map((_, index) => Object.assign(document.createElement('i'), { className: index <= onboardingStep ? 'done' : '' })));
    progress.setAttribute('aria-label', `Langkah ${onboardingStep + 1} dari ${ONBOARDING.length}`);
    const body = root.querySelector('.onboarding-body');
    const title = Object.assign(document.createElement('h1'), { textContent: step.title, tabIndex: -1 });
    title.insertAdjacentHTML('afterbegin', glyph(step.glyph, 26));
    body.replaceChildren(title, Object.assign(document.createElement('p'), { className: 'lead', textContent: step.text }), ...(step.build?.() || []));
    body.scrollTop = 0;
    root.querySelector('.onboarding-back').hidden = onboardingStep === 0;
    root.querySelector('.onboarding-skip').hidden = last;
    root.querySelector('.onboarding-next').textContent = onboardingStep === 0 ? 'Mulai' : last ? 'Mulai menjelajah' : 'Lanjut';
    if (onboardingStep) title.focus();
}

function goOnboarding(step) {
    if (!App.settings) return;
    if (step >= ONBOARDING.length) { closeOnboarding(); return; }
    $('onboarding')?.style.setProperty('--arah', (step < onboardingStep) === RTL ? 1 : -1);
    onboardingStep = step;
    renderOnboarding();
    drawOnboardingArt();
}

function drawOnboardingArt() {
    const art = document.querySelector('#onboarding .onboarding-art');
    if (!art?.clientWidth) return;
    const { scene } = ONBOARDING[onboardingStep];
    if (scene === 'kipas') drawTegel(art, { size: 40, seed: 11, blocks: ['kincir'], keep: (x) => Math.abs(x - .52) * 2.4 - .25 }); else art.replaceChildren();
    art.insertAdjacentHTML('beforeend', `<div class="adegan" aria-hidden="true">${ONBOARDING_SCENES[scene]()}</div>`);
}

function openOnboarding() {
    if ($('onboarding')) return;
    onboardingStep = 0;
    const root = document.createElement('section');
    root.id = 'onboarding';
    root.setAttribute('aria-label', 'Sambutan');
    root.innerHTML = `<div class="onboarding-card"><div class="onboarding-art"></div><div class="onboarding-progress" role="img"></div><div class="onboarding-body"></div><footer><button type="button" class="btn onboarding-back">Kembali</button><button type="button" class="btn onboarding-skip">Lewati</button><button type="button" class="btn onboarding-next"></button></footer></div>`;
    document.body.append(root);
    root.querySelector('.onboarding-back').addEventListener('click', () => goOnboarding(onboardingStep - 1));
    root.querySelector('.onboarding-skip').addEventListener('click', () => closeOnboarding());
    root.querySelector('.onboarding-next').addEventListener('click', () => goOnboarding(onboardingStep + 1));
    renderOnboarding();
    drawOnboardingArt();
}

function closeOnboarding() {
    if (!App.settings) return;
    $('onboarding')?.remove();
    // Baru saja ditawari di sambutan, jadi tawaran berikutnya seminggu lagi.
    App.settings.askDefaultAfter = Date.now() + 7 * 864e5;
    setSetting('welcomed', true);
    if (pufu.config.welcome) { pufu.config.welcome = false; pufu.window.welcomed(); }
    if (activeWebview()) focusHome(activeWebview());
}

let resolveOnboardingPainted;
const onboardingPainted = new Promise((resolve) => { resolveOnboardingPainted = resolve; });

document.addEventListener('DOMContentLoaded', () => {
    if (pufu.config.welcome) {
        const theme = pufu.config.look?.theme;
        document.body.classList.toggle('dark-theme', theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches));
        openOnboarding();
        // Dua bingkai: yang pertama menyusun, yang kedua memastikan sudah tergambar. Batas waktu untuk jendela yang tertutup.
        requestAnimationFrame(() => requestAnimationFrame(resolveOnboardingPainted));
        setTimeout(resolveOnboardingPainted, 600);
    }
    addEventListener('resize', () => { if (ONBOARDING[onboardingStep].scene === 'kipas') drawOnboardingArt(); });
});
