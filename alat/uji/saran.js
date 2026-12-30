// Saran, bang, tab baru, skrip pengguna
const A = require('./alat')('fitur' + Date.now() % 1e6, 9352, { welcomed: true });
const http = require('http'), fs = require('fs'), path = require('path');
http.createServer((q, r) => { const f = path.join(__dirname, 'situs', q.url === '/' ? 'index.html' : path.basename(q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end('x'); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(9390);
const S = 'http://127.0.0.1:9390/';
(async () => {
    A.start(); await A.siap();
    console.log('fokus awal:', await A.js('home.html', 'document.activeElement.id+" "+document.hasFocus()'));
    await A.key('home.html', 'resep nasi'); await A.sleep(1500);
    console.log('saran beranda:', await A.js('home.html', "[...document.querySelectorAll('#saran .saran')].map(x=>x.innerText.replace(/\\n/g,' ')).join(' | ')")); A.shot('saran-beranda');
    await A.ui("(()=>{const i=$('url-input');i.focus();i.value='kucing ora';i.dispatchEvent(new Event('input'))})()"); await A.sleep(1300);
    console.log('saran alamat:', await A.ui("omniItems.map(i=>i.kind+':'+i.title).join(' | ')")); A.shot('saran-alamat');
    await A.ui("(()=>{const i=$('url-input');i.value='!y';i.dispatchEvent(new Event('input'))})()"); await A.sleep(300);
    console.log('bang:', await A.ui("omniItems.map(i=>i.title+'='+i.note).join(' | ')")); A.shot('bang');
    console.log('resolve bang:', await A.ui("JSON.stringify([resolveInput('!gh rust'),resolveInput('!unduh https://x.id/v'),resolveInput('127.0.0.1:9390')])"));
    await A.ui(`$('url-input').blur();navigateActive('${S}')`); await A.sleep(1500);
    await A.js(S, "document.getElementById('a').click()"); await A.sleep(1500);
    console.log('tawaran:', await A.ui("$('dialog-title').textContent+' // '+$('dialog-message').textContent")); A.shot('skrip-tawar');
    await A.ui("$('dialog-ok').click()"); await A.sleep(600);
    await A.js(S, "document.getElementById('b').click()"); await A.sleep(1200); await A.ui("$('dialog-ok').click()"); await A.sleep(600);
    console.log('terpasang:', await A.ui("pufu.scripts.list().then(l=>JSON.stringify(l.map(x=>[x.name,x.enabled])))"));
    await A.ui("activeWebview().reload()"); await A.sleep(2000);
    console.log('di halaman:', await A.js(S, "JSON.stringify({...document.body.dataset,bg:getComputedStyle(document.body).backgroundColor,judul:document.title})"));
    console.log('minta izin:', await A.ui("$('permission-title').textContent+' // '+$('permission-origin').textContent+' // '+!!document.querySelector('.permission-overlay.show')")); A.shot('skrip-izin');
    console.log('tombol izin:', await A.ui("[...document.querySelectorAll('.permission-modal button')].map(b=>b.id+'='+b.textContent.trim()).join(' | ')"));
    await A.ui("[...document.querySelectorAll('.permission-modal button')].find(b=>/^izinkan$|selalu/i.test(b.textContent.trim())).click()"); await A.sleep(1000);
    console.log('sesudah izin:', await A.js(S, "document.body.dataset.lain"));
    await A.ui("activeWebview().reload()"); await A.sleep(1800);
    console.log('muat ulang ke-2:', await A.js(S, "JSON.stringify({...document.body.dataset})"));
    // Halaman biasa tidak boleh memakai jalur beranda
    await A.js(S, "ipc.postMessage(JSON.stringify({t:'command',command:'open',url:'flow://settings'}))"); await A.sleep(400);
    console.log('halaman jahat membuka pengaturan:', await A.ui('activePage'));
    await A.ui("createTab()"); await A.sleep(1500); console.log('tab baru fokus:', await A.js('home.html', 'document.activeElement.id+" "+document.hasFocus()'));
    await A.ui("void openPageView('extensions')"); await A.sleep(900); A.shot('hal-extension');
    await A.stop(); process.exit();
})().catch(async (e) => { console.log('GAGAL', e); await A.stop(); process.exit(1); });
