// MCP bawaan, alat lanjutan: tunggu, baca sebagian, langkah beruntun, klik jujur, gulir kotak, titik gambar, profil, dan tab setelah Flow dibuka ulang.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
let gagal = 0; const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok  ' : 'GAGAL', n, v ? '' : JSON.stringify(x)); };
const A = require('./alat')('lanjut' + Date.now() % 1e6, 9888, { welcomed: true, agentAccess: true, seenVersion: 'x', homeApps: 'google', restoreMode: 'otomatis' });
const EXE = path.join(__dirname, '../../target', process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe');
const HALAMAN = `<title>Lanjut</title><nav><a href="/id">Bahasa Indonesia</a><a href="/en">English</a></nav><main style="height:1500px"><h1>Isi utama</h1>
<button onclick="setTimeout(()=>this.after('Sudah muncul'),1200)">Lambat</button><button>Mati</button>
<button onclick="if(event.isTrusted)this.after('Asli diterima')">Asli</button><button onclick="1">Kembar</button><button onclick="1">Kembar</button>
<button style="position:fixed;right:40px;top:200px;width:60px;height:60px;border-radius:50%" onclick="this.after('Bulat tertekan')"></button>
<input aria-label="Nama"><select aria-label="Kota"><option>Solo<option>Bogor</select>
<div style="height:120px;overflow:auto" id="kotak"><button>Komentar satu</button><div style="height:900px"></div>ujung</div>
<button onclick="document.querySelector('h1').before(document.createElement('hr'),Object.assign(document.createElement('button'),{textContent:'Baru'}))">Sisip</button>
<button onclick="setTimeout(()=>{for(const t=Date.now();Date.now()-t<14000;);},50)">Macet</button></main>`;
http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(q.url === '/kosong' ? '<title>x</title>' : HALAMAN); }).listen(9889);
const S = 'http://127.0.0.1:9889/';
(async () => {
    fs.writeFileSync(path.join(A.dir, 'profiles.json'), JSON.stringify({ last: 'default', picker: false, items: [{ id: 'default', name: 'Utama', color: 0 }, { id: 'aabbccddeeff', name: 'Kerja', color: 1 }] }));
    A.start(); await A.siap();
    const p = spawn(EXE, ['--mcp', `--user-data-dir=${A.dir}`]); let sisa = '', n = 0; const tunggu = new Map();
    p.stdout.on('data', (d) => { sisa += d; for (let i; (i = sisa.indexOf('\n')) >= 0; sisa = sisa.slice(i + 1)) { const m = JSON.parse(sisa.slice(0, i)); tunggu.get(m.id)?.(m.result); } });
    const pakai = async (name, args = {}) => { const r = await new Promise((selesai, tolak) => { tunggu.set(++n, selesai); setTimeout(() => tolak(Error('MCP diam: ' + name)), 40000).unref(); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method: 'tools/call', params: { name, arguments: args } }) + '\n'); }); return { salah: r.isError, ...r.content[0] }; };
    const no = (r, kata) => Number(r.text.match(new RegExp(`\\[(\\d+)\\][^\\n]*: ${kata}`))?.[1]);
    let r = await pakai('flow_langkah', { langkah: [{ alat: 'flow_buka', url: S }, { alat: 'flow_klik', nama: 'Lambat' }, { alat: 'flow_tunggu', teks: 'Sudah muncul' }, { alat: 'flow_ketik', nama: 'Nama', teks: 'Putra' }, { alat: 'flow_baca', cari: 'muncul' }] });
    ok('lima langkah sekali panggil', !r.salah && /5\. flow_baca/.test(r.text) && r.text.includes('"Putra"') && r.text.endsWith('Profil: Utama'), r);
    r = await pakai('flow_langkah', { langkah: [{ alat: 'flow_klik', nama: 'Kembar' }, { alat: 'flow_baca' }] }); ok('nama kembar ditolak dan berhenti', r.salah && /Ada 2 elemen/.test(r.text) && /langkah 1 dari 2/.test(r.text), r);
    r = await pakai('flow_tunggu', { teks: 'tidak akan ada', detik: 1 }); ok('tunggu ada batasnya', r.salah && /belum muncul/.test(r.text), r);
    r = await pakai('flow_baca', { bagian: 'utama' }); ok('bagian utama tanpa menu', !r.text.includes('English') && r.text.includes('Isi utama'), r);
    r = await pakai('flow_baca', { cari: 'english' }); ok('cari', r.text.includes('English') && !r.text.includes('Komentar satu'), r);
    r = await pakai('flow_baca', { cari: 'zzz' }); ok('cari tidak ketemu', r.salah, r);
    r = await pakai('flow_baca'); const semua = r, mati = no(r, 'Mati');
    r = await pakai('flow_klik', { nomor: mati }); ok('tombol mati dilaporkan', /TIDAK ada|Hanya tampilannya/.test(r.text) && r.text.includes('Mati'), r);
    r = await pakai('flow_klik', { nomor: no(semua, 'Asli') }); ok('klik sungguhan diterima', /Isi halaman berubah/.test(r.text) && !(await pakai('flow_baca', { cari: 'Asli diterima' })).salah, r);
    await pakai('flow_klik', { nama: 'Sisip' }); r = await pakai('flow_baca'); ok('nomor tetap', no(r, 'Mati') === mati && no(r, 'Baru') > mati, r);
    r = await pakai('flow_gulir', { nama: 'Komentar satu' }); ok('gulir di dalam kotak', /^Kotak di posisi [1-9]/.test(r.text), r); r = await pakai('flow_gulir'); ok('gulir halaman', /^Halaman di posisi [1-9]/.test(r.text), r);
    r = await pakai('flow_ketik', { nama: 'Kota', teks: 'Bogor' }); ok('pilihan', r.text.includes('Bogor'), r); r = await pakai('flow_ketik', { nama: 'Kota', teks: 'Paris' }); ok('pilihan salah menyebut isinya', r.salah && r.text.includes('Solo'), r);
    for (const zoom of [1, 1.5]) {
        await A.ui(`(()=>{const w=activeWebview();w.setZoomFactor(${zoom});w.dataset.zoomFactor='${zoom}'})()`); await A.sleep(500);
        r = await pakai('flow_gambar'); const lebar = await A.ui('activeWebview().agentImage'), layar = await A.ui("activeWebview().executeJavaScript('document.documentElement.clientWidth')"), penuh = await A.ui("activeWebview().executeJavaScript('innerWidth')");
        r = await pakai('flow_klik', { x: (layar - 70) / penuh * lebar, y: 230 / penuh * lebar }); ok(`klik titik, zum ${zoom}`, r.text.includes('(tanpa nama)') && /berubah/.test(r.text) && (await A.ui("activeWebview().executeJavaScript('document.body.innerText.split(\"Bulat tertekan\").length')")) === (zoom === 1 ? 2 : 3), r);
    }
    await A.ui("activeWebview().setZoomFactor(1);activeWebview().dataset.zoomFactor='1'"); const tab = (await pakai('flow_tab')).text.split(':')[0];
    await A.ui("void createTab()"); await A.sleep(1200); await pakai('flow_pergi', { url: S, tab: Number(tab) }); r = await pakai('flow_klik', { nama: 'Sisip', tab: Number(tab) }); ok('klik di tab yang tidak tampil', !r.salah && /Isi halaman berubah/.test(r.text), r);
    r = await pakai('flow_klik', { nomor: mati, tab: Number(tab) }); ok('nomor halaman lama ditolak', r.salah && /tidak ada lagi/.test(r.text), r);
    await A.ui(`document.getElementById('tab-${tab}').suspend()`); await A.sleep(1500); r = await pakai('flow_baca', { bagian: 'utama' }); ok('tab yang tidur terbaca', !r.salah && r.text.includes('Isi utama'), r);
    r = await pakai('flow_pergi', { url: S + 'kosong' }); r = await pakai('flow_baca'); ok('halaman kosong dijelaskan', r.salah && /tidak berisi teks/.test(r.text), r);
    await pakai('flow_pergi', { url: S }); r = await pakai('flow_klik', { nama: 'Macet' }); ok('halaman macet dijelaskan', /tidak menjawab/.test(r.text), r); await A.sleep(8000);
    // Profil kedua: proses sendiri, hanya terlihat kalau mengizinkan agen.
    r = await pakai('flow_profil'); ok('satu profil', r.text === 'Utama (dipakai)', r);
    const B = path.join(A.dir, 'Profiles/aabbccddeeff'); fs.mkdirSync(B, { recursive: true }); fs.writeFileSync(path.join(B, 'settings.json'), JSON.stringify({ welcomed: true, agentAccess: true, seenVersion: 'x', autoUpdate: false, restoreMode: 'jangan', homeApps: 'google' }));
    const q = spawn(EXE, [`--user-data-dir=${A.dir}`, '--profile=aabbccddeeff'], { env: { ...process.env, FLOW_LUAR: '1' } }); for (let i = 0; i < 60 && !fs.existsSync(path.join(B, 'agen.json')); i++) await A.sleep(250); await A.sleep(3000);
    r = await pakai('flow_tab'); ok('tidak pindah profil diam-diam', r.text.includes(S), r);
    r = await pakai('flow_profil', { pilih: 'kerja' }); ok('pilih profil', /Kerja \(dipakai\)/.test(r.text) && r.text.includes('Utama'), r); r = await pakai('flow_buka', { url: S }); ok('jawaban menyebut profil', r.text.includes('Profil: Kerja'), r);
    r = await pakai('flow_profil', { pilih: 'lain' }); ok('profil salah', r.salah, r); q.kill(); await A.sleep(800); r = await pakai('flow_tab'); ok('profil tertutup dijelaskan', r.salah && r.text.includes('"Kerja"'), r);
    await pakai('flow_profil', { pilih: 'Utama' }); await A.sleep(1000); await A.stop(); A.start(); await A.siap();
    r = await pakai('flow_tab'); ok('tab agen dikenali setelah Flow dibuka ulang', r.text.includes(S) && !/flow:/.test(r.text), r); r = await pakai('flow_baca', { bagian: 'utama' }); ok('dan bisa dibaca', !r.salah && r.text.includes('Isi utama'), r);
    ok('grup tetap satu', (await pakai('flow_buka', { url: S })) && await A.ui("[...tabGroups.values()].filter(g=>g.name==='Agen AI').length===1"));
    r = await pakai('flow_tutup', { semua: true }); ok('tutup semua', /^[2-9] tab/.test(r.text) && /belum/.test((await pakai('flow_tab')).text), r);
    p.kill(); await A.stop(); console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
