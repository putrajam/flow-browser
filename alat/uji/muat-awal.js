// Halaman pertama dimuat dan tampil sebelum UI siap, lalu diambil alih UI tanpa dimuat ulang.
const http = require('http'); const A = require('./alat')('awal' + Date.now() % 1e6, 9891, { welcomed: true, seenVersion: '9', askDefault: false, restoreMode: 'otomatis' });
let minta = 0, tanya = false; http.createServer((q, r) => { if (q.url === '/satu') minta++; r.setHeader('content-type', 'text/html'); r.setHeader('cache-control', 'no-store'); r.end('<title>Judul satu</title><p>isi' + (tanya ? '<script>setTimeout(()=>{window.jawab=confirm("lanjut?")},50)</script>' : '')); }).listen(9892);
let gagal = 0; const ok = (n, c, x = '') => { if (!c) gagal++; console.log(c ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
(async () => {
    const jawab = () => A.ui("(()=>{const ada=isDialogOpen();if(ada)closeDialog(true);return ada})()");
    A.start(); await A.siap(); await A.ui("void createTab('http://127.0.0.1:9892/dua')"); await A.muat('/dua'); await A.ui("void createTab('http://127.0.0.1:9892/satu')"); await A.muat('/satu'); await A.sleep(500); await A.ui('saveTabs()'); await A.sleep(500); await A.stop(); await A.sleep(1500);
    minta = 0; tanya = true; A.start(); await A.siap(); await A.sleep(1500);
    ok('dimuat sekali saja', minta === 1, minta);
    ok('judul sampai ke tab', (await A.ui("document.querySelector('.tab.active span').textContent")) === 'Judul satu', await A.ui("document.querySelector('.tab.active span').textContent"));
    ok('alamat benar', (await A.ui('currentUrl()')).endsWith('/satu'), await A.ui('currentUrl()'));
    ok('dialog yang datang lebih awal tetap muncul', await jawab()); await A.sleep(400);
    ok('halaman tampil', (await A.js('/satu', 'document.visibilityState')) === 'visible');
    ok('dua tab tetap ada', (await A.ui('allTabIds().length')) === 2, await A.ui('allTabIds().length'));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
})().catch(async (e) => { console.log('GAGAL', e.message); await A.stop(); process.exit(1); });
