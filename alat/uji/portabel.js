// Versi portabel: folder Data di sebelah exe, tanpa argumen apa pun, dan profil kedua ikut di sana.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
const akar = path.join(__dirname, '../../target'), dir = path.join(akar, 'uji', 'portabel' + Date.now() % 1e6), exe = path.join(dir, 'Flow.exe');
fs.mkdirSync(path.join(dir, 'Data'), { recursive: true }); fs.copyFileSync(path.join(akar, process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe'), exe);
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
    const p = spawn(exe, [], { stdio: 'ignore', env: { ...process.env, FLOW_LUAR: '1', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9898' } });
    let hidup; for (let i = 0; i < 60 && !hidup; i++) { await tidur(400); hidup = await fetch('http://127.0.0.1:9898/json').then((r) => r.json()).then((l) => l.some((x) => x.url.includes('index.html'))).catch(() => false); }
    await tidur(2500); ok('terbuka tanpa argumen', hidup);
    ok('data di sebelah exe', fs.existsSync(path.join(dir, 'Data/Default/WebView')), fs.readdirSync(path.join(dir, 'Data')));
    p.kill(); await tidur(2500); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { console.log('sisa', dir); }
    console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); process.exit(gagal ? 1 : 0);
})();
