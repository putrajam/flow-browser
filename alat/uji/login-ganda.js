// Beberapa login dalam satu profil: cookie terpisah, menurun ke tab turunan, bertahan setelah dibuka ulang, dan ikut terhapus.
const http = require('http'), mk = require('./alat');
const PORT = 9865, S = `http://127.0.0.1:${PORT}`;
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, JSON.stringify(x)); };
const seen = []; // [alamat, cookie] tiap halaman yang diminta
http.createServer((q, r) => {
    if (q.url === '/favicon.ico') return r.end();
    const who = /siapa=(\w+)/.exec(q.headers.cookie || '')?.[1] || '-';
    const [, masuk] = /^\/masuk-(\w+)/.exec(q.url) || [];
    if (masuk) r.setHeader('set-cookie', `siapa=${masuk}; Max-Age=86400; Path=/`);
    seen.push([q.url, who]);
    r.setHeader('content-type', 'text/html'); r.end(`<title>${masuk || who}</title><a id=a href=/tautan target=_blank>x</a>${masuk || who}`);
}).listen(PORT);
const A = mk('login' + Date.now() % 1e6, 9866, { welcomed: true, seenVersion: 'kini', restoreMode: 'otomatis' });
const last = (url) => seen.filter(([u]) => u === url).at(-1)?.[1];
const until = async (f, ms = 10000) => { for (const t = Date.now(); Date.now() - t < ms; await A.sleep(100)) if (await f()) return true; return false; };
const tabs = () => A.ui("allTabIds().map(id=>[$(id).login,safeUrl($(id)),!!tabElement(id).querySelector('.login-ke')])");
const open = (path, slot) => A.ui(`createTab('${S}${path}',{slot:${slot}})`);
(async () => {
    A.start(); await A.siap();
    const one = await open('/masuk-satu', 0); await A.muat('/masuk-satu');
    await A.ui(`handleContextMenuCommand({command:'tab-login',id:'${one}',slot:2})`);
    ok('menu membuka situs yang sama di login ke-2, belum masuk', await until(() => seen.filter(([u]) => u === '/masuk-satu').length === 2) && last('/masuk-satu') === '-', seen);
    await open('/masuk-dua', 2); await A.muat('/masuk-dua');
    for (const [slot, who] of [[0, 'satu'], [2, 'dua'], [3, '-']]) { await open(`/cek${slot}`, slot); await until(() => last(`/cek${slot}`)); ok(`login ${slot} melihat ${who}`, last(`/cek${slot}`) === who, last(`/cek${slot}`)); }
    ok('nomor tampil hanya di login lain', (await tabs()).every(([slot, , mark]) => Boolean(slot) === mark), await tabs());

    const faces = () => A.ui("[...document.querySelectorAll('#profile-btn .avatar')].map(x=>[x.textContent,x.classList.contains('own'),getComputedStyle(x).backgroundColor])");
    const icons = await faces();
    ok('ikon profil: satu per login, warnanya beda, milik tab aktif ditandai', icons.length === 3 && new Set(icons.map((x) => x[2])).size === 3 && icons.map((x) => x[1]).join() === 'false,false,true', icons);
    ok('ikon tampil walau tombol profil mati', await A.ui("document.getElementById('profile-btn').offsetWidth>0"));
    ok('warna nomor tab sama dengan ikonnya', await A.ui("getComputedStyle(tabElement(App.activeId).querySelector('.login-ke')).backgroundColor") === icons[2][2]);
    await A.ui('toggleProfilePanel()'); A.shot('login-ikon');
    ok('panel profil menawarkan login lain', await A.ui("document.querySelectorAll('#profile-panel .account-list:first-of-type .menu-item, #profile-panel .account-banner + .account-list .menu-item').length") === 2);
    await A.ui('closeProfilePanel()');
    await A.ui("setSetting('showLogins',false)"); await A.sleep(300); ok('bisa disembunyikan', await A.ui("document.getElementById('profile-btn').offsetWidth") === 0);
    await A.ui("setSetting('showLogins',true)"); await A.sleep(300);
    // Tab turunan dan daftar menu
    await A.muat('/cek2'); await A.js('/cek2', "document.getElementById('a').click()");
    ok('tautan tab baru ikut login ke-2', await until(() => last('/tautan') === 'dua'), last('/tautan'));
    const two = await A.ui(`allTabIds().find(id=>safeUrl($(id)).endsWith('/cek2'))`);
    await A.ui(`pufu.page.contextMenu({kind:'tab',tab:{id:'${two}'}})`); await A.sleep(300);
    const menu = await A.ui("[...document.querySelectorAll('#shell-menu .menu-item')].map(x=>x.textContent).filter(x=>x.includes('login'))");
    ok('menu tab menawarkan login lain saja', menu.length === 2 && !menu.some((x) => x.includes('ke-2')), menu);
    await A.ui("document.getElementById('shell-menu').classList.add('hidden')");
    await A.ui(`switchTab('${two}')`); await A.ui('openSitePanel()');
    ok('panel situs menandai login ke-2', await A.ui("[...document.querySelectorAll('#site-panel .stepper [aria-pressed]')].map(b=>b.getAttribute('aria-pressed')).join()") === 'false,true,false');
    A.shot('login-ganda'); await A.ui('closeExtensionPanels()');

    // Kembar beda login bukan kembar; tab yang ditutup kembali ke loginnya
    await open('/kembar', 0); const twin = await open('/kembar', 2); await A.sleep(800); await A.ui('closeTwins()');
    ok('beda login bukan tab kembar', (await tabs()).filter(([, u]) => u.endsWith('/kembar')).length === 2);
    await A.ui(`closeTab('${twin}')`); await A.ui('reopenClosedTab()');
    ok('tab ditutup dibuka lagi dengan loginnya', (await tabs()).some(([s, u]) => s === 2 && u.endsWith('/kembar')));
    // Dilepas dari memori lalu dimuat lagi
    await A.ui(`(()=>{switchTab('${one}');$('${two}').discard()})()`); await A.sleep(500); seen.length = 0; await A.ui(`switchTab('${two}')`);
    ok('dimuat lagi tetap login ke-2', await until(() => last('/cek2') === 'dua'), seen);

    // Dibuka ulang: tab aktifnya login ke-2, dan tidak boleh sempat dimuat memakai login utama
    await A.sleep(1200); await A.stop(); seen.length = 0; A.start(); await A.siap();
    ok('dibuka ulang: masih masuk di login ke-2', await until(() => last('/cek2')) && seen.filter(([u]) => u === '/cek2').every(([, who]) => who === 'dua'), seen);
    // Pindah jendela, termasuk tab yang belum dimuat
    const lazy = await A.ui(`allTabIds().find(id=>$(id).login===2&&!$(id).pufuState.made)`); seen.length = 0;
    const path = new URL(await A.ui(`safeUrl($('${lazy}'))`)).pathname; await A.ui(`detachTab('${lazy}','baru')`);
    ok('pindah jendela membawa login', Boolean(lazy) && await until(() => last(path) === 'dua'), [path, seen]);
    await A.sleep(1500);
    const pages = (await A.list()).filter((t) => t.type === 'page' && t.url.includes('index.html'));
    const each = (code) => Promise.all(pages.map((t) => new Promise((done) => { const ws = new WebSocket(t.webSocketDebuggerUrl); ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, returnByValue: true } })); ws.onmessage = (m) => { ws.close(); done(JSON.parse(m.data).result?.result?.value); }; ws.onerror = () => done(null); })));
    const found = await each(`[...document.querySelectorAll('webview')].filter(w=>w.id==='${lazy}').map(w=>w.login).join()`);
    ok('tab ada di satu jendela saja, tetap login ke-2', pages.length === 2 && found.sort().join('|') === '|2', found);
    await each('void pufu.window.close()');

    // Hapus data juga mengenai login yang tabnya tidak terbuka
    await A.stop(); await A.sleep(1000);
})().then(async () => {
    const fs = require('fs'), p = require('path');
    fs.rmSync(p.join(A.dir, 'Default/session.json'), { force: true });
    A.start(); await A.siap();
    await open('/lagi0', 0); await until(() => last('/lagi0')); ok('login utama masih ada', last('/lagi0') === 'satu');
    ok('tinggal satu ikon profil, tombolnya hilang lagi', await A.ui("document.querySelectorAll('#profile-btn .avatar').length===1&&document.getElementById('profile-btn').offsetWidth===0"));
    ok('tidak ada tab login ke-2', (await tabs()).every(([slot]) => !slot), await tabs());
    ok('folder login ada', fs.existsSync(p.join(A.dir, 'Default/WebView/EBWebView/WV2Profile_login-2')), fs.readdirSync(p.join(A.dir, 'Default/WebView/EBWebView')).filter((n) => /login|shell|Default/i.test(n)));
    await A.ui("pufu.data.clear(['cookies','cache','storage'])"); await A.sleep(4000);
    for (const slot of [0, 2]) { await open(`/habis${slot}`, slot); await until(() => last(`/habis${slot}`)); ok(`login ${slot} terhapus`, last(`/habis${slot}`) === '-', last(`/habis${slot}`)); }
    await A.stop(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
}).catch((e) => { console.log(e); process.exit(1); });
