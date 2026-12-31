// Upgrade dari versi lama: data profil harus utuh dan pemberitahuannya muncul sekali.
// Pakai: node perbarui.js [exe versi lama]. PORT=9877 kalau port 9881 dipegang sisa uji lain. Bawaannya 3.2.0 dari landing/unduh.
const fs = require('fs'), path = require('path'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
(async () => {
    const lama = require('path').join(__dirname,'../../target/uji', 'lama.exe'); fs.copyFileSync(process.argv[2] || path.join(__dirname, '../../../landing/unduh/pufutara-3.2.0.bin'), lama);
    const A = mk('naik' + Date.now() % 1e6, +process.env.PORT || 9881, { welcomed: true, seenVersion: '3.2.0', theme: 'light', restoreMode: 'otomatis', showProfileName: true });
    A.start({}, lama); await A.siap();
    const versiLama = await A.ui('pufu.config.version');
    await A.ui("pufu.bookmarks.add({url:'https://example.com/',title:'Contoh'})"); await A.ui("pufu.vault.setup('kata-uji-123')"); await A.ui("pufu.vault.add({origin:'https://example.com',username:'uji',password:'rahasia-uji'})");
    await A.ui("void createTab('https://example.com/')"); await A.sleep(3000); await A.stop();
    A.start(); await A.siap(); await A.sleep(1500);
    const versi = await A.ui('pufu.config.version'); ok('versi naik', versiLama !== versi, [versiLama, versi]);
    ok('bookmark utuh', (await A.ui('pufu.bookmarks.list()')).some((b) => b.url === 'https://example.com/'));
    ok('tab kembali', await A.ui("allTabIds().some(id=>safeUrl(tabEntry(id).webview).includes('example.com'))"));
    await A.ui("pufu.vault.unlock('kata-uji-123')"); ok('sandi utuh', (await A.ui('pufu.vault.list()')).length === 1);
    ok('nama akun tidak tampil', await A.ui('App.settings.showName===false'));
    const kabar = () => A.ui("document.body.innerText.includes('Flow diperbarui ke '+pufu.config.version)");
    ok('pemberitahuan pembaruan muncul', await kabar()); A.shot('kabar-baru'); await A.stop();
    A.start(); await A.siap(); await A.sleep(1500); ok('pemberitahuan tidak berulang', !(await kabar())); await A.stop();
    console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
