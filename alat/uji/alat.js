const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process');
const EXE = path.join(__dirname, '../../target', process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Di folder proyek (drive D), bukan %TEMP%: drive C pemilik hampir penuh.
const UJI = path.join(__dirname, '../../target/uji');
// Uji yang memakai fokus atau tetikus sungguhan harus terlihat; sisanya dibuka di luar layar.
const TAMPIL = ['saran', 'pilih-video', 'layar-terbagi', 'tombol-alat', 'tab-banyak', 'alamat-halaman', 'tombol-asli', 'buka', 'gerak'].includes(path.basename(process.argv[1], '.js')) || process.env.TAMPIL;
module.exports = (name, port, settings) => {
    const dir = path.join(UJI, name), out = path.join(UJI, 'foto');
    fs.mkdirSync(path.join(dir, 'Default'), { recursive: true }); fs.mkdirSync(out, { recursive: true });
    // 'kini' = versi yang sedang diuji, supaya dialog kabar pembaruan tidak menutupi layar.
    if (settings?.seenVersion === 'kini') settings = { ...settings, seenVersion: fs.readFileSync(path.join(__dirname, '../../Cargo.toml'), 'utf8').match(/^version = "(.+?)"/m)[1] };
    if (settings) fs.writeFileSync(path.join(dir, 'Default/settings.json'), JSON.stringify({ restoreMode: 'jangan', autoUpdate: false, ...settings }));
    let p;
    const list = () => fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json());
    async function on(match, method, params) {
        let t;
        for (let i = 0; i < 25 && !(t = (await list()).find((x) => x.type === 'page' && x.url.includes(match))); i++) await sleep(200);
        if (!t) throw Error('halaman tidak ada: ' + match);
        const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, tolak) => { ws.onopen = r; ws.onerror = ws.onclose = () => tolak(Error('halaman keburu tertutup: ' + match)); });
        const answer = new Promise((r) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d); }; ws.onclose = () => r({ result: { result: {} } }); }); // halaman tertutup sebelum menjawab
        ws.send(JSON.stringify({ id: 1, method, params })); const d = await answer; ws.close(); return d.result || { result: {} }; // halaman berganti saat ditanya
    }
    const js = async (match, expression) => { const r = await on(match, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) console.log('GALAT', match, expression.slice(0, 80), r.exceptionDetails.exception?.description); return r.result.value; };
    // Tunggu sampai UI dan tab pertamanya siap.
    const siap = async () => { for (let i = 0; i < 40; i++) { await sleep(400); if (await js('index.html', "typeof App==='object'&&!!App.settings&&(!!App.activeId||!!document.getElementById('onboarding'))").catch(() => false)) return sleep(1500); } throw Error('UI tidak siap: ' + JSON.stringify(await list().catch((e) => String(e.cause?.code || e)))); };
    // Alamat diperiksa di dokumennya: daftar CDP sudah memakai alamat baru selagi dokumen lama masih terpasang.
    const muat = async (match) => { for (let i = 0; i < 25; i++) { if (await js(match, `document.readyState==='complete'&&location.href.includes(${JSON.stringify(match)})`)) return; await sleep(200); } throw Error('tidak selesai dimuat: ' + match); };
    // Tunggu keadaan, bukan jeda tetap: laptop yang sibuk tidak boleh membuat uji gagal palsu.
    const sampai = async (e, ms = 10000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await js('index.html', e).catch(() => false)) return true; return false; };
    process.on('exit', () => { if (p && p.exitCode === null) p.kill(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Masih dipegang mesin web; aman dihapus kapan saja. */ } });
    return { args: `--remote-debugging-port=${port} --disable-backgrounding-occluded-windows `, pid: () => p.pid, sampai, sleep, on, js, list, dir, siap, muat, ui: (e) => js('index.html', e),
        start: (env = {}, exe = EXE) => { p = spawn(exe, [`--user-data-dir=${dir}`, '--profile=default'], { env: { ...process.env, ...(TAMPIL ? {} : { FLOW_LUAR: '1' }), ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --disable-backgrounding-occluded-windows ${env.ARGUMEN || ''}` }, stdio: 'ignore' }); return Date.now(); },
        // Foto butuh beberapa detik tiap lembar, jadi hanya diambil kalau diminta: FOTO=1.
        shot: (n) => process.env.FOTO && console.log(n, execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'isi.ps1'), '-ProcId', p.pid, '-Out', path.join(out, `${n}.png`)], { encoding: 'utf8' }).trim()),
        shotPid: (pid, n) => process.env.FOTO && console.log(n, execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'isi.ps1'), '-ProcId', pid, '-Out', path.join(out, `${n}.png`)], { encoding: 'utf8' }).trim()),
        key: (match, text) => on(match, 'Input.insertText', { text }),
        // Mengembalikan lama menutup dalam ms. Port debug ikut ditunggu, supaya uji berikutnya tidak menyambung ke mesin lama.
        stop: async () => {
            const t = Date.now(); await js('index.html', 'void pufu.window.close()').catch(() => {});
            while (p.exitCode === null && Date.now() - t < 8000) await sleep(50);
            const ms = Date.now() - t; if (p.exitCode === null) { console.log('ditutup paksa'); p.kill(); }
            for (let i = 0; i < 25 && await list().then(() => true, () => false); i++) await sleep(200);
            return ms;
        } };
};
