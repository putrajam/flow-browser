// Ikon situs disimpan sendiri, tab tidur (juga saat diminimalkan), tempel dan buka, Ctrl+Enter, tutup tab di kiri.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PORT = 9861, URL_ = (p) => `http://127.0.0.1:${PORT}/${p}`, mk = require('./alat');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let gagal = 0; const hits = {}; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, JSON.stringify(x)); };
http.createServer((q, r) => {
    const name = q.url.split('?')[0].slice(1); hits[name] = (hits[name] || 0) + 1;
    if (name === 'ikon.png') { r.setHeader('content-type', 'image/png'); return r.end(PNG); }
    if (name.startsWith('denyut')) return r.end('1');
    r.setHeader('content-type', 'text/html');
    const beat = name === 'kirim' ? "setInterval(()=>fetch('/denyut-kirim',{method:'POST',body:'x'}),1000)" : `setInterval(()=>fetch('/denyut-${name}'),500)`;
    r.end(`<title>${name}</title><link rel=icon href=/ikon.png>${name}<script>${beat}</script>`);
}).listen(PORT);
const A = mk('ikon' + Date.now() % 1e6, 9862, { welcomed: true, seenVersion: 'kini', sleepMinutes: 30 });
fs.writeFileSync(path.join(A.dir, 'Default/permission-preferences.json'), JSON.stringify({ [`http://localhost:${PORT}|notifications`]: 'allow' }));
const beats = async (name, ms = 2500) => { const old = hits[`denyut-${name}`] || 0; await A.sleep(ms); return (hits[`denyut-${name}`] || 0) - old; };
const asleep = (name) => `allTabIds().some(id=>(document.getElementById(id).pufuState.url||'').endsWith('/${name}')&&tabElement(id).classList.contains('asleep'))`;
const enter = (value, more) => A.ui(`(()=>{const go=navigateActive;let to=null;navigateActive=(v)=>{to=v};const i=document.getElementById('url-input');i.focus();i.value=${JSON.stringify(value)};omniFill=null;omniTyped=i.value;omniIndex=-1;i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...${JSON.stringify(more)}}));navigateActive=go;return to})()`);
(async () => {
    A.start(); await A.siap();
    ok('pengguna lama 30 menit menjadi 5', await A.ui('App.settings.sleepMinutes') === 5, await A.ui('App.settings.sleepMinutes'));
    for (const a of [URL_('kirim'), `http://localhost:${PORT}/kabar`, URL_('biasa'), URL_('dilihat')]) { await A.ui(`createTab('${a}')`); await A.sleep(1300); }

    // Ikon
    const icon = path.join(A.dir, 'Default/Ikon/i-127.0.0.1.png');
    ok('ikon tersimpan', fs.existsSync(icon));
    ok('ikon tab dari halaman', await A.sampai("document.querySelector('.tab.active .favicon, .tab:last-of-type .favicon').src.startsWith('data:image/png')"));
    ok('ikon tersaji untuk UI', await A.ui(`fetch(siteIcon('${URL_('x')}')).then(r=>r.status)`) === 200);
    ok('situs asing tanpa ikon', await A.ui("fetch(siteIcon('https://belum.contoh/')).then(r=>r.status)") === 404);
    ok('halaman web tidak bisa membaca ikon', await A.js('/dilihat', "fetch('http://pufu.localhost/ikon/127.0.0.1').then(r=>r.status).catch(()=>0)") !== 200);
    ok('tidak ada alamat ikon Google', await A.ui("![...document.images].some(i=>i.src.includes('google.com'))"));

    // Ctrl+Enter, tempel dan buka
    ok('Ctrl+Enter melengkapi', await enter('tokopedia', { ctrlKey: true }) === 'https://www.tokopedia.com/');
    ok('Ctrl+Enter pada alamat dibiarkan', await enter('a.id', { ctrlKey: true }) === 'a.id');
    ok('Enter biasa dibiarkan', await enter('tokopedia', {}) === 'tokopedia');
    ok('papan klip terbaca', await A.ui('pufu.tools.clipboard().then(t=>typeof t)') === 'string');
    // Isi papan klip pemilik tidak dibuka maupun ditimpa: jawabannya diganti di UI.
    const paste = (text) => A.ui(`(async()=>{const go=navigateActive,old=pufu.tools.clipboard;let to=null;navigateActive=(v)=>{to=v};pufu.tools.clipboard=async()=>${JSON.stringify(text)};await pasteAndGo();navigateActive=go;pufu.tools.clipboard=old;return to})()`);
    ok('tempel dan buka', await paste(' contoh.id/a\r\n ') === 'contoh.id/a'); ok('papan klip kosong', await paste('  ') === null);
    await A.ui("document.getElementById('url-input').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))"); await A.sleep(200);
    const menu = await A.ui("[...document.querySelectorAll('#shell-menu .menu-item')].map(x=>x.textContent)");
    ok('menu kotak alamat', menu.length >= 3, menu); await A.ui("document.getElementById('shell-menu').classList.add('hidden')");

    // Tidur: 0,02 menit supaya uji tidak menunggu lima menit; pemeriksanya tetap tiap 20 detik.
    ok('semua berdenyut', await beats('biasa') > 0 && await beats('kabar', 1500) > 0);
    await A.ui('void(App.settings.sleepMinutes=.02)');
    ok('tab latar tidur', await A.sampai(asleep('biasa'), 45000)); await A.sleep(1500);
    ok('denyutnya berhenti', await beats('biasa') === 0);
    ok('yang mengirim data tetap jalan', await beats('kirim') > 0); ok('yang boleh memberi kabar tetap jalan', await beats('kabar') > 0);
    ok('yang dilihat tetap jalan', await beats('dilihat') > 0);
    await A.ui('void pufu.window.minimize()');
    ok('diminimalkan: yang dilihat ikut tidur', await A.sampai(asleep('dilihat'), 45000)); await A.sleep(1500);
    ok('denyutnya berhenti', await beats('dilihat') === 0);
    spawn(path.join(__dirname, '../../target', process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe'), [`--user-data-dir=${A.dir}`, '--profile=default'], { env: { ...process.env, FLOW_LUAR: '1' }, stdio: 'ignore' });
    ok('dibuka lagi: bangun', await A.sampai(`!(${asleep('dilihat')})`)); ok('berdenyut lagi', await beats('dilihat') > 0);

    // Tutup di kiri
    const before = await A.ui('allTabIds().length'), id = await A.ui('allTabIds().at(-2)');
    await A.ui(`closeTabsToLeft('${id}')`);
    ok('tutup tab di kiri', await A.sampai(`allTabIds().length===2&&allTabIds()[0]==='${id}'`), [before, await A.ui('allTabIds().length')]);

    await A.ui('void pufu.history.clear()'); await A.sleep(500);
    ok('hapus riwayat ikut menghapus ikon', !fs.existsSync(icon));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
