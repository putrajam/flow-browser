// Kerangka tab baru menempel di letak halaman aslinya, tab samping bergerak halus, dan tombol layar terbagi jalan.
const A = require('./alat')('tulang' + Date.now() % 1e6, 9895, { welcomed: true, seenVersion: 'kini', askDefault: false, theme: process.env.TERANG ? 'light' : 'dark', tabPosition: 'samping', sideAuto: true });
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
const BAGIAN = [['pita', '.t-pita', '.band'], ['sapa', '.t-sapa', 'h1'], ['cari', '.t-cari', '#search'], ['ikon', '.t-situs u', '.site b'], ['catatan', '.t-catatan u:last-child', '#note'], ['pojok', '.t-pojok', '.corner']];
(async () => {
    A.start(); await A.siap(); await A.sleep(800);
    for (const look of [{}, { homeLayout: 'kiri' }, { homeClock: false, homeIconSize: 'besar', homeRecent: false }, { homeLayout: 'tengah', homeClock: true, homeIconSize: 'sedang', homeRecent: false }]) {
        await A.ui(`Object.entries(${JSON.stringify(look)}).forEach(([k,v])=>setSetting(k,v))`); await A.sleep(700);
        // Kelasnya dipasang dan dilepas dalam satu langkah, sebelum shim.js sempat menggambar ulang.
        const tulang = await A.ui(`(()=>{const p=$('pane-1');p.classList.add('memuat','memuat-beranda');const o=p.getBoundingClientRect();const h=${JSON.stringify(BAGIAN)}.map(([,s])=>{const b=p.querySelector(s).getBoundingClientRect();return [b.left-o.left,b.top-o.top,b.width,b.height].map(Math.round)});p.classList.remove('memuat','memuat-beranda');return h})()`);
        const asli = await A.js('home', `${JSON.stringify(BAGIAN)}.map(([,,s])=>{const b=document.querySelector(s).getBoundingClientRect();return [b.left,b.top+scrollY,b.width,b.height].map(Math.round)})`);
        const sering = await A.js('home', "!document.getElementById('recent-panel').hidden");
        BAGIAN.forEach(([nama], i) => {
            if (nama === 'catatan' && !sering && look.homeRecent !== false) return; // Riwayat kosong di profil uji.
            const beda = nama === 'sapa' ? [Math.abs(tulang[i][1] + tulang[i][3] / 2 - asli[i][1] - asli[i][3] / 2)] : [0, 1, 2, 3].map((n) => Math.abs(tulang[i][n] - asli[i][n]));
            ok(`${nama} ${JSON.stringify(look)}`, Math.max(...beda) <= 14 && (nama === 'sapa' || beda[1] <= 4), [tulang[i], asli[i]]);
        });
        if (process.env.FOTO) {
            const n = `tulang-${look.homeLayout || (look.homeClock === false ? 'tanpa-jam' : 'awal')}`; A.shot(`${n}-asli`);
            await A.ui("(()=>{const p=$('pane-1'),o=p.getBoundingClientRect(),d=document.createElement('div');d.id='onboarding';d.className='memuat memuat-beranda';d.style.cssText=`position:fixed;z-index:9;left:${o.left}px;top:${o.top}px;width:${o.width}px;height:${o.height}px`;d.append(p.querySelector('.kerangka').cloneNode(true));document.body.append(d)})()"); await A.sleep(600); A.shot(n); await A.ui("$('onboarding').remove()"); await A.sleep(300);
        }
    }
    // Lebar tab samping dan ikon pertamanya dicatat tiap bingkai.
    const rekam = (open) => A.ui(`new Promise(done=>{const b=$('tabs-container'),h=[];const t0=performance.now();document.body.classList.toggle('side-open',${open});(function f(){const t=performance.now()-t0;h.push([Math.round(t),b.offsetWidth,Math.round(b.querySelector('.tab .favicon').getBoundingClientRect().left)]);t<420?requestAnimationFrame(f):done(h)})()})`);
    for (const open of [true, false, true, false]) {
        const h = await rekam(open), lebar = h.map((x) => x[1]), jeda = h.slice(1).map((x, i) => x[0] - h[i][0]);
        ok(open ? 'melebar bertahap' : 'menutup bertahap', new Set(lebar).size >= 5 && lebar.at(-1) === (open ? 210 : 52), lebar);
        ok('ikon tidak bergeser', new Set(h.map((x) => x[2])).size === 1, [...new Set(h.map((x) => x[2]))]); console.log('      jeda bingkai terlama', Math.max(...jeda), 'ms');
    }
    await A.ui("$('split-btn').click()"); ok('tombol membuka layar terbagi', await A.sampai("splitShown()&&$('split-btn').getAttribute('aria-pressed')==='true'&&!$('pane-2').hidden")); await A.sleep(1500); A.shot('terbagi-tombol');
    await A.ui("$('split-btn').click()"); ok('tombol yang sama mengakhirinya', await A.sampai("!split&&$('split-btn').getAttribute('aria-pressed')==='false'"));
    await A.ui("setSetting('showSplit',false)"); ok('bisa disembunyikan', await A.sampai("!$('split-btn').offsetParent"));
    await A.stop(); console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); process.exit(gagal ? 1 : 0);
})().catch(async (e) => { console.log('GAGAL', e); await A.stop().catch(() => {}); process.exit(1); });
