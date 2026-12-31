// Tab baru, latar, menu aplikasi, pengaturan per bagian, Performa, Tab Angin, dan pindahan setelan dari 3.3.
const http = require('http'), fs = require('fs'), path = require('path');
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, v ? '' : JSON.stringify(x)); };
const A = require('./alat')('flow' + Date.now() % 1e6, 9896, { welcomed: true, seenVersion: '', homeLayout: 'kiri', showHome: true, searchEngine: 'google' });
http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'uji=1; path=/' }); r.end(`<title>situs ${q.url}</title><body>${q.headers.cookie || 'tanpa'}<a id=a target=_blank href=/dua>dua</a>`); }).listen(9897);
const S = 'http://127.0.0.1:9897/';
(async () => {
    A.start(); await A.siap(); await A.ui("document.getElementById('dialog-cancel')?.click()"); await A.sleep(500);
    const s = await A.ui('({l:App.settings.homeLayout,h:App.settings.showHome,a:App.settings.homeApps,n:App.settings.searchEngine})');
    ok('pindahan 3.3: tengah, tanpa tombol beranda, pilihan lain utuh', s.l === 'tengah' && !s.h && s.a === 'google' && s.n === 'google', s);
    A.shot('baru-tegel');
    await A.js('home.html', "document.getElementById('apps-btn').click()"); await A.sleep(1500);
    ok('titik tiga: Google', (await A.js('home.html', "document.querySelector('#apps nav').innerText")).includes('Gmail')); A.shot('baru-google');
    await A.js('home.html', "document.querySelector('[data-apps=pufutara]').click()"); await A.sleep(500);
    ok('pindah ke Pufutara dan diingat', await A.ui("App.settings.homeApps==='pufutara'"));
    await A.js('home.html', "document.body.click();document.getElementById('paint-btn').click()"); await A.sleep(400);
    await A.js('home.html', "[...document.querySelectorAll('#paint-list button')].find(b=>b.textContent==='Kipas').click()"); await A.sleep(900); A.shot('baru-kipas');
    ok('latar dari tab baru tersimpan', await A.ui("App.settings.homeBackground==='kipas'"));
    for (const nama of ['Laut', 'Aurora']) { await A.js('home.html', `[...document.querySelectorAll('#paint-list button')].find(b=>b.textContent==='${nama}').click()`); await A.sleep(700); A.shot('baru-' + nama); }
    await A.ui("setFromHome('searchEngine=bing')"); ok('beranda tidak bisa mengubah setelan lain', await A.ui("App.settings.searchEngine==='google'"));

    await A.js('home.html', "document.body.click();document.querySelector('.more').click()"); await A.sleep(200); A.shot('baru-menu');
    await A.js('home.html', "document.querySelector('.site-menu button').click();document.getElementById('new-name').value='Diubah';document.getElementById('new-url').value='contoh.com';document.getElementById('add-form').requestSubmit()"); await A.sleep(200);
    const pin = () => A.js('home.html', "JSON.parse(localStorage.getItem('pufu-shortcuts')).map(s=>s.name+s.url).join()"); const p1 = await pin(); ok('pin diedit di tempat', p1.startsWith('Diubahhttps://contoh.com'), p1);
    await A.js('home.html', "document.querySelector('.more').click();document.querySelectorAll('.site-menu button')[1].click()"); await A.sleep(200); ok('pin dihapus', !(await pin()).includes('Diubah'));
    const c = await A.js('home.html', "(()=>{const b=document.getElementById('note').getBoundingClientRect();return Math.abs(b.x+b.width/2-document.documentElement.clientWidth/2)})()"); ok('catatan di tengah', c < 2, c);

    await A.ui("void handleCommand('settings')"); await A.sleep(800);
    const bagian = await A.ui("[...document.querySelectorAll('.settings-page nav button')].map(b=>b.textContent)"); ok('sebelas bagian dan tiga halaman, dikelompokkan', bagian.length === 14 && await A.ui("document.querySelectorAll('.settings-page nav .section-title').length") === 3, bagian);
    for (const [i, nama] of bagian.slice(0, 11).entries()) {
        await A.ui(`document.querySelectorAll('.settings-page nav button')[${i}].click()`); await A.sleep(450);
        const r = await A.ui("(()=>{const p=[...document.querySelectorAll('.settings-page section')].filter(x=>!x.hidden);const rows=[...p[0].querySelectorAll('.settings-row')];return{n:p.length,tanpaIkon:rows.filter(r=>!r.querySelector('.row-glyph svg, .memory-fan svg')).length,lebar:document.getElementById('page-view-body').scrollWidth-document.getElementById('page-view-body').clientWidth}})()");
        ok('bagian ' + nama, r.n === 1 && !r.tanpaIkon && r.lebar <= 0, r); A.shot('setelan-' + i);
    }
    await A.ui("void openSettingsAt('performa')"); await A.sleep(500); await A.ui("document.querySelector('.settings-page section:not([hidden]) [data-value=hemat]').click()"); await A.sleep(500);
    ok('kipas Hemat', await A.ui("App.settings.sleepMinutes===1&&App.settings.memoryLimit===1024&&fanSpeed()==='hemat'"));
    ok('grafis terbaca', /WebGL 2 menyala/.test(await A.ui('graphicsText()')), await A.ui('graphicsText()'));
    await A.ui("(()=>{const i=document.querySelector('.settings-page nav input');i.value='iklan';i.dispatchEvent(new Event('input'))})()"); await A.sleep(200);
    ok('cari di semua bagian', await A.ui("[...document.querySelectorAll('.settings-page .settings-row')].filter(r=>r.offsetParent).length>=2")); A.shot('setelan-cari');
    await A.ui("void handleCommand('about')"); await A.sleep(700); A.shot('tentang');

    await A.ui(`void createTab('${S}biasa')`); await A.muat(S + 'biasa'); await A.sleep(400);
    await A.ui("void handleCommand('wind-tab')"); await A.sleep(1800); A.shot('angin');
    ok('beranda Tab Angin', (await A.js('p=2', 'document.title')) === 'Tab Angin');
    await A.ui(`navigateActive('${S}angin')`); await A.muat(S + 'angin'); await A.sleep(500);
    ok('cookie terpisah', (await A.js(S + 'angin', 'document.body.innerText')).startsWith('tanpa'));
    await A.js(S + 'angin', "document.getElementById('a').click()"); await A.sleep(1800);
    ok('tab dari Tab Angin ikut privat', await A.ui("!!activeWebview().wind&&safeUrl(activeWebview()).endsWith('/dua')"));
    ok('tanpa riwayat', !(await A.ui('pufu.history.list()')).some((h) => /angin|dua/.test(h.url)) && (await A.ui('pufu.history.list()')).some((h) => /biasa/.test(h.url)));
    await A.ui('saveTabs()'); await A.sleep(300); ok('tidak masuk sesi', !fs.readFileSync(path.join(A.dir, 'Default/session.json'), 'utf8').includes('/angin'));
    ok('tidak bisa dibuka lagi setelah ditutup', await A.ui("(()=>{const n=App.closed?.length;closeTab(App.activeId);return App.closed?.length===n})()"));
    // Waktu habis: jam dimajukan.
    await A.ui('(()=>{const asli=Date.now;Date.now=()=>asli()+11*60000;setTimeout(()=>{Date.now=asli},7000)})()'); ok('hilang sendiri', await A.sampai("!allTabIds().some(id=>tabEntry(id).webview.wind)", 9000));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); try { A.shot('flow-gagal'); } catch {} process.exit(1); });
