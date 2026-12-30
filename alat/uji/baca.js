// Mode baca memilih artikelnya, bukan menu dan daftar bahasa di wadah luarnya (susunan Wikipedia), dan tetap jalan di halaman tanpa wadah artikel.
const mk = require('./alat'), http = require('http'), P = (n) => `<p>${'Danau ini terbentuk oleh letusan gunung. '.repeat(n)}</p>`;
const HAL = { '/wiki': `<main id=content><h1>Danau Uji</h1><ul>${'<li>Bahasa lain</li>'.repeat(80)}</ul><p>Dari ensiklopedia</p><div id=mw-content-text>${P(20)}<h2>Sejarah</h2>${P(20)}</div></main>`, '/polos': `<h1>Polos</h1>${P(30)}` };
(async () => {
    const S = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(HAL[q.url] || ''); }).listen(8797, '127.0.0.1');
    const A = mk('baca', 9790, { welcomed: true, seenVersion: 'kini', askDefault: false, language: 'id' }); let gagal = 0;
    const cek = (nama, ok, info) => { if (!ok) gagal++; console.log(ok ? 'ok   ' : 'GAGAL', nama, JSON.stringify(info)); };
    A.start({}, process.env.EXE); await A.siap();
    for (const u of Object.keys(HAL)) {
        await A.ui(`navigateActive('http://127.0.0.1:8797${u}')`); await A.sleep(1500);
        await A.ui('openReader()'); await A.sampai('readerArticle&&readerArticle.blocks.length');
        const r = await A.ui('({judul:readerArticle.title,awal:readerArticle.blocks.slice(0,2).map(b=>b.tag),bahasa:readerArticle.blocks.filter(b=>b.text==="Bahasa lain").length})');
        cek(u, r && r.bahasa === 0 && r.awal.includes('p'), r); await A.ui('readerArticle=null;closePageView()').catch(() => {});
    }
    await A.stop(); S.close(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
})();
