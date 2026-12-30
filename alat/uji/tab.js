// Ctrl+klik di latar, klik tengah, klik biasa, dan ikon suara. Nadanya sangat pelan (-50 dB); jangan pernah merekam suara di laptop ini.
const http = require('http'), mk = require('./alat'); let gagal = 0;
const ok = (nama, benar, isi = '') => { if (!benar) gagal++; console.log(benar ? 'ok   ' : 'GAGAL', nama, JSON.stringify(isi)); };
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>${q.url}</title><a id=a href="/biasa" style="position:fixed;left:0;top:0;width:200px;height:60px">a</a><a id=b target=_blank href="/blank" style="position:fixed;left:0;top:80px;width:200px;height:60px">b</a>`); }).listen(9853, '127.0.0.1');
const A = mk('tab' + Date.now() % 1e6, 9863, { welcomed: true, seenVersion: 'kini' });
const klik = async (y, extra) => { for (const type of ['mousePressed', 'mouseReleased']) await A.on('9853/awal', 'Input.dispatchMouseEvent', { type, x: 50, y, clickCount: 1, button: 'left', ...extra }); await A.sleep(1100); };
const keadaan = () => A.ui("({tab:allTabIds().length,aktif:safeUrl(activeWebview()).split('/').pop()})");
(async () => {
    A.start(); await A.siap(); await A.ui("void createTab('http://127.0.0.1:9853/awal')"); await A.muat('9853/awal'); await A.sleep(600);
    await klik(20, { modifiers: 2 }); let s = await keadaan(); ok('Ctrl+klik tetap di tab ini', s.tab === 3 && s.aktif === 'awal', s);
    await klik(100, { modifiers: 2 }); s = await keadaan(); ok('Ctrl+klik target=_blank di latar', s.tab === 4 && s.aktif === 'awal', s);
    await klik(20, { button: 'middle' }); s = await keadaan(); ok('klik tengah di latar', s.tab === 5 && s.aktif === 'awal', s);
    await A.js('9853/awal', "(()=>{const c=new AudioContext(),o=c.createOscillator(),g=c.createGain();g.gain.value=.003;o.connect(g).connect(c.destination);o.start();window.nada=o})()"); await A.sleep(2500);
    const ikon = () => A.ui("(()=>{const b=document.querySelector('.tab.active .tab-audio')||tabElement(App.activeId).querySelector('.tab-audio');return b.className})()");
    ok('ikon suara muncul', !/hidden/.test(await ikon()), await ikon()); A.shot('tab-suara');
    await A.ui("void tabElement(App.activeId).querySelector('.tab-audio').click()"); await A.sleep(500);
    ok('klik membisukan', /muted/.test(await ikon()) && await A.ui('activeWebview().isAudioMuted()'), await ikon());
    await A.ui("(()=>{const id=App.activeId;switchTab(allTabIds()[0]);tabElement(id).querySelector('.tab-audio').click();window.idSuara=id})()"); await A.sleep(500);
    ok('membunyikan tab lain tanpa pindah', await A.ui('!$(idSuara).isAudioMuted()&&App.activeId===allTabIds()[0]'));
    await A.js('9853/awal', 'nada.stop()'); await A.ui('switchTab(idSuara)'); await klik(100, {}); s = await keadaan(); ok('klik biasa _blank langsung pindah', s.tab === 6 && s.aktif === 'blank', s);
    await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
