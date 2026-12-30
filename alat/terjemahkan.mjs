// Isi bahasa/<kode>.tsv untuk semua bahasa selain Indonesia dan Inggris, lalu tulis bahasa/daftar.tsv (kode dan SHA-256).
// Hanya baris baru di en.tsv yang dikirim ke Google Translate; baris lama dan bahasa/istilah.txt (ditulis tangan) dipertahankan.
// Pakai: node alat/terjemahkan.mjs. Untuk mengulang satu baris, hapus dulu dari berkas bahasanya.
import fs from 'fs';
import crypto from 'crypto';

const baca = (nama) => (fs.existsSync(nama) ? fs.readFileSync(nama, 'utf8').split('\n').filter(Boolean) : []);
const inggris = baca('bahasa/en.tsv').map((baris) => baris.split('\t'));
const istilah = baca('bahasa/istilah.txt');
const jelas = new Map(baca('bahasa/jelas.txt').filter((baris) => baris[0] !== '#').map((baris) => baris.split('|')));
const KODE = istilah[1].replace('# teks asli|', '').split('|');
const DARI_INDONESIA = ['ms', 'jw', 'su']; // Serumpun, jadi hasilnya lebih wajar langsung dari aslinya.
const JANGAN = /\{\d+\}|<[^>]+>|\\.|\bFlow\b|\bPufutara\b|\bWindows\b|https?:\/\/(?:[\w./?=&%:-]*[\w/])?|flow:\/\/|&\w+;|%s|!\w+|\b(?:Ctrl|Alt|Shift|Esc)\b(?:\+\w+)*/g;

