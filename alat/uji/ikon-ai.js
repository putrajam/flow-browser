// Butuh internet. Tombol Tanya AI dan pilihan di sambutan: gambarnya tampil, atau tidak ada sama sekali. Tidak pernah gambar rusak.
const A = require('./alat')('ikonai' + Date.now() % 1e6, 9872, { welcomed: true, seenVersion: 'kini' });
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, JSON.stringify(x)); };
(async () => {
    A.start(); await A.siap();
    await A.ui("document.body.append(Object.assign(onboardingChoice('uji',Object.fromEntries(Object.keys(AI_PROVIDERS).map(id=>[id,id])),()=>'',()=>{},(id)=>AI_PROVIDERS[id].url),{id:'uji-ai'}))");
    await A.sleep(17000);
    const list = await A.ui("[...document.querySelectorAll('#uji-ai button')].map(b=>{const i=b.querySelector('img');return [b.dataset.value,i.hidden,i.naturalWidth]})");
    ok('tidak ada yang rusak', list.length === 8 && list.every(([, hidden, width]) => hidden !== width > 0), list); ok('kebanyakan punya gambar', list.filter(([, , width]) => width).length >= 6, list);
    const tombol = await A.js('home.html', "(()=>{const i=document.querySelector('#ask-ai img');return [i.hidden,i.naturalWidth]})()"); ok('tombol di beranda', !tombol[0] && tombol[1] > 0, tombol); A.shot('ikon-ai');
    await A.stop(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
