// Foto untuk halaman web: beranda, tab samping, folder bookmark. Pakai: FOTO=1 node alat/web/foto.js, lalu python alat/web/foto.py.
const mk = require('../uji/alat'), W = 'https://id.wikipedia.org/wiki/';
const A = mk('web' + Date.now() % 1e6, 9871, { welcomed: true, seenVersion: 'kini', askDefault: false, language: 'id', theme: 'light', bookmarkBarVisible: false, sideAuto: false });
(async () => {
    A.start(); await A.siap(); await A.sleep(1500); A.shot('web-beranda');
    await A.ui(`Promise.all([['Gunung_Bromo','Gunung Bromo','Liburan'],['Borobudur','Borobudur','Liburan'],['Danau_Toba','Danau Toba','Liburan'],['Fotosintesis','Fotosintesis','Sekolah'],['Majapahit','Majapahit','Sekolah'],['Rendang','Rendang','']].map(([u,t,f])=>pufu.bookmarks.add({url:'${W}'+u,title:t,folder:f}))).then(refreshBookmarks)`);
    await A.ui("setSetting('tabPosition','samping')");
    for (const u of ['Borobudur', 'Majapahit', 'Rendang', 'Gunung_Bromo']) { await A.ui(`void createTab('${W}${u}')`); await A.sleep(3500); }
    await A.ui("allTabIds()[0]&&closeTab(allTabIds()[0])"); for (let i = 0; i < 60 && await A.ui("[...document.querySelectorAll('webview')].some(w=>w.dataset.loading==='true')"); i++) await A.sleep(500); await A.sleep(2500); A.shot('web-samping');
    await A.ui("setSetting('tabPosition','atas').then(()=>setSetting('bookmarkBarVisible',true))"); await A.sleep(800);
    await A.ui("[...document.querySelectorAll('#bookmark-bar button')].find(b=>b.textContent.includes('Liburan')).click()"); await A.sleep(900); A.shot('web-bookmark');
    await A.ui("setSetting('bookmarkBarVisible',false).then(()=>{closeExtensionPanels();openToolsPanel()})"); await A.sleep(900); A.shot('web-alat');
    await A.stop(); process.exit();
})().catch((e) => { console.log('GAGAL', e); process.exit(1); });