/** Terjemahan ditanam ke kode, jadi lubang, tag, garis miring, dan nama harus sama persis jumlahnya. */
export const sah = (asal, hasil) => {
    const isi = (teks) => (teks.match(/\{\d+\}|<[^>]*>|\\.|\bFlow\b|https?:\/\/(?:[\w./?=&%:-]*[\w/])?|%s|![a-z]+/g) || []).sort().join('\u0001');
    return Boolean(hasil.trim()) && !/[\t\r\n`\u200b]|\$\{/.test(hasil) && isi(asal) === isi(hasil) && (asal.includes('<') || !/[<>]/.test(hasil.replaceAll('>', asal.includes('>') ? '' : '>')));
};
const baku = (teks) => teks.replace(/&(amp|lt|gt|quot|#39);/g, (_, nama) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[nama]);

async function kirim(teks, dari, ke) {
    for (let coba = 0; ; coba++) {
        const isi = new URLSearchParams({ tl: ke }); teks.forEach((satu) => isi.append('q', satu));
        const jawab = await fetch(`https://translate.googleapis.com/translate_a/t?client=gtx&sl=${dari}&format=html`, { method: 'POST', body: isi, signal: AbortSignal.timeout(20000) }).catch(() => null);
        const hasil = jawab?.ok ? await jawab.json() : null;
        if (hasil?.length === teks.length) return hasil.map((satu) => (Array.isArray(satu) ? satu[0] : satu));
        if (coba === 5) throw new Error(`Google tidak menjawab untuk ${ke}: ${jawab?.status}`);
        await new Promise((lanjut) => setTimeout(lanjut, 1500 * 2 ** coba));
    }
}
const aman = (teks) => teks.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Cara 1: hanya lubang dan tag yang dibungkus, supaya kalimat di sekitar nama tetap wajar. Cara 2: nama dan pintasan ikut dibungkus. Cara 3: kalimat dipotong di bagian itu, dan potongannya diterjemahkan sendiri-sendiri. */
const KETAT = /\{\d+\}|<[^>]+>|\\.|&\w+;|%s|!\w+/g;
const bungkus = (teks, JANGAN) => { let akhir = 0, hasil = ''; for (const cocok of teks.matchAll(JANGAN)) { hasil += aman(teks.slice(akhir, cocok.index)) + `<span translate="no">${aman(cocok[0])}</span>`; akhir = cocok.index + cocok[0].length; } return hasil + aman(teks.slice(akhir)); };
const buka = (teks) => baku(teks.replace(/<span translate="?no"?>\s*(.*?)\s*<\/span>/g, '$1')).trim();
/** Bersihkan hasil: spasi tak terlihat, spasi di sekitar bagian yang dibungkus, tanda kutip, huruf awal, dan titik di ujung mengikuti aslinya. */
const rapikan = (teks, en, kode) => {
    let hasil = teks.replace(/ ?[\u200b\u200c\u200d]+ ?/g, (celah) => (celah.includes(' ') ? ' ' : /[\u200c\u200d]/.test(celah) ? celah : ''))
        .replace(/([([{¿¡（「『“„«]) +(?=\{\d|Ctrl|Alt|Shift|Esc|Flow)/g, kode === 'fr' ? '$&' : '$1').replace(/(\}|Flow|Windows|%s|Esc|[+][\w]+) +(?=[.,)\]。、，）」』”])/g, '$1');
    hasil = hasil.replace(/\( +/g, '(').replace(/ +(?=[.,،](?:\s|$))/g, '').replace(/(\})\s+(?=['’”“»](?:\s|[.,。]|$))/g, kode === 'fr' ? '$&' : '$1').replace(/(^|\s)'\s+(?=\{)/g, "$1'");
    if (kode !== 'fr') hasil = hasil.replace(/ +(?=:\s)/g, '').replace(/(\}|Flow|Windows) +(?=[?!:;？！：；])/g, '$1');
    if (!/["<]/.test(en) || !/</.test(en)) hasil = hasil.replace(/"\s*([^"]*?)\s*"/g, '“$1”').replace(/"\s*([^"»”]*?)\s*[»”]/g, '“$1”').replace(/"/g, '”');
    for (const [dua] of en.matchAll(/\{\d\}(?=\{\d\})/g)) hasil = hasil.replace(new RegExp(dua.replace(/[{}]/g, '\\$&') + ' +(?=\\{)'), dua);
    hasil = hasil.replace(/^(\{\d\}) +/, (awal, lubang) => (en.startsWith(lubang) && en[lubang.length] !== ' ' ? lubang : awal)).replace(/ {2,}/g, ' ').trim();
    if (/^[A-Z]/.test(en) && /^\p{Ll}/u.test(hasil)) hasil = hasil[0].toLocaleUpperCase(kode) + hasil.slice(1);
    if (!/[.。।]$/.test(en)) hasil = hasil.replace(/([^.])[.。।]$/, '$1');
    if (kode === 'ar') hasil = hasil.replaceAll('منظمة العفو الدولية', 'الذكاء الاصطناعي'); // "AI" dikira Amnesty International
    if (kode === 'zh-CN') hasil = hasil.replaceAll('选项卡', '标签页');
    if (kode === 'zh-TW') hasil = hasil.replace(/選項卡|標籤頁|標籤/g, '分頁');
    return hasil;
};

async function satuBahasa(kode, urutan) {
    const berkas = `bahasa/${kode}.tsv`, ada = new Map(baca(berkas).map((baris) => baris.split('\t')));
    const tangan = new Map(istilah.filter((baris) => baris[0] !== '#').map((baris) => baris.split('|')).map((kolom) => [kolom[0], kolom[urutan + 1]]));
    const dari = DARI_INDONESIA.includes(kode) ? 'id' : 'en', hasil = new Map(), kurang = [];
    for (const [asli, en] of inggris) {
        if (/[?&]tl=en&/.test(en)) { hasil.set(asli, en.replace('tl=en&', `tl=${kode}&`)); continue; }
        if (!/\p{L}{2}/u.test(en.replace(JANGAN, '')) || /^![a-z]/.test(en) || en.startsWith('http') || en.startsWith(', {0}/s') || en === 'example.com') { hasil.set(asli, en); continue; }
        const sumber = jelas.get(asli) ?? (dari === 'id' && !asli.includes('https://') ? asli : en), lama = tangan.get(asli) ?? rapikan(ada.get(asli) ?? '', en, kode);
        if (sah(sumber, lama)) hasil.set(asli, lama); else kurang.push([asli, sumber, en]);
    }
    const baru = kurang.length;
    const paket = [];
    for (const bagian of [kurang.filter(([asli]) => jelas.has(asli)), kurang.filter(([asli]) => !jelas.has(asli))]) while (bagian.length) paket.push(bagian.splice(0, 40));
    const gagal = [];
    const angin = tangan.get('Tab Angin');
    for (const isi of paket) {
        const ambil = async (pola) => kirim(isi.map(([asli, teks]) => bungkus(teks, pola).replace(/(?:[Tt]he )?Breeze tab|Tab Angin/g, `<span translate="no">${angin}</span>`)), jelas.has(isi[0][0]) ? 'en' : dari, kode);
        const [longgar, kaku] = [await ambil(KETAT), await ambil(JANGAN)], nama = (teks) => (teks.match(/Windows|(?:Alt|Shift)\+\w+/g) || []).sort().join();
        kaku.forEach((teks, n) => { const bebas = rapikan(buka(longgar[n]), isi[n][2], kode), rapi = sah(isi[n][1], bebas) && nama(bebas) === nama(isi[n][1]) ? bebas : rapikan(buka(teks), isi[n][2], kode); if (sah(isi[n][1], rapi)) hasil.set(isi[n][0], rapi); else gagal.push([...isi[n], rapi]); });
    }
    let inggrisSaja = 0;
    for (const [asli, teks, en, rapi] of gagal) {
        const tetap = teks.match(JANGAN) || [], potong = teks.split(JANGAN), kata = potong.map((bagian, n) => [bagian, n]).filter(([bagian]) => /\p{L}/u.test(bagian));
        if (kata.length) (await kirim(kata.map(([bagian]) => aman(bagian)), dari, kode)).forEach((ganti, n) => { const [bagian, tempat] = kata[n]; potong[tempat] = bagian.match(/^\s*/)[0] + baku(ganti).trim() + bagian.match(/\s*$/)[0]; });
        const susun = rapikan(potong.map((bagian, n) => bagian + (tetap[n] || '')).join(''), en, kode);
        if (sah(teks, susun)) hasil.set(asli, susun); else { hasil.set(asli, en); inggrisSaja++; console.log(`  ${kode} tetap Inggris: ${en.slice(0, 70)} => ${rapi.slice(0, 70)}`); }
    }
    fs.writeFileSync(berkas, inggris.map(([asli]) => `${asli}\t${hasil.get(asli)}\n`).join(''));
    console.log(`${kode}: ${baru} baru, ${gagal.length} dipotong, ${inggrisSaja} tetap Inggris`);
}

const antre = KODE.map((kode, urutan) => [kode, urutan]);
await Promise.all([0, 1, 2, 3].map(async () => { for (let satu; (satu = antre.shift());) await satuBahasa(...satu); }));
fs.writeFileSync('bahasa/daftar.tsv', KODE.map((kode) => `${kode}\t${crypto.createHash('sha256').update(fs.readFileSync(`bahasa/${kode}.tsv`)).digest('hex')}\n`).join(''));
