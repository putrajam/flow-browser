// Bahasa yang diunduh: dipilih dari sambutan, gagal unduh tidak mengubah apa pun, kamus rusak ditolak, kamus versi lama tetap dipakai, dan tampilannya muat.
// Pakai: node bahasa-lain.js [kode,kode] [port]. Bawaannya de,ar,ja.
const http = require('http'), fs = require('fs'), path = require('path'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, v ? '' : JSON.stringify(x)); };
const port = Number(process.argv[3]) || 9941, sumber = path.join(__dirname, '../../bahasa');
const hash = Object.fromEntries(fs.readFileSync(path.join(sumber, 'daftar.tsv'), 'utf8').trim().split('\n').map((b) => b.trim().split('\t')));
const kata = (kode) => new Map(fs.readFileSync(path.join(sumber, kode + '.tsv'), 'utf8').split('\n').map((b) => b.split('\t')));
let mode = 'mati'; const diminta = [];
http.createServer((q, r) => { const m = q.url.match(/^\/bahasa\/([\w-]+)-([0-9a-f]{8})\.tsv/); diminta.push(q.url); if (!m || mode === 'mati' || hash[m[1]].slice(0, 8) !== m[2]) { r.writeHead(404); return r.end(); } r.end(mode === 'rusak' ? 'palsu' : fs.readFileSync(path.join(sumber, m[1] + '.tsv'))); }).listen(port + 1);
const foto = async (nama, di = 'index.html') => { if (process.env.FOTO) fs.writeFileSync(path.join(__dirname, '../../target/uji/foto', nama + '.png'), Buffer.from((await A.on(di, 'Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
let A;
(async () => {
    A = mk('lain' + Date.now() % 1e6, port); const env = { PUFUTARA_FEED: `http://127.0.0.1:${port + 1}/pembaruan.json` };
    const bahasa = path.join(A.dir, 'Bahasa'), daftar = (process.argv[2] || 'de,ar,ja').split(',');
    const pilih = (kode) => A.ui(`(()=>{const s=document.querySelector('.onboarding-body select');s.value='${kode}';s.dispatchEvent(new Event('change'))})()`);
    A.start(env); await A.siap();
    ok('22 pilihan', await A.ui("document.querySelector('.onboarding-body select').options.length") === 22);
    for (mode of ['mati', 'rusak']) { await pilih(daftar[0]); await A.sleep(1500); ok('unduhan ' + mode + ' ditolak, pilihan kembali', await A.ui("App.settings.language==='en'&&document.querySelector('.onboarding-body select').value==='en'") && !fs.existsSync(bahasa)); }
    mode = 'jalan'; await pilih(daftar[0]); await A.sleep(4000); await A.siap();
    for (const kode of daftar) {
        if (kode !== daftar[0]) { await A.ui(`void chooseLanguage('${kode}')`); await A.sleep(4000); await A.siap(); }
        const w = kata(kode), lang = { jw: 'jv', tl: 'fil' }[kode] || kode;
        if (await A.ui("!!document.getElementById('onboarding')")) { ok(kode + ' sambutan', await A.ui("document.querySelector('.onboarding-body h1').textContent") === w.get('Selamat datang di Flow.'));
            const n = await A.ui('ONBOARDING.length'); for (let i = 0; i < n; i++) { const r = await A.ui("(()=>{const b=document.querySelector('.onboarding-body');return [b.scrollHeight-b.clientHeight,b.scrollWidth-b.clientWidth,getComputedStyle(b).overflowY]})()"); ok(`${kode} sambutan ${i + 1} muat`, (r[0] <= 0 || r[0] <= 40 && r[2] === 'auto') && r[1] <= 0, r); await A.ui("void document.querySelector('.onboarding-next').click()"); await A.sleep(150); } await A.sleep(2500); }
        ok(kode + ' terpasang', await A.ui('document.documentElement.lang') === lang && await A.ui("document.title!==undefined&&App.settings.language") === kode);
        await A.ui('void createTab()'); for (let i = 0; i < 20 && !(await A.sleep(300), await A.js('home.html', "document.getElementById('greeting')?.textContent").catch(() => '')); i++);
        const jam = await A.js('home.html', "[document.getElementById('greeting').textContent,document.getElementById('date').textContent]");
        ok(kode + ' sapaan', [...w.values()].includes(jam[0]) && jam[1].length > 5, jam); await foto(kode + '-beranda', 'home.html');
        for (const id of await A.ui('settingSections().map(s=>s.id)')) {
            await A.ui(`void openPageView('settings','${id}')`); await A.sleep(350); await A.ui(`void document.querySelector('[data-section="${id}"]')?.click()`); await A.sleep(250);
            const r = await A.ui("({potong:[...document.querySelectorAll('.settings-row button,.settings-row select,[data-section]')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>e.textContent.slice(0,60)),lebar:document.documentElement.scrollWidth-innerWidth})");
            ok(`${kode} pengaturan ${id}`, !r.potong.length && r.lebar <= 0, r); if (['main', 'look', 'utama', 'tampilan'].includes(id)) await foto(`${kode}-${id}`);
        }
        await A.ui("void $('toolbar-menu-btn')?.click()"); await A.sleep(400); await foto(kode + '-menu'); await A.ui('closeToolbarMenu()');
        const e = await A.ui("pufu.tools.dnsTest('bukan alamat')"); ok(kode + ' pesan dari Rust', e.error === w.get('Alamat harus diawali https://.'), e);
    }
    // Setelah Flow diperbarui, kamus yang cocok belum ada: yang lama dipakai dulu, yang baru datang untuk pembukaan berikutnya.
    const k = daftar.at(-1), baru = path.join(bahasa, `${k}-${hash[k].slice(0, 8)}.tsv`), lama = path.join(bahasa, `${k}-00000000.tsv`);
    await A.stop(); fs.renameSync(baru, lama); A.start(env); await A.siap(); await A.sleep(1500);
    ok('kamus lama dipakai sementara', await A.ui('document.documentElement.lang') === ({ jw: 'jv', tl: 'fil' }[k] || k) && (await A.ui("pufu.tools.dnsTest('x')")).error === kata(k).get('Alamat harus diawali https://.'));
    ok('kamus baru menggantikan yang lama', fs.existsSync(baru) && !fs.existsSync(lama));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch(async (e) => { console.log(e); await A.stop().catch(() => 0); process.exit(1); });
