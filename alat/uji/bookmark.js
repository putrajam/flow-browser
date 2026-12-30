// Folder bookmark (urutan, impor, ekspor), pintasan yang bisa diubah, dan daftar iklan EasyList.
const http = require('http'), fs = require('fs'), path = require('path'), mk = require('./alat'); let gagal = 0;
const ok = (nama, benar, isi = '') => { if (!benar) gagal++; console.log(benar ? 'ok   ' : 'GAGAL', nama, JSON.stringify(isi)); };
const minta = [];
http.createServer((q, r) => {
    minta.push(q.url); r.setHeader('content-type', q.url.endsWith('.js') ? 'text/javascript' : 'text/html');
    r.setHeader('content-security-policy', "style-src 'none'");
    r.end(q.url.endsWith('.js') ? `window['${q.url.slice(1, -3)}']=1` : q.url === '/' ? '<title>Uji iklan</title><script>window.ytDulu=typeof JSON.parse</script><script src="/iklan-uji.js"></script><script src="/baik.js"></script><iframe src="/bingkai-uji"></iframe><div class="spanduk">iklan</div><p id="isi">isi</p><button id="b" onclick="window.open(\'/pop-uji\')">b</button><button id="c" onclick="window.open(\'/biasa\')">c</button>' : `<title>${q.url}</title>x`);
}).listen(9881, '127.0.0.1');
const S = 'http://127.0.0.1:9881', A = mk('bookmark' + Date.now() % 1e6, 9882, { welcomed: true, seenVersion: 'kini', askDefault: false, searchSuggest: false, bookmarkBarVisible: true });
const daftar = path.join(A.dir, 'daftar'); fs.mkdirSync(daftar, { recursive: true });
fs.writeFileSync(path.join(daftar, 'easylist.txt'), '[Adblock Plus 2.0]\n/iklan-uji.js\n/bingkai-uji$subdocument\n/pop-uji$popup\n127.0.0.1##:tidakada(x)\n127.0.0.1##.spanduk\n');
const HTML = `<!DOCTYPE NETSCAPE-Bookmark-file-1><H1>Bookmarks</H1><DL><p><DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3><DL><p><DT><A HREF="https://satu.id/">Satu &amp; dua</A><DT><H3>Kerja</H3><DL><p><DT><A HREF="https://kerja.id/">Kerja</A><DT><H3>Dalam</H3><DL><p><DT><A HREF="https://dalam.id/">Dalam</A></DL><p></DL><p></DL><p><DT><H3>Other bookmarks</H3><DL><p><DT><A HREF="https://lain.id/">Lain</A><DT><A HREF="javascript:alert(1)">Jahat</A></DL><p></DL><p>`;
(async () => {
    A.start({ FLOW_SARINGAN: daftar }); await A.siap();
    // Impor
    let s = await A.ui(`bookmarksFromHtml(${JSON.stringify(HTML)}).map(b=>[b.title,b.folder])`);
    ok('berkas browser lama terbaca', JSON.stringify(s) === JSON.stringify([['Satu & dua', ''], ['Kerja', 'Kerja'], ['Dalam', 'Kerja / Dalam'], ['Lain', 'Other bookmarks']]), s);
    s = await A.ui(`(async()=>{const l=bookmarksFromHtml(${JSON.stringify(HTML)});const n=[await pufu.bookmarks.import(l),await pufu.bookmarks.import(l),await pufu.bookmarks.import([{url:'javascript:1',title:'x'}])];await refreshBookmarks();return n})()`);
    ok('impor tanpa kembar', String(s) === '4,0,0', s);
    ok('ekspor bisa dibaca lagi', await A.ui('JSON.stringify(bookmarksFromHtml(bookmarksToHtml()).map(b=>[b.url,b.folder]).sort())===JSON.stringify(App.bookmarkCache.map(b=>[b.url,b.folder]).sort())'));
    // Bar dan folder
    s = await A.ui("(()=>{const b=[...document.querySelectorAll('.bm-folder')];b[0].click();const p=$('bookmark-panel');return {folder:b.map(x=>x.textContent),isi:p.textContent,tampak:!p.classList.contains('hidden'),kiri:Math.abs(p.getBoundingClientRect().left-b[0].getBoundingClientRect().left)}})()");
    ok('folder terbuka di bawah tombolnya', s.folder.length === 3 && s.isi === 'Kerja' && s.tampak && s.kiri < 2, s); A.shot('bookmark-folder');
    await A.ui('closeExtensionPanels()');
    // Urutan
    s = await A.ui("(async()=>{const id=u=>App.bookmarkCache.find(b=>b.url.includes(u)).id;await moveBookmark(id('lain.id'),'Kerja',id('kerja.id'));return inFolder('Kerja').map(b=>b.title)})()");
    ok('dipindah ke depan folder lain', String(s) === 'Lain,Kerja', s);
    s = await A.ui("(async()=>{const id=App.bookmarkCache.find(b=>b.url.includes('lain.id')).id;await moveBookmark(id,'Kerja',null);return inFolder('Kerja').map(b=>b.title)})()"); ok('dipindah ke akhir', String(s) === 'Kerja,Lain', s);
    // Halaman dan formulir
    await A.ui("openPageView('bookmarks')"); await A.sampai("$('page-view-body').querySelectorAll('.row').length===4||$('page-view-body').querySelectorAll('[draggable]').length===4");
    ok('halaman per folder', await A.ui("$('page-view-body').querySelectorAll('.bm-head').length") === 3); A.shot('bookmark-halaman');
    await A.ui("(()=>{bookmarkForm(App.bookmarkCache.find(b=>b.title==='Kerja'));const i=$('page-view-body').querySelectorAll('input');i[1].value='bukan alamat ini';[...$('page-view-body').querySelectorAll('button')].find(b=>b.textContent==='Simpan').click()})()"); await A.sleep(300);
    ok('alamat salah ditolak', await A.ui("$('page-view-body').querySelector('.vault-error').textContent.length>10")); A.shot('bookmark-ubah');
    await A.ui("(()=>{const i=$('page-view-body').querySelectorAll('input');i[0].value='Kantor';i[1].value='kantor.id/a';i[2].value='';[...$('page-view-body').querySelectorAll('button')].find(b=>b.textContent==='Simpan').click()})()");
    ok('judul, alamat, dan folder diubah', await A.sampai("App.bookmarkCache.some(b=>b.title==='Kantor'&&b.url==='https://kantor.id/a'&&b.folder==='')"));
    await A.ui("pufu.bookmarks.renameFolder('Kerja','').then(refreshBookmarks)"); ok('folder dibubarkan, isinya tetap', await A.ui("App.bookmarkCache.length===4&&!bookmarkFolders().includes('Kerja')"));

    // Pintasan
    await A.ui("openPageView('shortcuts')"); await A.sleep(500);
    const tekan = (code, mods = '') => A.ui(`dispatchEvent(new KeyboardEvent('keydown',{key:'${String.fromCharCode(code).toLowerCase()}',keyCode:${code},bubbles:true,cancelable:true${mods}}))`);
    const tombol = (label) => A.ui(`(()=>{const b=[...document.querySelectorAll('.shortcut-row')].find(r=>r.firstChild.textContent===${JSON.stringify(label)}).lastChild;b.focus();b.click();return b.textContent})()`);
    s = await A.ui("COMMANDS.flatMap(g=>g.items).filter(i=>i[2]).map(i=>[i[0],i[1],i[2]])");
    const [perintah, nama, bawaan] = s.find((x) => x[2] === 'Ctrl+H');
    await tombol(nama); await tekan(84, ',ctrlKey:true'); await A.sleep(100);
    ok('yang sudah dipakai ditolak', !(await A.ui(`App.settings.shortcuts?.[${JSON.stringify(perintah)}]`)));
    await tekan(89, ',ctrlKey:true,shiftKey:true'); await A.sleep(400);
    ok('kombinasi baru tersimpan', await A.ui(`pufu.settings.get().then(s=>s.shortcuts[${JSON.stringify(perintah)}])`) === '6:89', [perintah, bawaan]); A.shot('pintasan');
    s = await A.ui("[commandFromEvent({ctrlKey:true,shiftKey:true,keyCode:89,key:'Y'}),commandFromEvent({ctrlKey:true,keyCode:72,key:'h'}),commandFromEvent({ctrlKey:true,keyCode:84,key:'t'})]");
    ok('yang baru berlaku, yang lama mati', s[0] === perintah && s[1] === null && s[2] === 'new-tab', s);

    // Iklan
    await A.ui(`createTab('${S}/')`); await A.muat('9881/'); await A.sleep(800);
    s = await A.js('9881/', "({iklan:!!window['iklan-uji'],baik:!!window.baik,sembunyi:getComputedStyle(document.querySelector('.spanduk')).display,isi:getComputedStyle(document.querySelector('#isi')).display})");
    ok('skrip iklan ditahan, yang lain jalan', !s.iklan && s.baik, s); ok('spanduk disembunyikan walau CSP ketat', s.sembunyi === 'none' && s.isi === 'block', s); s = await A.js('9881/', "(()=>{const f=document.querySelector('iframe');try{return f.contentDocument.title+f.contentDocument.body.textContent}catch(e){return 'x'+e}})()"); ok('bingkai iklan kosong', s === '', s);
    const n = await A.ui('allTabIds().length'); await A.js('9881/', "document.querySelector('#b').click()"); await A.sleep(700); ok('tab iklan ditahan', await A.ui('allTabIds().length') === n && !minta.includes('/pop-uji'));
    await A.js('9881/', "document.querySelector('#c').click()"); ok('tab biasa tetap terbuka', await A.sampai(`allTabIds().length===${n + 1}`));
    await A.ui(`navigateActive('${S}/pop-uji')`); await A.sleep(800); ok('dibuka sendiri tetap boleh', minta.includes('/pop-uji'));
    await A.ui("setSetting('adblockAllow',['127.0.0.1'])"); await A.sleep(300); await A.ui(`navigateActive('${S}/')`); await A.sleep(1500);
    s = await A.js('9881/', "({iklan:!!window['iklan-uji'],sembunyi:document.querySelector('.spanduk')&&getComputedStyle(document.querySelector('.spanduk')).display})"); ok('situs yang diizinkan tidak disaring', minta.filter((x) => x === '/iklan-uji.js').length === 1, s);
    await A.stop(); console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log('GAGAL', e); process.exit(1); });
