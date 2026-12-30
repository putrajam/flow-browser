// Saring target/uji/teks.txt (dari `build.bat test tulis_teks -- --ignored`) menjadi teks yang tampak seperti kalimat untuk orang.
import fs from 'fs';
const kode = /^(https?:|M-?[\d.]|[\d\s.,%#-]+$|[a-z][\w-]*$|\.|#|\(|\[|--|[a-zA-Z]+[A-Z]\w*$)|=>|[\w-]+:\s?[\w-]+;|^[a-z-]+( [a-z]+-[a-z-]+)+$|querySelector|\{\d+\}(px|%|ms)/;
const lihat = new Set(); let berkas = '';
for (const baris of fs.readFileSync('target/uji/teks.txt', 'utf8').split('\n')) {
    if (baris.startsWith('## ')) { berkas = baris; continue; }
    if (!/[a-zA-Z]{2}/.test(baris) || lihat.has(baris) || kode.test(baris) && !/^[a-z]+ [a-z]+( [a-z]+)*[.,]?$/.test(baris)) continue;
    lihat.add(baris); if (berkas) { console.log(berkas); berkas = ''; } console.log(baris);
}

// Terjemahan ditanam ke kode, jadi tiap berkas dalam tiap bahasa harus tetap JavaScript yang sah.
import vm from 'vm';
let rusak = 0;
for (const bahasa of fs.readdirSync('target/uji/teks')) for (const nama of fs.readdirSync('target/uji/teks/' + bahasa)) {
    const isi = fs.readFileSync(`target/uji/teks/${bahasa}/${nama}`, 'utf8');
    const skrip = nama.endsWith('.js') ? [isi] : [...isi.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((cocok) => cocok[1]);
    for (const satu of skrip) try { new vm.Script(satu); } catch (galat) { rusak++; console.log('RUSAK', bahasa, nama, galat.message); }
}
console.log('bahasa diperiksa', fs.readdirSync('target/uji/teks').length, 'rusak', rusak);
