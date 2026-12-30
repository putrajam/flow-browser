// Gerak masuk: kotak panel diam (lubang halaman web tidak ikut bergerak), isinya bergerak sekali, lalu bersih.
const http = require('http'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>g</title><body style="background:#cde">'); }).listen(9855, '127.0.0.1');
const A = mk('gerak' + Date.now() % 1e6, 9865, { welcomed: true, seenVersion: 'kini' });
const rekam = (buka, id) => A.ui(`(async()=>{${buka};const e=$('${id}'),k=[],w=[];const t=performance.now();while(performance.now()-t<700){await new Promise(requestAnimationFrame);const b=e.getBoundingClientRect();if(!b.width)continue;k.push([b.left,b.top,b.width,b.height,getComputedStyle(e).opacity].join());const c=[...e.children].find(x=>x.offsetHeight);w.push(+getComputedStyle(c).opacity)}return{kotak:[...new Set(k)].length,awal:w[0],akhir:w.at(-1),bingkai:w.length,sisa:e.classList.contains('masuk')}})()`);
(async () => {
    A.start(); await A.siap(); await A.ui("void createTab('http://127.0.0.1:9855/')"); await A.muat('9855');
    for (const [buka, id] of [["$('toolbar-menu-btn').click()", 'toolbar-menu-panel'], ['openToolsPanel()', 'tools-panel'], ["$('site-info-btn').click()", 'site-panel']]) {
        const h = await rekam(buka, id); ok(id, h.kotak === 1 && h.awal < 0.7 && h.akhir === 1 && !h.sisa, h);
    }
    await A.ui("closeExtensionPanels();openPageView('settings')"); await A.sleep(700);
    const gambar = await A.ui("(()=>{refreshActivePageView();return getComputedStyle($('page-view-body').firstElementChild).animationName})()"); ok('gambar ulang halaman tidak bergerak', gambar === 'none', gambar);
    console.log('tutup', await A.stop(), 'ms; gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
