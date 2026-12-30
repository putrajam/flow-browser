// Siapkan berkas rilis di folder rilis/: installer untuk halaman unduhan, dan exe untuk auto update.
// Pakai: build.bat, lalu node siapkan-rilis.mjs. Isi rilis/ disalin ke browser/unduh/ saat diterbitkan.
import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const LIMIT = 25 * 1024 * 1024; // batas Cloudflare Pages per berkas
const nsis = process.env.MAKENSIS || path.join(process.env.LOCALAPPDATA, 'electron-builder/Cache/nsis/nsis-3.0.4.1/makensis.exe');
const version = fs.readFileSync('Cargo.toml', 'utf8').match(/^version = "(\d+\.\d+\.\d+)"/m)[1];
const exe = fs.readFileSync('target/release/Pufutara.exe');
if (!exe.includes(Buffer.from(version))) throw new Error(`Exe belum dibuild ulang untuk versi ${version}.`);

fs.rmSync('rilis', { recursive: true, force: true });
fs.mkdirSync('rilis');
const installer = `rilis/${version}-1.bin`;
execFileSync(nsis, ['/V2', '/INPUTCHARSET', 'UTF8', `/DVERSI=${version}`, `/DKELUAR=${installer.replace('/', '\\')}`, 'installer.nsi'], { stdio: 'inherit' });
const setup = fs.readFileSync(installer);
if (setup.length > LIMIT || exe.length > LIMIT) throw new Error('Berkas melewati batas 25 MB Cloudflare Pages.');

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const write = (name, data) => fs.writeFileSync(`rilis/${name}`, JSON.stringify(data));
fs.writeFileSync(`rilis/pufutara-${version}.bin`, exe);
// Kamus yang diunduh saat bahasa dipilih; yang lama tetap di situs untuk Flow versi lama.
fs.mkdirSync('rilis/bahasa');
for (const baris of fs.readFileSync('bahasa/daftar.tsv', 'utf8').trim().split('\n')) { const [kode, hash] = baris.trim().split('\t'); fs.copyFileSync(`bahasa/${kode}.tsv`, `rilis/bahasa/${kode}-${hash.slice(0, 8)}.tsv`); }
// Versi portabel: folder Data di sebelah exe membuat semua data tersimpan di sana (portable di util.rs).
const portabel = `flow-portabel-${version}.zip`, isi = fs.mkdtempSync(path.resolve('target', 'portabel-'));
fs.mkdirSync(`${isi}/Flow Browser/Data`, { recursive: true });
fs.writeFileSync(`${isi}/Flow Browser/Flow.exe`, exe);
fs.writeFileSync(`${isi}/Flow Browser/Data/BACA.txt`, 'Folder ini menyimpan data Flow. Jangan dihapus: tanpa folder ini Flow menyimpan data di akun Windows.\r\nThis folder holds your Flow data. Keep it: without it, Flow stores data in the Windows account.\r\n');
execFileSync(path.join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', path.resolve('rilis', portabel), 'Flow Browser'], { cwd: isi });
fs.rmSync(isi, { recursive: true });
write('info.json', { name: `Flow-Browser-Setup-${version}.exe`, size: setup.length, sha256: sha256(setup), parts: [`${version}-1.bin`], portable: portabel });
write('pembaruan.json', { version, file: `pufutara-${version}.bin`, sha256: sha256(exe) });
console.log(`Versi ${version}: installer ${(setup.length / 1048576).toFixed(1)} MB, exe ${(exe.length / 1048576).toFixed(1)} MB`);
