// Menu titik tiga: isi, tombol terjemah di kotak alamat, memori berlogo kipas, dan daftar Pengaturan yang dikelompokkan.
const http = require('http'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Halaman uji</title><body>Halo'); }).listen(9921, '127.0.0.1');
const A = mk('menu' + Date.now() % 1e6, 9922, { welcomed: true, seenVersion: 'kini', askDefault: true, askDefaultAfter: Date.now() + 1e9, showMemory: true });
(async () => {
    A.start(); await A.siap(); await A.sleep(500);
    const tampil = (id) => A.ui(`Boolean($('${id}').offsetParent)`);
    ok('beranda: tanpa tombol terjemah', !(await tampil('translate-btn')));
    await A.ui("createTab('http://127.0.0.1:9921/')"); await A.muat('9921'); await A.sleep(500);
    ok('halaman web: tombol terjemah paling kanan di kotak alamat', await tampil('translate-btn') && await A.ui("$('translate-btn').nextElementSibling===null"));
    await A.ui("setSetting('showTranslate',false)"); ok('bisa disembunyikan', !(await tampil('translate-btn'))); await A.ui("setSetting('showTranslate',true)");
    await A.ui("void $('toolbar-menu-btn').click()"); await A.sleep(900); A.shot('m-menu');
    const r = await A.ui("(p=>({perintah:[...p.querySelectorAll('[data-command]')].map(e=>e.dataset.command),memori:$('menu-memory-btn').textContent,kipas:Boolean($('memory-btn').querySelector('svg')&&$('menu-memory-btn').querySelector('svg')),profil:$('menu-profile-btn').textContent,kaki:$('menu-memory-btn').getBoundingClientRect().bottom<=innerHeight}))($('toolbar-menu-panel'))");
    ok('lima tombol kotak dengan nama yang muat', await A.ui("(b=>b.length===5&&b.every(x=>x.scrollWidth<=x.clientWidth&&x.offsetHeight===b[2].offsetHeight&&getComputedStyle(x.firstChild).borderRadius==='12px'))([...document.querySelectorAll('.menu-blades button')])"));
    ok('tanpa cari, grup, kata sandi', !['find', 'bookmark-bar', 'group-sites', 'passwords'].some((c) => r.perintah.includes(c)), r.perintah);
    ok('memori berlogo kipas, profil, baris bawah terlihat', /\d/.test(r.memori) && r.kipas && r.profil && r.kaki, r);
    ok('halaman ini: nama situs, enam alat, tanpa gulir', await A.ui("$('menu-host').textContent") === '127.0.0.1:9921' && await A.ui("document.querySelectorAll('#menu-page-tools button:enabled').length") === 6 && await A.ui("(p=>p.scrollHeight<=p.clientHeight)($('menu-main'))"));
    await A.ui("void $('menu-profile-btn').click()"); await A.sleep(700); A.shot('m-akun');
    ok('ganti akun menggantikan isi menu', await tampil('menu-accounts') && !(await tampil('menu-main')) && /Tambah akun|Add account/.test(await A.ui("$('menu-accounts').textContent")));
    ok('avatar bulat', await A.ui("getComputedStyle(document.querySelector('#menu-accounts .avatar')).borderRadius") === '50%');
    await A.ui("void document.querySelector('.menu-back').click()"); await A.sleep(200); ok('kembali ke menu', await tampil('menu-main') && !(await tampil('menu-accounts')));
    await A.ui("void document.querySelector('.menu-blades [data-command=settings]').click()"); await A.sleep(700); A.shot('m-setelan');
    ok('tombol Bookmark ada', r.perintah.includes('bookmarks'));
    ok('Pengaturan terbuka, menu tertutup', await A.ui("activePage") === 'settings' && !(await tampil('menu-main')));
    ok('tombol terjemah hilang di halaman Flow', !(await tampil('translate-btn')));
    await A.ui("void $('toolbar-menu-btn').click()"); await A.sleep(300); ok('bukan halaman web: alat halaman mati, unduh video tetap', await A.ui("[...document.querySelectorAll('#menu-page-tools button:enabled')].map(b=>b.dataset.command).join()") === 'clip');
    // Yang keluar dari menu harus tetap punya pintu lain.
    ok('perintah lama tetap ada', await A.ui("['wind-tab','clear-data','palette','tasks','shortcuts','devtools','about'].every(c=>COMMANDS.some(g=>g.items.some(i=>i[0]===c)))"));
    await A.ui("handleCommand('profiles')"); await A.sleep(500); ok('panel akun lewat pintasan', await tampil('profile-panel')); A.shot('m-profil'); await A.ui('closeProfilePanel()');
    await A.ui("closePageView();document.dispatchEvent(new KeyboardEvent('keydown',{key:'a',keyCode:65,altKey:true,bubbles:true,cancelable:true}))"); await A.sleep(400);
    ok('Alt+A membuka Alat', await tampil('tools-panel') && await A.ui("document.querySelector('#tools-panel kbd').textContent") === 'Alt+A');
    A.shot('m-alat'); await A.ui("handleCommand('tools')"); ok('Alt+A lagi menutup', !(await tampil('tools-panel')));
    for (const [buka, id] of [['toggleDownloadPanel(true)', 'dl-panel'], ['openSitePanel()', 'site-panel'], ['openToolsPanel()', 'tools-panel'], ['toggleProfilePanel()', 'profile-panel']]) { await A.ui(`void ${buka}`); await A.sleep(250); ok(`${id} di bawah toolbar`, await A.ui(`$('${id}').getBoundingClientRect().top>=$('toolbar').getBoundingClientRect().bottom`)); await A.ui('closeProfilePanel(); closeExtensionPanels(); toggleDownloadPanel(false)'); }
    await A.ui("toggleDownloadPanel(true)"); await A.sleep(700); A.shot('m-unduhan'); await A.ui("void $('dl-clip-btn').click()"); await A.sleep(700); A.shot('m-video');
    ok('unduh video: sampul, empat kualitas', await A.ui("document.querySelector('.clip-card strong').textContent") === 'Halaman uji' && await A.ui("document.querySelectorAll('.clip-kinds button').length") === 4 && !(await A.ui("$('dl-panel').classList.contains('show')")));
    await A.ui('closeExtensionPanels()'); for (const n of ['Sekolah', 'Kerja']) await A.ui(`pufu.profiles.create({name:'${n}',color:${n === 'Kerja' ? 6 : 1}})`);
    await A.ui("applyTheme('light',{persist:true}); openPageView('profiles')"); await A.sleep(900); A.shot('m-halaman'); await A.ui("handleCommand('profiles')"); await A.sleep(600); A.shot('m-terang'); await A.ui('closeProfilePanel(); editProfile(null)'); await A.sleep(600); A.shot('m-ubah');
    if (process.env.FOTO) { for (const id of ['tampilan', 'performa', 'pencarian']) { await A.ui(`openSettingsAt('${id}')`); await A.sleep(700); A.shot('m-' + id); }
        const x = await A.ui("(b=>[b.x+b.width/2,b.y+b.height/2])(document.querySelector('.tab.active').getBoundingClientRect())"); await A.on('index.html', 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: x[0], y: x[1] }); await A.sleep(200);
        const y = await A.ui("(b=>[b.x+b.width/2,b.y+b.height/2])(document.querySelector('.tab.active .close-tab').getBoundingClientRect())"); await A.on('index.html', 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: y[0], y: y[1] }); await A.sleep(300); A.shot('m-tutup'); }
    // Dua profil tadi membuka jendelanya sendiri; tutup prosesnya, hanya yang milik uji ini.
    require('child_process').execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='Pufutara.exe'" | ? { $_.CommandLine -like '*${require('path').basename(A.dir)}*' -and $_.CommandLine -notlike '*--profile=default*' } | % { Stop-Process -Id $_.ProcessId -Force }`]);
    await A.stop(); console.log(`gagal ${gagal}`); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log('GAGAL', e); process.exit(1); });
