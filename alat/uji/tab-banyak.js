// Tab banyak, grup, mesin pencari sendiri, saran yang bisa diubah, dan tautan dari Windows. Tidak menyentuh pilihan browser utama.
const http = require('http'), path = require('path'), { spawnSync } = require('child_process'), mk = require('./alat'); let gagal = 0;
const ok = (nama, benar, isi = '') => { if (!benar) gagal++; console.log(benar ? 'ok   ' : 'GAGAL', nama, JSON.stringify(isi)); };
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>Halaman ${q.url}</title>x`); }).listen(9871, '127.0.0.1');
const S = 'http://127.0.0.1:9871', A = mk('banyak' + Date.now() % 1e6, 9872, { welcomed: true, seenVersion: 'kini', askDefault: false, searchSuggest: false });
const EXE = path.join(__dirname, '../../target', process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe');
const kirim = (...args) => spawnSync(EXE, [`--user-data-dir=${A.dir}`, '--profile=default', ...args], { timeout: 10000 });
const ketik = (teks) => A.ui(`(()=>{const i=$('url-input');i.focus();i.value='';document.execCommand('insertText',false,${JSON.stringify(teks)})})()`);
const tekan = (key, extra = '') => A.ui(`$('url-input').dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true,cancelable:true${extra}}))`);
(async () => {
    A.start(); await A.siap();
    ok('tab sedikit selebar setelan', await A.ui('tabElement(App.activeId).offsetWidth') === 190);
    // 40 tab malas: tidak ada yang dimuat, semua terjangkau.
    let s = await A.ui(`(async()=>{const t=performance.now();restoreTabs(Array.from({length:40},(_,i)=>({url:'${S}/'+(i%38),title:'Tab '+i,pinned:i===3})));const buat=performance.now()-t;await new Promise(r=>setTimeout(r,500));
        const c=$('tabs-container'),b=$('add-tab-btn').getBoundingClientRect(),w=[...c.querySelectorAll('.tab:not(.pinned):not(.active)')].map(x=>x.offsetWidth);
        const k=allTabIds();const t2=performance.now();switchTab(k.at(-1));const pindah=performance.now()-t2;const e=tabElement(k.at(-1)).getBoundingClientRect(),q=c.getBoundingClientRect();
        return {buat:Math.round(buat),pindah:Math.round(pindah),lebar:[Math.min(...w),Math.max(...w)],tambah:b.right<innerWidth,terlihat:e.right<=q.right+1&&e.left>=q.left-1,semat:isPinned(tabElement(k[0])),dimuat:k.filter(i=>$(i).pufuState.made).length,angka:$('tab-list-btn').textContent.trim()}})()`);
    ok('40 tab terjangkau, sedikit yang dimuat', s.terlihat && s.tambah && s.semat && s.lebar[0] >= 76 && s.dimuat === 2 && s.angka === '41', s); A.shot('tab-banyak');
    s = await A.ui("(()=>{closeTwins();const n=allTabIds().length;reopenClosedTab();return [n,allTabIds().length,allTabIds().filter(i=>$(i).pufuState.made).length]})()"); ok('tab kembar ditutup, bisa dibuka lagi', s[0] === 39 && s[1] === 40, s);
    s = await A.ui("(()=>{const k=allTabIds();const g=newGroup([k[5],k[9],k[12]],'Sekolah');const h=$('grup-'+g.id);const urut=[1,2,3].map(n=>{let e=h;while(n--)e=e.nextElementSibling;return e.dataset.group===g.id});switchTab(k[5]);h.click();const lipat=visibleTabIds().length,aktif=App.activeId!==k[5];switchTab(k[9]);window.g=g;return {urut,lipat,aktif,buka:!g.folded}})()");
    ok('grup berdampingan, dilipat, dan terbuka saat dipilih', s.urut.every(Boolean) && s.lipat === 37 && s.aktif && s.buka, s); A.shot('tab-grup');
    s = await A.ui("(()=>{const asal=App.activeId;const a=createTab('" + S + "/a',{background:true,opener:asal}),b=createTab('" + S + "/b',{opener:asal});const k=allTabIds(),i=k.indexOf(asal);const r=[k[i+1]===a,k[i+2]===b,tabElement(a).dataset.group===g.id];closeTab(b);return [...r,App.activeId===asal]})()"); ok('tautan di sebelah asal, ditutup kembali ke asal', s.every(Boolean), s);
    await A.ui('editGroup(g.id)'); await A.sleep(500); A.shot('grup-ubah'); await A.ui('openTabList()'); await A.sleep(500); A.shot('daftar-tab');
    s = await A.ui("(()=>{const i=$('tabs-panel').querySelector('input');i.value='sekolah';i.dispatchEvent(new Event('input'));const n=$('tabs-panel').querySelectorAll('.tab-list .grouped').length;closeExtensionPanels();return n})()"); ok('daftar tab mencari nama grup', s === 4, s);
    await A.sleep(900); s = await A.ui("pufu.session.load().then(x=>[x.tabs.filter(t=>t.group?.name==='Sekolah').length,x.tabs.filter(t=>t.active).length])"); ok('sesi menyimpan grup dan tab aktif', s[0] === 4 && s[1] === 1, s);
    await A.ui("(()=>{const k=allTabIds();closeOtherTabs(App.activeId);window.sisa=allTabIds().length})()"); ok('tutup tab lain membiarkan sematan', await A.ui('sisa') === 2, await A.ui('sisa'));

    // Mesin pencari sendiri
    s = await A.ui("[checkEngine({name:'',key:'!Toko',url:'https://www.toko.id/cari?q=%s'},[]),!!checkEngine({key:'a b',url:'https://a.id/%s'},[]).error,!!checkEngine({key:'a',url:'https://a.id/'},[]).error,!!checkEngine({key:'a',url:'javascript:%s'},[]).error,!!checkEngine({key:'a',url:'https://a.id/%s'},[{key:'a'}]).error]"); ok('isian mesin pencari diperiksa', s[0].key === 'toko' && s[0].name === 'toko.id' && s.slice(1).every(Boolean), s);
    await A.ui("openSettingsAt('pencarian')"); await A.sleep(500);
    await A.ui(`(()=>{const b=t=>[...$('page-view-body').querySelectorAll('button')].find(x=>x.textContent===t);b('Tambah').click();const f=document.querySelector('.engine-form'),i=f.querySelectorAll('input');i[0].value='Toko';i[1].value='toko';i[2].value='${S}/cari?q=%s';f.requestSubmit()})()`); for (let i = 0; i < 20 && !(await A.ui("ownEngines().length&&!document.querySelector('.engine-form')")); i++) await A.sleep(200);
    await A.ui("[...$('page-view-body').querySelectorAll('button')].find(x=>x.textContent==='Jadikan utama'&&x.className.includes('row-action')).click()"); await A.sleep(400);
    ok('mesin sendiri jadi utama', await A.ui("searchUrl('a b')") === `${S}/cari?q=a%20b`, await A.ui('App.settings.searchEngine'));
    await A.ui("openSettingsAt('pencarian')"); await A.sleep(300); A.shot('pencari'); await A.ui('closePageView()');

    // Saran
    await A.ui("Promise.all([1,2,3].map(()=>pufu.history.add({url:'https://www.situscontoh.id/',title:'Situs Contoh'})))"); await A.ui("pufu.history.add({url:'https://lain.id/situs',title:'Lain'})");
    await ketik('situ'); await A.sleep(500); s = await A.ui("[$('url-input').value,getSelection().toString(),omniItems.map(i=>i.title)]"); ok('alamat dilengkapi', s[0] === 'situscontoh.id' && s[2][0] === 'situscontoh.id', s); A.shot('saran-lengkap');
    await tekan('ArrowDown'); await tekan('ArrowDown'); await tekan('ArrowDown'); s = await A.ui("[omniIndex,$('url-input').value]"); ok('panah menaruh saran di kotak', s[1] === await A.ui("suggestionText(omniItems[2])"), s);
    await A.ui("(()=>{const x=omniItems.find(i=>i.removable);forgetOmniItem(x);window.hapus=x.url})()"); await A.sleep(200); ok('saran dihapus dari riwayat', await A.ui("pufu.history.list().then(l=>!l.some(x=>x.url===hapus))"));
    await tekan('Escape'); await tekan('Escape'); s = await A.ui("[$('url-input').value,currentUrl()]"); ok('Escape mengembalikan alamat', s[0] === s[1] || s[1].includes('home.html'), s);

    // Tautan dari Windows ke jendela yang sudah terbuka. Isi tautan tidak boleh terbaca sebagai pengaturan.
    let sebelum = await A.ui('allTabIds().length'); const r = kirim('--buka', `${S}/luar`); await A.sleep(1500); s = await A.ui("[allTabIds().length,safeUrl(activeWebview())]"); ok('tautan luar terbuka di jendela ini', r.status === 0 && s[0] === sebelum + 1 && s[1] === `${S}/luar`, s);
    kirim('--buka', 'javascript:alert(1)'); await A.sleep(800); ok('tautan jahat diabaikan', await A.ui('allTabIds().length') === s[0]);
    console.log('browser utama:', await A.ui('pufu.browser.isDefault()'));
    await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch(async (e) => { console.log(e); await A.stop().catch(() => {}); process.exit(1); });
