// Sinkronisasi Google dengan server Google tiruan: login PKCE, dua laptop bergabung, hapus menular, tulisan bersamaan tidak hilang, izin dicabut.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, v ? '' : JSON.stringify(x)); };
const G = 'http://127.0.0.1:9861'; let salinan = null, tantangan = '', cabut = false, minta = [];
http.createServer((q, r) => { const u = new URL(q.url, G), p = u.searchParams, isi = []; q.on('data', (d) => isi.push(d)); q.on('end', () => {
    const body = Buffer.concat(isi).toString(), json = (kode, x) => { r.writeHead(kode, { 'content-type': 'application/json' }); r.end(JSON.stringify(x)); }; minta.push(q.method + ' ' + u.pathname);
    if (u.pathname === '/o/oauth2/v2/auth') { tantangan = p.get('code_challenge'); r.writeHead(302, { location: `${p.get('redirect_uri')}/?state=${p.get('state')}&code=kode1` }); return r.end(); }
    if (u.pathname === '/token') { const f = new URLSearchParams(body); if (cabut) return json(400, { error: 'invalid_grant' });
        if (f.get('grant_type') === 'refresh_token') return f.get('refresh_token') === 'segar' ? json(200, { access_token: 'akses' }) : json(400, { error: 'invalid_grant' });
        return crypto.createHash('sha256').update(f.get('code_verifier')).digest('base64url') === tantangan && f.get('client_secret') === 'rahasia' && f.get('code') === 'kode1' ? json(200, { access_token: 'akses', refresh_token: 'segar' }) : json(400, { error: 'pkce' }); }
    if (q.headers.authorization !== 'Bearer akses') return json(401, {});
    if (u.pathname.endsWith('/about')) return json(200, { user: { emailAddress: 'uji@contoh.id' } });
    if (q.method === 'POST') { salinan = JSON.parse(body.split('\r\n\r\n')[2].split('\r\n--')[0]); return json(200, { id: 'f1' }); }
    if (q.method === 'PATCH') { salinan = JSON.parse(body); return json(200, { id: 'f1' }); }
    if (q.method === 'DELETE') { salinan = null; r.writeHead(204); return r.end(); }
    if (p.get('alt') === 'media') return json(200, salinan);
    json(200, { files: salinan ? [{ id: 'f1' }] : [] });
}); }).listen(9861, '127.0.0.1');
const env = { FLOW_GOOGLE: G, FLOW_GOOGLE_KLIEN: 'id\nrahasia' }, S = { welcomed: true, seenVersion: 'kini', askDefault: false };
const A = mk('sinkA' + Date.now() % 1e6, 9862, { ...S, tabWidth: 200 }), B = mk('sinkB' + Date.now() % 1e6, 9864, S);
const url = (X) => X.ui("pufu.bookmarks.list().then(l=>l.map(b=>b.url.split('/')[2]).sort().join())");
const kirim = async (X) => { const t = await X.ui('syncState.time||0'); await X.ui('void pufu.sync.now()'); return X.sampai(`(syncState.time||0)>${t}||!!syncState.error`); };
(async () => {
    A.start(env); B.start(env); await Promise.all([A.siap(), B.siap()]);
    await A.ui("Promise.all(['satu.id','dua.id'].map(h=>pufu.bookmarks.add({url:'https://'+h+'/',title:h,folder:'F'})))"); await B.ui("pufu.bookmarks.add({url:'https://tiga.id/',title:'tiga'})"); await B.ui("pufu.history.add({url:'https://riwayat.id/',title:'r'})");
    await A.ui("openSettingsAt('utama')"); await A.sleep(400); ok('baris sinkronisasi tampil', await A.ui("!!$('sync-status')")); A.shot('sinkron-masuk');
    let s = await A.ui('pufu.sync.login()'); ok('login PKCE', s.on && s.email === 'uji@contoh.id', s); ok('kunci masuk tidak tertulis polos', !fs.readFileSync(path.join(A.dir, 'Default/sinkron.json'), 'utf8').includes('segar'));
    ok('kiriman pertama', await A.sampai('!!syncState.time') && Object.keys(salinan.bookmarks).length === 2, salinan); ok('setelan khusus komputer tidak ikut', !('downloadDirectory' in salinan.settings) && !('agentAccess' in salinan.settings) && salinan.settings.tabWidth === 200);
    s = await B.ui('pufu.sync.login()'); ok('laptop kedua masuk', s.on, s); await B.sampai('!!syncState.time'); await B.sleep(400);
    ok('isi kedua laptop digabung', await url(B) === 'dua.id,satu.id,tiga.id', await url(B)); ok('folder ikut', await B.ui("pufu.bookmarks.list().then(l=>l.find(b=>b.url.includes('satu')).folder)") === 'F');
    await kirim(A); await A.sleep(400); ok('laptop pertama menerima', await url(A) === 'dua.id,satu.id,tiga.id' && await A.ui("pufu.history.list().then(l=>l.some(x=>x.url.includes('riwayat')))"), await url(A));
    // Hapus di satu laptop, ubah setelan di yang lain.
    await A.ui("pufu.bookmarks.removeByUrl('https://dua.id/')"); await kirim(A); await B.ui("setSetting('radius','kotak')"); await kirim(B); await B.sleep(400); ok('hapus menular', await url(B) === 'satu.id,tiga.id', await url(B));
    await kirim(A); await A.sleep(600); ok('setelan menular dan langsung tampil', await A.ui("App.settings.radius==='kotak'&&document.body.dataset.radius==='kotak'")); ok('setelan tersimpan', JSON.parse(fs.readFileSync(path.join(A.dir, 'Default/settings.json'))).radius === 'kotak');
    // Tulisan A tertimpa B: isinya harus dikirim lagi, bukan hilang.
    const lama = structuredClone(salinan); await A.ui("pufu.bookmarks.add({url:'https://empat.id/',title:'e'})"); await kirim(A); salinan = lama; await kirim(A); await A.sleep(300); ok('tulisan yang tertimpa dikirim lagi', 'https://empat.id/' in salinan.bookmarks && (await url(A)).includes('empat.id'), await url(A));
    cabut = true; await kirim(A); ok('izin dicabut: pesan jelas, isi tetap', await A.ui("(syncState.error||'').includes('Masuk lagi')") && (await url(A)).split(',').length === 3, await A.ui('syncState')); cabut = false;
    ok('bisa masuk lagi', await A.ui("syncRows()[0].textContent.includes('Masuk dengan Google')"));
    await A.ui("void openPageView('settings')"); await A.sleep(300); A.shot('sinkron-galat');
    s = await B.ui('pufu.sync.logout(true)'); ok('salinan dihapus, isi laptop tetap', !s.on && salinan === null && (await url(B)).includes('satu.id'), s);
    await Promise.all([A.stop(), B.stop()]); console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); process.exit(gagal ? 1 : 0);
})().catch((e) => { console.log('GAGAL', e); process.exit(1); });
