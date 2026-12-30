// Klik kanan pada gambar: salin, salin alamat, dan simpan harus selalu ada, juga saat gambarnya ditutupi lapisan bening.
const http = require('http'), fs = require('fs'), path = require('path'), mk = require('./alat'); let gagal = 0;
const ok = (nama, benar, isi = '') => { if (!benar) gagal++; console.log(benar ? 'ok   ' : 'GAGAL', nama, JSON.stringify(isi)); };
const kotak = (y, isi) => `<div style="position:absolute;left:0;top:${y}px;width:200px;height:80px">${isi}</div>`, img = (gaya = '') => `<img src="/g.svg" style="width:200px;height:80px;${gaya}">`;
const lapis = '<div class=lapis style="position:absolute;inset:0"></div>';
http.createServer((q, r) => {
    if (q.url === '/g.svg') { r.setHeader('content-type', 'image/svg+xml'); return r.end('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="8"><rect width="20" height="8" fill="red"/></svg>'); }
    r.setHeader('content-type', 'text/html'); r.end(`<title>g</title>${kotak(0, img())}${kotak(100, img() + lapis)}${kotak(200, `<a href="/tautan">${img()}${lapis}</a>`)}${kotak(300, img('pointer-events:none'))}${kotak(400, img() )}${kotak(500, 'teks biasa')}`);
}).listen(9915, '127.0.0.1');
const A = mk('kanan' + Date.now() % 1e6, 9914, { welcomed: true, seenVersion: 'kini', askDefault: false });
const catatan = path.join(A.dir, 'menu.json');
const menu = async (y) => {
    fs.rmSync(catatan, { force: true });
    for (const type of ['mousePressed', 'mouseReleased']) await A.on('9915/awal', 'Input.dispatchMouseEvent', { type, x: 60, y, clickCount: 1, button: 'right' });
    for (let i = 0; i < 40 && !fs.existsSync(catatan); i++) await A.sleep(100);
    await A.sleep(100); return fs.existsSync(catatan) ? JSON.parse(fs.readFileSync(catatan, 'utf8')) : { src: '', list: [] };
};
const lengkap = (m) => ['saveImageAs', 'copyImage', 'copyImageLocation'].every((n) => m.list.some(([nama]) => nama === n));
(async () => {
    A.start({ FLOW_MENU: catatan }); await A.siap(); await A.ui("void createTab('http://127.0.0.1:9915/awal')"); await A.muat('9915/awal'); await A.sleep(600);
    let m = await menu(40); ok('gambar biasa, menunya paling atas', m.list.slice(0, 3).map(([n]) => n).join() === 'copyImage,copyImageLocation,saveImageAs' && m.list[3][0] === 'Buka gambar di tab baru', m.list);
    m = await menu(140); ok('gambar di balik lapisan', lengkap(m), m.src);
    m = await menu(240); ok('gambar tautan di balik lapisan', lengkap(m) && m.list.some(([, l]) => /link di tab baru/.test(l)), m.src);
    m = await menu(340); ok('gambar yang mengabaikan kursor', lengkap(m), m.src);
    m = await menu(510); ok('teks biasa tanpa menu gambar', m.list.length > 0 && !lengkap(m), m.src);
    ok('lapisan kembali seperti semula', await A.js('9915/awal', "[...document.querySelectorAll('.lapis')].every(e=>!e.style.pointerEvents)&&document.querySelectorAll('img')[3].style.pointerEvents==='none'"));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
