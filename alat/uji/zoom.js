// Cubitan touchpad: Ctrl+gulir (touchpad lama, tetikus) diingat per situs; cubitan asli memperbesar isi halaman. Juga pola alamat extension.
const http = require('http'), mk = require('./alat'); let gagal = 0;
const ok = (nama, benar, isi = '') => { if (!benar) gagal++; console.log(benar ? 'ok   ' : 'GAGAL', nama, JSON.stringify(isi)); };
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<meta name=viewport content="width=device-width"><h1>zoom</h1><p style="height:3000px">isi</p>'); }).listen(9922);
const A = mk('zoom' + Date.now() % 1e6, 9921, { welcomed: true, seenVersion: 'kini', askDefault: false });
const lebar = (u) => A.js(u, 'innerWidth'), gulir = () => require('child_process').execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', require('path').join(__dirname, 'roda.ps1'), '-ProcId', A.pid()], { encoding: 'utf8' }).trim();
(async () => {
    A.start(); await A.siap(); await A.ui("void createTab('http://127.0.0.1:9922/satu')"); await A.muat('9922/satu'); await A.sleep(800);
    const awal = await lebar('9922/satu'); const kirim = gulir(); await A.sleep(700); const besar = await lebar('9922/satu');
    ok('Ctrl+gulir memperbesar', besar < awal, [awal, besar, kirim]);
    const z = await A.ui("[currentZoom(),App.settings.zoomLevels['http://127.0.0.1:9922']]"); ok('diingat untuk situs itu', z[0] > 1 && z[0] === z[1], z);
    await A.ui("void createTab('http://localhost:9922/lain')"); await A.muat('9922/lain'); await A.sleep(800); ok('situs lain tidak ikut', (await A.ui('currentZoom()')) === 1 && Math.abs(await lebar('9922/lain') - awal) < 3 && !(await A.ui("App.settings.zoomLevels['http://localhost:9922']")), await A.ui('App.settings.zoomLevels'));
    await A.ui("void activeWebview().loadURL('http://127.0.0.1:9922/dua')"); await A.muat('9922/dua'); await A.sleep(800); ok('kembali besar di situs tadi', Math.abs(await lebar('9922/dua') - besar) < 3, await lebar('9922/dua'));
    await A.ui('zoomReset()'); await A.sleep(500); ok('Ctrl+0 mengembalikan', Math.abs(await lebar('9922/dua') - awal) < 3, await lebar('9922/dua'));
    await A.on('9922/dua', 'Input.synthesizePinchGesture', { x: 300, y: 300, scaleFactor: 2, gestureSourceType: 'mouse' }); await A.sleep(500);
    ok('cubitan memperbesar isi', (await A.js('9922/dua', 'visualViewport.scale')) > 1.3, await A.js('9922/dua', 'visualViewport.scale'));
    const pola = [['https://*.a.com/*', 'https://www.a.com/x', 1], ['https://*.a.com/*', 'https://a.com/', 1], ['https://a.com/*', 'https://www.a.com/', 0], ['https://*.a.com/*', 'https://bada.com/', 0], ['*://*/*', 'http://b.id/?q=1', 1], ['https://a.com/p/*', 'https://a.com/q', 0], ['<all_urls>', 'https://a.com/', 1], ['http://a.com/*', 'https://a.com/', 0]];
    ok('pola alamat extension', await A.ui(`${JSON.stringify(pola)}.every(([p,u,h])=>matchesPattern(p,u)===!!h)`));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
