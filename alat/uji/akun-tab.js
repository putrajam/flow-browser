// Login profil lain dipakai langsung di tab: semua situsnya ikut masuk, juga selagi jendela profil itu terbuka. Profil terkunci tidak dipinjamkan.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PORT = 9869, KERJA = 'aabbccddeeff', SATU = `http://127.0.0.1:${PORT}`, DUA = `http://localhost:${PORT}`;
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, v ? '' : JSON.stringify(x)); };
const seen = [];
http.createServer((q, r) => {
    if (q.url === '/favicon.ico') return r.end();
    const masuk = /^\/masuk-(\w+)/.exec(q.url)?.[1]; if (masuk) r.setHeader('set-cookie', `siapa=${masuk}; Max-Age=86400; Path=/`);
    seen.push([q.headers.host.split(':')[0] + q.url, /siapa=(\w+)/.exec(q.headers.cookie || '')?.[1] || '-']);
    r.setHeader('content-type', 'text/html'); r.end(`<title>${q.url}</title>halo`);
}).listen(PORT);
const setelan = { welcomed: true, seenVersion: 'kini', restoreMode: 'otomatis' };
const A = require('./alat')('akun' + Date.now() % 1e6, 9868, setelan);
const until = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await A.sleep(100)) if (await f()) return true; return false; };
const last = (url) => seen.filter(([u]) => u === url).at(-1)?.[1];
const B = path.join(A.dir, 'Profiles', KERJA), EXE = path.join(__dirname, '../../target', process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe');
// Argumen mesinnya harus sama dengan yang dipakai alat.js, seperti dua jendela Flow di komputer pengguna.
const kerja = (...links) => { const p = spawn(EXE, [`--user-data-dir=${A.dir}`, `--profile=${KERJA}`, ...links], { env: { ...process.env, FLOW_LUAR: '1', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: A.args } }); return p; };
const tutup = async (p) => { spawn('taskkill', ['/pid', p.pid]); await until(() => p.exitCode !== null, 10000); if (p.exitCode === null) p.kill(); await A.sleep(1500); };
const open = (url, slot) => A.ui(`createTab('${url}',{slot:${JSON.stringify(slot)}})`);
(async () => {
    fs.writeFileSync(path.join(A.dir, 'profiles.json'), JSON.stringify({ last: 'default', picker: false, items: [{ id: 'default', name: 'Utama', color: 0 }, { id: KERJA, name: 'Kerja', color: 4 }] }));
    fs.mkdirSync(B, { recursive: true }); fs.writeFileSync(path.join(B, 'settings.json'), JSON.stringify({ ...setelan, restoreMode: 'jangan', autoUpdate: false }));
    A.start(); await A.siap(); // Lebih dulu, supaya port CDP-nya milik jendela ini.
    let p = kerja('--buka', `${SATU}/masuk-kerja`); ok('jendela Kerja masuk di situs pertama', await until(() => last('127.0.0.1/masuk-kerja')), seen); await A.sleep(800);
    spawn(EXE, [`--user-data-dir=${A.dir}`, `--profile=${KERJA}`, '--buka', `${DUA}/masuk-kerja`], { env: { ...process.env, FLOW_LUAR: '1' } }); ok('dan di situs kedua', await until(() => last('localhost/masuk-kerja')), seen); await A.sleep(1500);
    const asal = await open(`${SATU}/masuk-utama`, 0); await A.muat('/masuk-utama'); await A.ui(`$('${asal}').loadURL('${SATU}/bersama')`); await A.muat('/bersama');
    ok('menu menawarkan akun Kerja', await A.ui("otherLogins(activeWebview()).map(loginName).join('|')") === 'Buka dengan login ke-2|Buka dengan login ke-3|Buka dengan akun Kerja', await A.ui("otherLogins(activeWebview()).map(loginName)"));
    await A.ui(`openLogin('${asal}','${KERJA}')`); ok('situs yang sama, login Kerja, jendela Kerja terbuka', await until(() => last('127.0.0.1/bersama') === 'kerja'), seen.slice(-4)); await A.sleep(500);
    const pinjam = await A.ui('App.activeId');
    await open(`${DUA}/lain`, KERJA); ok('situs lain di akun itu juga sudah masuk', await until(() => last('localhost/lain') === 'kerja'), seen.slice(-3));
    ok('tanda di tab', await A.ui(`tabElement('${pinjam}').querySelector('.login-ke').textContent`) === 'K'); ok('ikon akun di tombol profil', await A.ui("document.querySelectorAll('#profile-btn .avatar').length") === 2);
    await open(`${SATU}/utama`, 0); ok('login utama tidak tercampur', await until(() => last('127.0.0.1/utama') !== undefined) && last('127.0.0.1/utama') === 'utama', seen.slice(-2));
    await tutup(p); await open(`${SATU}/sesudah`, KERJA); ok('tetap jalan setelah jendela Kerja ditutup', await until(() => last('127.0.0.1/sesudah') === 'kerja'), seen.slice(-2));
    p = kerja('--buka', `${SATU}/kembali`); ok('jendela Kerja bisa dibuka lagi selagi loginnya dipakai', await until(() => last('127.0.0.1/kembali') === 'kerja'), seen.slice(-2)); await A.sleep(1000); await tutup(p);
    await A.ui(`allTabIds().filter(id=>$(id).login==='${KERJA}').slice(1).forEach(id=>closeTab(id))`); await A.sleep(300); await A.ui(`switchTab('${pinjam}')`); await A.sleep(1500); seen.length = 0; await A.stop(); A.start(); await A.siap();
    ok('ikut sesi, tidak sempat memakai login utama', await until(() => last('127.0.0.1/bersama')) && seen.filter(([u]) => u === '127.0.0.1/bersama').every(([, who]) => who === 'kerja'), seen);
    ok('tanda tab benar setelah dibuka ulang', await A.sampai("document.querySelector('.tab .login-ke')?.textContent==='K'"));
    await A.ui(`allTabIds().filter(id=>isAccount($(id).login)).forEach(id=>closeTab(id))`); await A.sleep(4000); await open(`${DUA}/lagi`, KERJA); ok('dibuka lagi setelah semua tabnya ditutup', await until(() => last('localhost/lagi') === 'kerja'), seen.slice(-2));
    await A.ui(`allTabIds().filter(id=>isAccount($(id).login)).forEach(id=>closeTab(id))`); fs.writeFileSync(path.join(B, 'locks.json'), JSON.stringify({ sites: ['localhost'] })); await A.ui('refreshProfileButton()');
    ok('akun terkunci tidak ditawarkan', !(await A.ui("otherLogins(activeWebview()).map(loginName).join()")).includes('Kerja')); seen.length = 0; await open(`${DUA}/kunci`, KERJA); await A.sleep(2000); ok('dan ditolak, tanpa jatuh ke login utama', !seen.length, seen);
    // Menu titik tiga: layar terbagi.
    const menu = await A.ui("(()=>{$('toolbar-menu-btn').click();const b=$('menu-split');return [b.textContent,b.parentElement.offsetHeight]})()"); ok('menu punya layar terbagi', menu[0] === 'Layar terbagi' && menu[1] > 20, menu); A.shot('menu-terbagi');
    await A.ui("$('menu-split').parentElement.click()"); ok('layar terbagi terbuka', await A.sampai('splitShown()')); await A.ui("$('toolbar-menu-btn').click()"); ok('berganti jadi akhiri', await A.ui("$('menu-split').textContent") === 'Akhiri layar terbagi');
    await A.stop(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
