// Popup extension: panel tanpa bingkai sebesar isinya, mengenali tab yang dilihat walau izinnya cuma "storage", dan data extension selamat saat Flow diperbarui.
// KLIK=1 TAMPIL=1 mengeklik ikon dengan mouse sungguhan (juga untuk RILIS=1); jalankan sendirian.
// VSC=<folder> menguji Video Speed Controller asli juga. LAMA=<exe> membuka dulu dengan Flow versi lama.
const fs = require('fs'), path = require('path'), http = require('http'), { execFileSync } = require('child_process'); let gagal = 0;
const A = require('./alat')('popup' + Date.now() % 1e6, 9931, { welcomed: true, seenVersion: 'kini', askDefault: false, theme: 'dark' });
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
// Suara kosong 20 detik di dalam <video> yang dibisukan: media sungguhan tanpa berkas video.
const wav = Buffer.alloc(44 + 160000, 128); wav.write('RIFF', 0); wav.writeUInt32LE(160036, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(160000, 40);
http.createServer((q, r) => { if (q.url === '/v.wav') { r.setHeader('content-type', 'audio/wav'); return r.end(wav); } r.setHeader('content-type', 'text/html'); r.end(`<title>H${q.url}</title><h1>${q.url}</h1><video src="/v.wav" muted controls autoplay width=300 height=200></video>`); }).listen(9932, '127.0.0.1');
const d = path.join(A.dir, 'Default/Extensions'), X = path.join(d, 'aaaaaaaaaaaa'), semua = [{ id: 'aaaaaaaaaaaa', name: 'Polos', version: '1', enabled: true, toolbar: true, runtimeId: '', error: '' }];
fs.mkdirSync(X, { recursive: true }); const tulis = (n, t) => fs.writeFileSync(path.join(X, n), t);
tulis('manifest.json', JSON.stringify({ name: 'Polos', version: '1', manifest_version: 3, permissions: ['storage'], options_page: 'o.html', action: { default_popup: 'p.html' }, content_scripts: [{ matches: ['http://*/*', 'https://*/*'], js: ['c.js'] }] }));
tulis('p.html', '<!doctype html><title>Polos</title><style>body{margin:0;width:280px;background:#223}div{height:150px}</style><div id="d">popup</div><script src="p.js"></script>');
tulis('p.js', 'window.kirim=()=>chrome.tabs.query({active:true,currentWindow:true}).then(([t])=>chrome.tabs.sendMessage(t.id,{x:1}));'); tulis('o.html', '<title>Opsi</title>opsi'); tulis('c.js', 'chrome.runtime.onMessage.addListener((m,s,r)=>{r(location.pathname)});');
if (process.env.VSC) { fs.cpSync(process.env.VSC, path.join(d, 'bbbbbbbbbbbb'), { recursive: true }); semua.push({ ...semua[0], id: 'bbbbbbbbbbbb', name: 'Video Speed Controller' }); }
fs.writeFileSync(path.join(d, 'index.json'), JSON.stringify(semua));
const buka = async (i, halaman) => { await A.ui(`void document.querySelectorAll('#ext-bar button')[${i}].click()`); await A.sleep(1500); return A.js(halaman, '[innerWidth,innerHeight]'); };
const jendela = () => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type 'using System;using System.Text;using System.Runtime.InteropServices;public class J{public delegate bool P(IntPtr h,IntPtr l);public struct R{public int l,t,r,b;}[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);[DllImport("user32.dll")]static extern int GetWindowLong(IntPtr h,int i);public static string S(uint q){string o="";EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==q&&IsWindowVisible(h)){R r;var s=new StringBuilder(99);GetWindowText(h,s,99);GetWindowRect(h,out r);o+=s+"|"+r.l+"|"+r.t+"|"+r.r+"|"+r.b+"|"+((GetWindowLong(h,-16)&0xC00000)==0xC00000)+";";}return true;},IntPtr.Zero);return o;}}'; [J]::S(${A.pid()})`], { encoding: 'utf8' }).trim().split(';').filter(Boolean).map((l) => l.split('|'));
(async () => {
    if (process.env.LAMA) {
        A.start({}, process.env.LAMA); await A.siap(); await A.sleep(1500); await A.ui("createTab('chrome-extension://'+(await pufu.extensions.list())[0].runtimeId+'/o.html')".replace("'chrome", "'chrome").replace(/^createTab\((.*)\)$/, 'pufu.extensions.list().then(l=>createTab(`chrome-extension://${l[0].runtimeId}/o.html`))'));
        await A.sleep(1500); await A.js('o.html', "chrome.storage.local.set({catatan:'lama'})"); await A.stop();
        console.log('info  versi lama sudah memberi izin tab (sejak 3.8.0):', fs.readFileSync(path.join(X, 'manifest.json'), 'utf8').includes('"tabs"'));
    }
    A.start(); await A.siap(); ok('ikon di toolbar', await A.sampai(`document.querySelectorAll('#ext-bar button').length===${semua.length}`));
    for (const x of ['satu', 'dua', 'tiga']) { await A.ui(`createTab('http://127.0.0.1:9932/${x}')`); await A.muat('/' + x); }
    await A.ui("switchTab(allTabIds().find(i=>$(i)&&safeUrl($(i)).includes('/dua')))"); await A.sleep(600);
    if (process.env.KLIK) {
        const [x, y] = await A.ui("(()=>{const r=document.querySelector('#ext-bar button').getBoundingClientRect();return [(r.x+r.width/2)*devicePixelRatio|0,(r.y+r.height/2)*devicePixelRatio|0]})()");
        const h = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'klik-popup.ps1'), '-ProcId', A.pid(), '-X', x, '-Y', y, '-Foto', path.join(A.dir, '../foto/klik.png')], { encoding: 'utf8' }).trim();
        ok('klik sungguhan: buka, tutup, buka, tutup lewat halaman', h === 'True,False,True,False', h); await A.stop(); process.exit(gagal ? 1 : 0);
    }
    let s = await buka(0, 'p.html'); ok('sebesar isinya', s && Math.abs(s[0] - 280) < 3 && Math.abs(s[1] - 150) < 3, s);
    const w = jendela(), p = w.find((x) => x[0] === 'Polos'), u = w.find((x) => x[0] !== 'Polos' && +x[3] - +x[1] > 900); ok('tanpa bingkai, di dalam jendela Flow', p && p[4] - p[2] < 175 && +p[1] >= +u[1] && +p[3] <= +u[3] + 12 && +p[2] > +u[2] && +p[2] < +u[2] + 160, [p, u]);
    ok('perintah sampai ke tab yang dilihat', await A.js('p.html', 'kirim()') === '/dua', await A.js('p.html', 'kirim()'));
    await A.js('p.html', "void(document.getElementById('d').style.height='320px')"); await A.sleep(500); s = await A.js('p.html', '[innerWidth,innerHeight]'); ok('ikut tumbuh saat isinya berubah', Math.abs(s[1] - 320) < 3, s);
    if (process.env.LAMA) ok('data extension selamat', (await A.js('p.html', "chrome.storage.local.get('catatan')")).catatan === 'lama');
    await A.js('p.html', 'void chrome.runtime.openOptionsPage()'); await A.sleep(1500); ok('opsi terbuka sebagai tab, popup tertutup', (await A.ui('safeUrl(activeWebview())')).endsWith('/o.html') && !(await A.list()).some((x) => x.url.endsWith('p.html')));
    // Mulai ulang dan mati-nyala tidak boleh menghapus data extension.
    await A.js('o.html', "chrome.storage.local.set({ingat:'ya'})"); const id = await A.ui("pufu.extensions.list().then(l=>l[0].id)"), ingat = async () => { await A.ui("void document.querySelector('#ext-bar button').click()"); await A.sleep(1500); const r = (await A.js('p.html', "chrome.storage.local.get('ingat')")).ingat; await A.js('p.html', 'window.close()').catch(() => {}); await A.sleep(500); return r; };
    await A.ui("document.querySelector('#ext-bar button').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:700,clientY:60}))"); await A.sleep(400); const isi = await A.ui("[...document.querySelectorAll('#shell-menu button')].map(b=>b.textContent)"); ok('klik kanan ikon hanya membuka pilihan', isi.length === 5 && await A.ui("document.querySelectorAll('#ext-bar button').length") === semua.length, isi); A.shot('ext-kanan');
    await A.ui("void [...document.querySelectorAll('#shell-menu button')].find(b=>b.textContent==='Mulai ulang').click()"); await A.sleep(2000); ok('mulai ulang: jalan lagi, data utuh', await ingat() === 'ya');
    await A.ui(`pufu.extensions.setEnabled('${id}',false)`); await A.sleep(1200); ok('dimatikan: ikonnya hilang', await A.ui("document.querySelectorAll('#ext-bar button').length") === semua.length - 1);
    await A.ui(`pufu.extensions.setEnabled('${id}',true)`); await A.sleep(2000); ok('dinyalakan lagi: data utuh', await ingat() === 'ya');
    if (process.env.VSC) {
        await A.ui("switchTab(allTabIds().find(i=>$(i)&&safeUrl($(i)).includes('/satu')))"); await A.js('/satu', "document.querySelector('video').play().catch(()=>{});1"); await A.sleep(800);
        s = await buka(1, 'popup.html'); console.log('ukuran VSC', JSON.stringify(s)); if (process.env.FOTO) fs.writeFileSync(path.join(A.dir, '../foto/vsc.png'), Buffer.from((await A.on('popup.html', 'Page.captureScreenshot', {})).data, 'base64'));
        await A.js('popup.html', "document.querySelector('.preset-btn[data-speed^=\"2\"]').click()"); await A.sleep(600);
        ok('Video Speed Controller mengubah kecepatan', await A.js('/satu', "document.querySelector('video').playbackRate") === 2, [await A.js('/satu', "document.querySelector('video').playbackRate"), await A.js('/dua', "document.querySelector('video').playbackRate")]);
    }
    await A.stop(); console.log(`gagal ${gagal}`); process.exit(gagal ? 1 : 0);
})().catch(async (e) => { console.log('GAGAL', e); await A.stop(); process.exit(1); });
