// Ctrl+F, Ctrl plus/min/0 ditekan sungguhan: di situs, tab baru, dan halaman Flow. Jalankan sendirian (memakai fokus).
const http = require('http'), path = require('path'), { execFileSync, spawn } = require('child_process');
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, v ? '' : JSON.stringify(x)); };
const A = require('./alat')('tombolasli' + Date.now() % 1e6, 9901, { welcomed: true, seenVersion: 'kini', homeApps: 'google', askDefaultAfter: 9e15 });
http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>uji</title><p>kipas satu kipas dua kipas tiga</p>'); }).listen(9902);
const S = 'http://127.0.0.1:9902/';
(async () => {
    A.start(); await A.siap();
    const pid = Number(execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "Name='Pufutara.exe'" | ? { $_.CommandLine -like '*${path.basename(A.dir)}*' }).ProcessId`], { encoding: 'utf8' }).trim());
    const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'tekan.ps1'), '-ProcId', pid]); process.on('exit', () => ps.kill());
    const tekan = async (keys) => { const jawab = new Promise((r) => ps.stdout.once('data', (d) => r(String(d).trim()))); ps.stdin.write(keys + '\n'); const r = await jawab; if (r !== 'ok') console.log('PERHATIAN', keys, r); await A.sleep(450); };
    const zoom = () => A.ui('currentZoom()');
    const cobaZoom = async (di) => { await tekan('^0'); const a = await zoom(); await tekan('^='); const b = await zoom(); await tekan('^-'); await tekan('^-'); const c = await zoom(); await tekan('^0'); ok('Ctrl plus, min, 0 di ' + di, b > a && c < a && await zoom() === 1, [a, b, c, await zoom()]); };
    await cobaZoom('tab baru');
    await A.ui(`navigateActive('${S}')`); await A.muat(S); await A.sleep(600); await A.ui('activeWebview().focus()'); await A.sleep(200);
    await cobaZoom('situs');
    await A.ui('activeWebview().focus()'); await tekan('%a'); ok('Alt+A dari dalam situs membuka Alat', await A.ui("!$('tools-panel').classList.contains('hidden')&&document.activeElement.closest('.tool-grid')!==null"), await A.ui('document.activeElement.outerHTML.slice(0,80)')); await A.ui('closeExtensionPanels()');
    await A.ui('activeWebview().focus()'); await tekan('^f'); ok('Ctrl+F membuka pencarian', await A.ui("$('find-bar').classList.contains('show')&&document.activeElement.id==='find-input'"), await A.ui('document.activeElement.id')); await A.ui("(()=>{const i=$('find-input');i.value='kipas';i.dispatchEvent(new Event('input'))})()"); await A.sleep(700);
    ok('jumlah temuan benar', /3/.test(await A.ui("document.querySelector('.find-bar, #find-bar').innerText")), await A.ui("document.querySelector('.find-bar, #find-bar')?.innerText")); A.shot('cari-halaman');
    await A.ui('openExtensionPanel()'); await A.sleep(200); ok('panel Extension menutup bilah cari', !(await A.ui("$('find-bar').classList.contains('show')")));
    await A.ui("handleCommand('find')"); ok('bilah cari menutup panel Extension', await A.ui("$('ext-panel').classList.contains('hidden')&&$('find-bar').classList.contains('show')")); await A.ui('closeFindBar()');
    await A.ui("void handleCommand('settings')"); await A.sleep(600);
    // Halaman Flow digambar jendelanya sendiri, jadi tombolnya bisa dikirim langsung ke sana tanpa berebut fokus.
    const kirim = async (key, code, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await A.on('index.html', 'Input.dispatchKeyEvent', { type, modifiers: 2, key, code, windowsVirtualKeyCode: vk }); await A.sleep(200); };
    await kirim('=', 'Equal', 187); const besar = await zoom(); await kirim('-', 'Minus', 189); await kirim('-', 'Minus', 189); const kecil = await zoom(); await kirim('0', 'Digit0', 48);
    ok('Ctrl plus, min, 0 di Pengaturan', besar > 1 && kecil < 1 && await zoom() === 1, [besar, kecil, await zoom()]); await kirim('f', 'KeyF', 70); ok('Ctrl+F di Pengaturan ke kotak carinya', await A.ui("document.activeElement.type==='search'"), await A.ui('document.activeElement.outerHTML.slice(0,80)'));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
