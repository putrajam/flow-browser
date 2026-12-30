// Bahasa: pemasangan baru dalam Inggris dan pengguna lama tetap Indonesia, pilihan di sambutan dan Pengaturan, tidak ada teks Indonesia yang tertinggal di layar Inggris.
const mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
const INDO = '/\\b(yang|dan|di|ke|dari|untuk|tidak|ini|itu|atau|dengan|sudah|belum|saat|buka|tutup|hapus|simpan|unduhan|pengaturan|riwayat|halaman|jendela|situs|sandi|kunci|bawaan|semua|lainnya|tombol|baru|cari|selalu|kembali|setelah|menit)\\b/i';
// Teks yang terlihat, ditambah tooltip dan contoh isian. Pilihan bahasa sendiri memang memuat kata Indonesia.
const sisa = `(()=>{const out=new Set(),lihat=(t)=>{t=(t||'').trim();if(t&&${INDO}.test(t)&&!t.includes('Bahasa'))out.add(t.slice(0,120))};const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);for(let n;n=w.nextNode();)if(!n.parentElement.closest('script,style'))lihat(n.data);document.querySelectorAll('[title],[aria-label],[placeholder]').forEach(e=>['title','aria-label','placeholder'].forEach(a=>lihat(e.getAttribute(a))));return[...out]})()`;
(async () => {
    const A = mk('bahasa' + Date.now() % 1e6, 9905);
    A.start(); await A.siap();
    ok('pemasangan baru mulai dalam Inggris', await A.ui("document.documentElement.lang==='en'&&document.querySelector('.onboarding-body h1').textContent==='Welcome to Flow.'"), await A.ui("document.querySelector('.onboarding-body h1')?.textContent"));
    const langkah = await A.ui('ONBOARDING.length');
    for (let i = 0; i < langkah; i++) {
        const r = await A.ui(`({lebih:document.querySelector('.onboarding-body').scrollHeight-document.querySelector('.onboarding-body').clientHeight,sisa:${sisa}})`);
        ok('sambutan ' + (i + 1), r.lebih <= 0 && !r.sisa.length, r); A.shot('en-sambutan' + i);
        await A.ui("void document.querySelector('.onboarding-next').click()"); await A.sleep(200);
    }
    await A.sleep(2500);
    ok('jendela utama', !(await A.ui(sisa)).length, await A.ui(sisa));
    ok('beranda', !(await A.js('home.html', sisa)).length, await A.js('home.html', sisa));
    ok('jam dan sapaan', await A.js('home.html', "/^\\d+:\\d\\d$/.test(document.getElementById('clock').textContent)&&document.getElementById('greeting').textContent.startsWith('Good')"), await A.js('home.html', "document.getElementById('clock').textContent+' '+document.getElementById('greeting').textContent+' '+document.getElementById('date').textContent")); A.shot('en-beranda');
    for (const id of await A.ui('settingSections().map(s=>s.id)')) {
        await A.ui(`void openPageView('settings','${id}')`); await A.sleep(500);
        await A.ui(`void document.querySelector('[data-section="${id}"]')?.click()`); await A.sleep(400);
        const r = await A.ui(`({sisa:${sisa},potong:[...document.querySelectorAll('.settings-row button,.settings-row select')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>e.textContent.slice(0,60)),lebar:document.documentElement.scrollWidth-innerWidth})`);
        ok('pengaturan ' + id, !r.sisa.length && !r.potong.length && r.lebar <= 0, r); A.shot('en-' + id);
    }
    for (const page of ['history', 'bookmarks', 'downloads', 'extensions', 'shortcuts', 'tasks', 'profiles', 'passwords', 'guard', 'about']) {
        await A.ui(`void openPageView('${page}')`); await A.sleep(500);
        const r = await A.ui(sisa); ok('halaman ' + page, !r.length, r);
    }
    ok('pesan dari Rust', (await A.ui("pufu.tools.dnsTest('bukan alamat')"))?.error === 'The address must start with https://.', await A.ui("pufu.tools.dnsTest('bukan alamat')"));
    await A.ui("pufu.bookmarks.add({url:'https://contoh.test/',title:'Simpan semua halaman ini'})");
    ok('isi milik pengguna tidak diterjemahkan', (await A.ui('pufu.bookmarks.list()'))[0].title === 'Simpan semua halaman ini');
    await A.ui("void createTab('https://example.com/')"); await A.sleep(3000);
    await A.ui("void chooseLanguage('id')"); await A.sleep(4000); await A.siap();
    ok('kembali ke Indonesia, tab ikut', await A.ui("document.documentElement.lang==='id'&&App.settings.language==='id'&&!document.getElementById('onboarding')&&allTabIds().length>1"), await A.ui('allTabIds().map(id=>safeUrl(tabEntry(id).webview))'));
    await A.stop();
    const B = mk('bahasalama' + Date.now() % 1e6, 9906, { welcomed: true, seenVersion: 'kini' }); B.start(); await B.siap();
    ok('pengguna lama tetap Indonesia', await B.ui("document.documentElement.lang==='id'&&App.settings.language==='id'")); await B.stop();
    console.log('gagal', gagal); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
