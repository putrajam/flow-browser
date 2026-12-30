// Tab di samping: toolbar naik ke bar judul, alamat di tengah, dan tab yang hilang sepenuhnya. Juga tata letak dari kanan.
const http = require('http'), fs = require('fs'), path = require('path'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Halaman uji</title><body style="background:#9bd">x'); }).listen(9891, '127.0.0.1');
const A = mk('samping' + Date.now() % 1e6, 9892, { welcomed: true, seenVersion: 'kini', askDefault: false, tabPosition: 'samping', ...(process.env.TERANG ? { theme: 'light' } : {}) });
const gerak = (x, y) => A.on('index.html', 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
const kotak = (id) => A.ui(`(()=>{const b=document.querySelector('${id}').getBoundingClientRect();return [b.left,b.top,b.right,b.bottom].map(Math.round)})()`);
(async () => {
    A.start(); await A.siap(); await A.ui("createTab('http://127.0.0.1:9891/')"); await A.muat('9891'); await A.sleep(500);
    let [t, c, w] = [await kotak('.search-wrapper'), await kotak('#window-controls'), await kotak('#webview-container')], lebar = await A.ui('innerWidth');
    ok('kotak alamat sebaris dengan tombol jendela', t[1] < c[3] && t[3] <= 48 && t[2] < c[0], [t, c]);
    ok('kotak alamat di tengah', Math.abs((t[0] + t[2]) / 2 - lebar / 2) < 24 && t[2] - t[0] <= 720, [t, lebar]); ok('halaman naik', w[1] <= 48 + 36, w); A.shot('samping-ikon');
    for (const [nama, buka, id] of [['menu', "$('toolbar-menu-btn').click()", '#toolbar-menu-panel'], ['alat', "$('tools-btn').click()", '#tools-panel'], ['unduhan', "$('dl-toggle-btn').click()", '#dl-panel'], ['situs', "$('site-info-btn').click()", '#site-panel'], ['daftar tab', "$('tab-list-btn').click()", '#tabs-panel']]) {
        await A.ui(`void ${buka}`); await A.sleep(350); const p = await kotak(id); ok(`panel ${nama} di bawah toolbar`, p[1] >= 40 && p[1] < 70 && p[2] <= lebar && p[0] >= 0 && p[3] > p[1] + 40, p); if (nama === 'menu') A.shot('samping-menu'); await A.ui(`void ${buka}`); await A.ui('closeExtensionPanels()'); await A.sleep(150);
    }
    await A.ui("setSetting('sideAuto','hilang')"); await A.sleep(300); w = await kotak('#webview-container'); ok('hilang sepenuhnya', w[0] <= 6 && await A.ui("$('tabs-container').offsetWidth") === 6, w); A.shot('samping-hilang');
    await gerak(400, 20); await gerak(2, 300); await A.sleep(400); ok('muncul dari tepi, halaman diam', await A.ui("$('tabs-container').offsetWidth") === 210 && (await kotak('#webview-container'))[0] === w[0]); A.shot('samping-muncul');
    await gerak(600, 20); await A.sleep(600); ok('hilang lagi', await A.ui("$('tabs-container').offsetWidth") === 6);
    await A.ui("setSetting('sideAuto',false)"); await A.sleep(300); ok('selalu terbuka', (await kotak('#webview-container'))[0] >= 210); A.shot('samping-tetap');
    await A.ui("document.documentElement.dir='rtl'"); await A.sleep(300); const s = await kotak('#tabs-container'); ok('dari kanan: tab di sisi kanan, tombol jendela di kiri', s[2] === lebar && (await kotak('#window-controls'))[0] === 0, s); A.shot('samping-kanan'); await A.ui("document.documentElement.dir=''");
    await A.ui("setSetting('tabPosition','atas')"); await A.sleep(400); [t, w] = [await kotak('.search-wrapper'), await kotak('#title-bar')]; ok('tab di atas: toolbar kembali ke bawahnya', t[1] >= w[3] && await A.ui("$('toolbar').previousElementSibling.id") === 'title-bar', [t, w]); A.shot('atas');
    ok('alamat di tengah secara bawaan', await A.ui("getComputedStyle($('url-view')).textAlign") === 'center');
    await A.stop(); console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log('GAGAL', e); process.exit(1); });
