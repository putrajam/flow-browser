// Terjemahan halaman (butuh internet), tab samping yang menutup sendiri, dan menu yang diringkas.
const http = require('http'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
const badan = `<p id=a>A <b>fan</b> is a <a href=/dua>powered machine</a> that creates airflow. Use <code>npm run good</code> to start it.</p><p id=polos>Good morning &amp; welcome to the garden.</p><p id=id>Kipas angin ini sudah dimatikan sejak kemarin sore.</p><div id=nanti></div><div style=height:6000px></div><p id=bawah>The weather is very cold today.</p><script>const s=document.createElement('div');document.body.append(s);s.attachShadow({mode:'open'}).innerHTML='<p>x</p>';</script>`;
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/dua' ? '<title>dua</title><p id=dua>The second page is also translated.</p>' : badan); }).listen(9908);
(async () => {
    const A = mk('terjemah' + Date.now() % 1e6, 9907, { tabClose: 'selalu', welcomed: true, seenVersion: 'kini', theme: 'light', askDefault: false, tabPosition: 'samping' });
    A.start(); await A.siap(); await A.ui("(()=>{window.pesan=[];const t=toast;window.toast=(m,...r)=>{pesan.push(m);return t(m,...r)}})()");
    await A.ui("void createTab('http://127.0.0.1:9908/')"); await A.muat('9908'); await A.sleep(800);
    const teks = (id) => A.js('9908', `document.getElementById('${id}').innerText`), asli = await A.js('9908', 'document.body.innerHTML');
    const t = Date.now(); await A.ui('translatePage()'); const lama = Date.now() - t;
    const a = await teks('a'); ok('satu kalimat utuh', /^(Sebuah )?kipas( angin)? adalah mesin/i.test(a), [a, lama, await A.ui('pesan')]);
    ok('kode tidak diterjemahkan', await A.js('9908', "document.querySelector('code').textContent==='npm run good'")); ok('tautan tetap ada', await A.js('9908', "/\\S/.test(document.querySelector('a').textContent)"), await A.js('9908', "document.querySelector('#a').innerHTML"));
    ok('teks polos', /taman|kebun/.test(await teks('polos')) && (await teks('polos')).includes('&'), await teks('polos'));
    ok('yang sudah Indonesia tetap', (await teks('id')) === 'Kipas angin ini sudah dimatikan sejak kemarin sore.', await teks('id'));
    ok('di luar layar belum dikirim', (await teks('bawah')).startsWith('The'), [await teks('bawah'), lama + ' ms']);
    await A.js('9908', "document.getElementById('nanti').innerHTML='<p>This text appears later.</p>'"); await A.sleep(2500); ok('isi baru ikut', !(await teks('nanti')).startsWith('This'), await teks('nanti'));
    await A.js('9908', 'scrollTo(0,99999)'); await A.sleep(2500); ok('digulir ikut', !(await teks('bawah')).startsWith('The'), await teks('bawah'));
    await A.js('9908', "document.getElementById('nanti').remove()");
    await A.ui('translatePage()'); await A.sleep(300); ok('kembali asli', (await A.js('9908', 'document.body.innerHTML')) === asli.replace('<div id="nanti"></div>', ''));
    await A.sleep(1200); ok('tidak menerjemahkan lagi', (await teks('polos')).startsWith('Good'));
    await A.ui('translatePage()'); await A.js('9908', "void document.querySelector('a').click()"); await A.sleep(3500); const dua = await A.js('/dua', "document.getElementById('dua').innerText"); ok('halaman berikutnya ikut', /kedua/.test(dua), dua);
    await A.ui("void document.body.offsetWidth;closePageView&&0");
    // Tab samping
    const lebar = () => A.ui("document.getElementById('tabs-container').offsetWidth"), kiri = () => A.ui("Math.round(document.querySelector('.pane').getBoundingClientRect().left)");
    ok('tab samping mengecil', (await lebar()) === 52 && (await kiri()) <= 60, [await lebar(), await kiri()]); A.shot('samping-tutup');
    const gerak = (x, y) => A.on('index.html', 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await gerak(25, 90); await A.sleep(400); ok('melebar saat disentuh, halaman tidak bergeser', (await lebar()) === 210 && (await kiri()) <= 60, [await lebar(), await kiri()]); A.shot('samping-buka');
    await gerak(600, 20); await A.sleep(600); ok('menutup lagi', (await lebar()) === 52, await lebar());
    await A.ui("setSetting('sideAuto',false)"); await A.sleep(200); ok('bisa dimatikan', (await lebar()) === 210 && (await kiri()) >= 210, [await lebar(), await kiri()]);
    // Menu
    await A.ui("void document.getElementById('toolbar-menu-btn').click()"); await A.sleep(600);
    const isi = () => A.ui("[...document.querySelectorAll('#toolbar-menu-panel .menu-item')].filter(e=>e.offsetParent).length"), awal = await isi(); A.shot('menu');
    ok('menu ringkas dan tidak perlu digulir', awal <= 18 && await A.ui("(p=>p.scrollHeight<=p.clientHeight)(document.querySelector('.menu-scroll'))"), [awal, await A.ui("(p=>[innerHeight,p.scrollHeight,p.clientHeight])(document.querySelector('.menu-scroll'))")]);
    // Bahasa tujuan, tombol tutup, dan profil
    await A.ui("setSetting('translateTo','ja')"); await A.ui('stopTranslating(activeWebview())'); await A.ui('translatePage()'); await A.sleep(400);
    ok('ke bahasa pilihan (Jepang)', /[\u3040-\u30ff]/.test(await A.js('/dua', "document.getElementById('dua').innerText")), await A.js('/dua', "document.getElementById('dua').innerText"));
    const tampil = (e) => A.ui(`getComputedStyle(document.querySelector('${e}')).display!=='none'`);
    ok('tombol tutup tab dan profil tersembunyi, juga dari data lama', !(await tampil('.tab .close-tab')) && !(await tampil('#profile-btn')) && await A.ui("App.settings.tabClose==='sentuh'"));
    await A.ui("void handleCommand('profiles')"); await A.sleep(300); ok('profil tetap terbuka lewat perintah', await tampil('#profile-panel')); await A.ui('closeProfilePanel()');
    await A.ui("setSetting('showProfile',true)"); ok('profil bisa ditampilkan', await tampil('#profile-btn'));
    await A.ui("createTab()"); await A.sleep(500); await A.muat('home.html'); await A.sleep(500);
    // Diklik dan dihitung dalam satu perintah: ada beberapa beranda, termasuk cadangan yang mungkin masih dimuat.
    const app = (id) => A.js('home.html', `(async()=>{while(document.readyState!=='complete')await new Promise((r)=>setTimeout(r,100));if(document.getElementById('apps').hidden)document.getElementById('apps-btn').click();if('${id}')document.getElementById('${id}').click();return [document.querySelectorAll('#apps nav a').length,document.getElementById('apps-more').hidden,document.getElementById('apps').hidden].join()})()`);
    const ringkas = await app(''); ok('aplikasi ringkas', ringkas === '6,false,false', ringkas); A.shot('aplikasi'); const penuh = await app('apps-more'); ok('tampilkan semua', penuh === '15,true,false', penuh);
    await A.stop(); server.close(); console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
