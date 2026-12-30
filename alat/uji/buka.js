// Garis waktu pembukaan, dalam ms sejak exe dijalankan. Pemakaian: EXE=<exe> node alat/uji/buka.js [berapa kali]
const A = require('./alat')('buka' + Date.now() % 1e6, 9895, { welcomed: true, seenVersion: '9', askDefault: false });
const EXE = process.env.EXE, kali = +process.argv[2] || 4;
(async () => {
    const semua = [];
    for (let i = 0; i <= kali; i++) {
        const t0 = A.start({}, EXE); if (!i && !EXE) { await A.sleep(700); A.shot('kerangka'); } await A.siap();
        const baca = (asal) => `(()=>{const n=performance.getEntriesByType('navigation')[0],p=performance.getEntriesByName('first-contentful-paint')[0],o=performance.timeOrigin-${asal};return {mulai:o,siap:o+n.domContentLoadedEventEnd,gambar:o+Math.max(n.domContentLoadedEventEnd,p?p.startTime:0,...performance.getEntriesByType('visibility-state').filter(e=>e.name==='visible').slice(-1).map(e=>e.startTime))}})()`;
        const ui = await A.ui(baca(t0)), rumah = await A.js('home.html', baca(t0));
        if (i) semua.push({ uiMulai: ui.mulai, uiTampil: ui.gambar, uiSiap: ui.siap, berandaMulai: rumah.mulai, berandaTampil: rumah.gambar }); // yang pertama membuat profil baru, tidak dihitung
        await A.stop(); await A.sleep(1200);
    }
    const tengah = (k) => Math.round(semua.map((x) => x[k]).sort((a, b) => a - b)[semua.length >> 1]);
    console.log(Object.keys(semua[0]).map((k) => `${k} ${tengah(k)}`).join('  '), '| beranda tampil:', semua.map((x) => Math.round(x.berandaTampil)).join(' ')); process.exit();
})().catch(async (e) => { console.log('GAGAL', e.message); await A.stop(); process.exit(1); });
