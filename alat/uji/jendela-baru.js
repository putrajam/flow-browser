// Jendela baru dari situs: login lewat popup dan tab baru harus terhubung ke pembukanya, iklan tanpa klik ditahan.
const A = require('./alat')('jendela' + Date.now() % 1e6, 9893, { welcomed: true, seenVersion: '9', askDefault: false });
let g = 0; const ok = (n, v, x = '') => { if (!v) g++; console.log(v ? 'ok  ' : 'GAGAL', n, typeof x === 'string' ? x : JSON.stringify(x)); };
require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.url.startsWith('/anak')
    ? `<title>anak</title><script>opener?.postMessage('masuk '+location.pathname,'*');if(location.hash==='#tutup')setTimeout(()=>close(),600)</script>`
    : `<title>induk</title><script>pesan=[];onmessage=(e)=>pesan.push(e.data)</script><a id=biasa href="/anak-tautan" target=_blank>x</a>`); }).listen(9894);
const S = '9894/induk';
(async () => {
    A.start(); await A.siap(); await A.ui("navigateActive('http://127.0.0.1:9894/induk')"); await A.muat(S);
    const pesan = async (isi) => { for (let i = 0; i < 40; i++) { if ((await A.js(S, 'pesan.join()')).includes(isi)) return true; await A.sleep(100); } return false; };
    const tab = () => A.ui('allTabIds().length');
    ok('popup login berukuran terbuka', await A.js(S, "!!window.open('/anak-kecil#tutup','a','width=420,height=520')")); ok('popup mengabari pembukanya', await pesan('/anak-kecil')); ok('popup bukan tab', await tab() === 1, await tab());
    ok('window.open biasa', await A.js(S, "!!window.open('/anak-tab')")); ok('tab baru mengabari pembukanya', await pesan('/anak-tab')); ok('jadi tab', await tab() === 2);
    await A.ui('switchTab(allTabIds()[0])');
    ok('jendela kosong lalu diisi', await A.js(S, "(()=>{const w=window.open('about:blank','b');if(w)w.location='/anak-isi#tutup';return !!w})()")); ok('yang diisi mengabari pembukanya', await pesan('/anak-isi'));
    ok('window.close menutup tabnya', await A.sampai('allTabIds().length===2')); ok('kembali ke halaman asal', await A.sampai('App.activeId===allTabIds()[0]'));
    await A.js(S, 'biasa.click()'); ok('tautan target=_blank', await A.sampai("allTabIds().some((i)=>safeUrl($(i)).endsWith('/anak-tautan'))")); await A.ui('switchTab(allTabIds()[0])');
    const n = await tab(); await A.on(S, 'Runtime.evaluate', { expression: "void setTimeout(()=>{hasil=window.open('/anak-iklan')},7000)", userGesture: false });
    ok('popup tanpa klik ditahan', await A.sampai("!!document.querySelector('[data-popup]')", 12000) && await tab() === n); await A.ui("document.querySelector('[data-popup] .primary').click()"); ok('bisa dibuka kalau diminta', await A.sampai(`allTabIds().length===${n + 1}`));
    await A.stop(); console.log('gagal', g); process.exit(g ? 1 : 0);
})().catch(async (e) => { console.log('GAGAL', e); await A.stop(); process.exit(1); });
