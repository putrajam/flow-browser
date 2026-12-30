// Tiap profil punya tombol taskbar dan ikon sendiri; satu profil saja memakai ikon Flow biasa.
const fs = require('fs'), path = require('path'), { execFileSync, spawn } = require('child_process'), mk = require('./alat');
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, JSON.stringify(x)); };
const A = mk('taskbar' + Date.now() % 1e6, 9871, { welcomed: true, seenVersion: 'kini' });
const ID = 'abcdef' + String(Date.now() % 1e6).padStart(6, '0'), other = path.join(A.dir, 'Profiles', ID);
const ico = (dir) => { try { return fs.readFileSync(path.join(dir, 'ikon.ico')); } catch { return null; } };
const until = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await A.sleep(200)) if (f()) return true; return false; };
const ps = (...args) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], { encoding: 'utf8', timeout: 25000 });
const pids = () => ps('-Command', `Get-CimInstance Win32_Process -Filter "Name='Pufutara.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(A.dir)}*' -and $_.CommandLine -like '*${ID}*' } | ForEach-Object ProcessId`).trim().split(/\s+/).filter(Boolean).map(Number);
const inside = async (expression) => {
    const page = (await (await fetch('http://127.0.0.1:9872/json')).json()).find((t) => t.url.includes('index.html'));
    const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
    const answer = new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    const { result } = await answer; ws.close(); return result.result.value || result;
};
let second = [];
(async () => {
    const main = path.join(A.dir, 'Default');
    A.start(); await A.siap(); await A.sleep(3500);
    ok('satu profil: ikon Flow biasa', !ico(main));
    // Profil kedua ditambahkan dari luar; jendela yang fokus lagi menyusul.
    fs.writeFileSync(path.join(A.dir, 'profiles.json'), JSON.stringify({ last: 'default', picker: false, items: [{ id: 'default', name: 'Utama', color: 1, icon: '' }, { id: ID, name: 'Sekolah', color: 10, icon: 'buku' }] }));
    fs.mkdirSync(other, { recursive: true }); fs.copyFileSync(path.join(main, 'settings.json'), path.join(other, 'settings.json'));
    await A.ui("window.dispatchEvent(new Event('focus'))");
    ok('dua profil: profil utama diberi gambar', await until(() => ico(main)));
    // Port sendiri, supaya isi jendela kedua bisa diperiksa kalau gagal.
    spawn(path.join(__dirname, '../../target', process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe'), [`--user-data-dir=${A.dir}`, `--profile=${ID}`], { env: { ...process.env, FLOW_LUAR: '1', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9872 --disable-backgrounding-occluded-windows' }, stdio: 'ignore' });
    ok('profil kedua diberi gambar sendiri', await until(() => ico(other)) && !ico(main).equals(ico(other)));
    second = pids();
    if (!ico(other)) console.log(await inside(`(async()=>JSON.stringify([document.visibilityState,taskbarMark,activeProfile,(await pufu.profiles.list()).items.length,await Promise.race([Object.assign(new Image(),{src:'assets/logo.svg'}).decode().then(()=>'logo'),new Promise(r=>setTimeout(r,2000,'logo macet'))]),await Promise.race([document.fonts.load('700 20px Inter').then(()=>'huruf'),new Promise(r=>setTimeout(r,2000,'huruf macet'))])]))()`)); await A.sleep(1500);
    fs.mkdirSync(path.join(A.dir, '../foto'), { recursive: true });
    const out = ps('-File', path.join(__dirname, 'taskbar.ps1'), '-ProcId', `${A.pid()},${second[0]}`, '-Out', path.join(A.dir, '../foto/taskbar'));
    ok('tombol taskbar profil kedua terpisah', out.includes(`ID ${A.pid()} - | -`) && out.includes(`Pufutara.Flow.${ID} | "`) && out.includes(`"--profile=${ID}"`), out);
    ok('kedua jendela memakai ikonnya', (out.match(/^IKON/gm) || []).length === 2);
})().catch((e) => { gagal++; console.log(e); }).then(async () => {
    second.forEach((pid) => { try { process.kill(pid); } catch { /* sudah tertutup */ } });
    await A.stop(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
});
