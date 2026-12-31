// Pengaturan, Performa: kipas memori, cache yang tidak ditulis ke disk, dan akselerasi yang bisa dimatikan. Pakai: node performa.js [port]
const http = require('http'), fs = require('fs'), path = require('path'), mk = require('./alat'), P = +process.argv[2] || 9660; let gagal = 0, minta = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
const isi = '/*' + require('crypto').randomBytes(300 * 1024).toString('base64') + '*/';
http.createServer((q, r) => { if (q.url.startsWith('/g')) { minta++; r.setHeader('content-type', 'text/javascript'); r.setHeader('cache-control', 'max-age=9999'); return r.end(isi); } r.setHeader('content-type', 'text/html'); r.end('<title>x</title><p>isi</p>' + Array.from({ length: 30 }, (_, i) => `<script src=/g${i}></script>`).join('')); }).listen(P, '127.0.0.1');
const besar = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? besar(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
const coba = async (n, set, periksa) => {
    const A = mk('performa' + n + Date.now() % 1e6, P + 1 + n, { welcomed: true, seenVersion: 'kini', askDefault: false, ...set });
    try {
        A.start(); await A.siap(); minta = 0;
        await A.ui(`createTab('http://127.0.0.1:${P}/satu')`); await A.muat('/satu'); await A.sleep(2500); const satu = minta;
        await A.ui(`createTab('http://127.0.0.1:${P}/dua')`); await A.muat('/dua'); await A.sleep(1000);
        const cache = Math.round(besar(path.join(A.dir, 'Default/WebView/EBWebView/Default/Cache')) / 1024);
        await periksa(A, { satu, dua: minta - satu, cache });
    } finally { await A.stop(); }
};
(async () => {
    await coba(1, { memoryLimit: 1024, theme: 'light' }, async (A, h) => {
        ok('bawaan: cache ditulis ke disk', h.satu === 30 && h.dua === 0 && h.cache > 8000, h);
        await A.ui("openSettingsAt('performa')"); ok('kipas memori terisi', await A.sampai("/\\d/.test(document.querySelector('.memory-now b')?.textContent||'')"));
        const t = await A.ui("[...document.querySelectorAll('.memory-now b,.memory-now .settings-label span')].map(e=>e.textContent)"); ok('rincian terbaca', /^\d+% dari batas memori\. Aplikasi Flow [\d,]+ MB/.test(t[1]) && /Tab tidur: \d+\. Belum dimuat: 0\./.test(t[2]), t);
        ok('bilah pertama lebih penuh dari yang terakhir', await A.ui("(()=>{const o=[...document.querySelectorAll('.memory-fan path')].map(p=>+p.getAttribute('opacity'));return o[0]>o[3]&&o[3]>=.14})()")); await A.sleep(500); A.shot('performa');
        await A.ui("document.querySelector('.memory-now').closest('.card').nextElementSibling?.scrollIntoView()"); await A.sleep(400); A.shot('performa-bawah');
        await A.ui("setSetting('memoryLimit',0)"); ok('tanpa batas memakai memori komputer', await A.sampai("/dari memori komputer/.test(document.querySelector('.memory-now')?.textContent||'')"));
    });
    await coba(2, { saveDisk: true }, async (A, h) => ok('hemat SSD: disk hampir kosong, cache memori tetap jalan', h.satu === 30 && h.dua === 0 && h.cache < 2000, h));
    await coba(3, { useGpu: false }, async (A) => {
        ok('tanpa akselerasi: halaman tetap tampil', await A.js('/dua', "document.visibilityState==='visible'&&document.body.innerText.includes('isi')"));
        const gl = await A.ui("(()=>{const g=document.createElement('canvas').getContext('webgl');if(!g)return 'mati';const e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()"); ok('kartu grafis tidak dipakai', gl === 'mati' || /swiftshader|basic render/i.test(gl), gl); A.shot('tanpa-gpu');
    });
    console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log('GAGAL', e); process.exit(1); });
