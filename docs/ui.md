# UI

Dibuka seperlunya: berkas `ui/`, bahasa, gerak, dan resep. Titik masuknya [AGENTS.md](../AGENTS.md).

## Berkas

Skrip biasa, bukan modul: semua fungsi global dan berbagi ruang nama, jadi nama tidak boleh kembar antar berkas. Urutan muat di index.html: shim, orbit, photos, address, suggest, lalu sisanya (lihat index.html). Tidak ada build step; isi `ui/` ditanam saat cargo build (jadi perubahan UI tetap perlu build).

| Berkas | Isi |
|---|---|
| shim.js | `window.pufu`, elemen `<webview>` buatan sendiri (`createWebview`, `pufuState`), menu klik kanan, posisi dan lubang, tepi jendela |
| script.js | Inti: objek `App`, tab (`createTab`, `switchTab`, `closeTab`), kotak alamat, zoom, bookmark bar, sesi, `handleCommand`, `init` |
| tabs.js | Grup, urutan, daftar tab (tombol angka), tutup yang kembar, `restoreTabs`. `arrangeTabs` dipanggil tiap kali susunan berubah |
| engines.js | Mesin pencari buatan sendiri (tersimpan di `customBangs`) dan ajakan menjadikan browser utama |
| screens.js | Layar error, `COMMANDS` + palet perintah, mode baca, tangkap layar, halaman tugas/pintasan/tentang |
| settings.js | `settingSections()`: bagian → kelompok → baris; satu bagian tampil sekali waktu, `openSettingsAt(id)`. Ikon baris di `ROW_GLYPHS`. `settingRow.pick/toggle/slide/text/lines/color` |
| gerak.js | `moveIn`, gerak masuk panel |
| look.js | Tema dan bentuk, `setSetting`, batas memori (`trimMemory`), **`NEWS`** (kabar pembaruan) |
| tools.js | Kotak alamat berwarna, panel situs, halaman setelan situs, panel Alat, QR, terjemahan, penunjuk video |
| panels.js, pages.js | Unduhan, temukan, izin, dialog (`openDialog`), halaman riwayat/bookmark/unduhan |
| guard.js, passwords.js, profiles.js, extensions.js, split.js | sesuai namanya; split.js juga panel samping dan pindah tab antar jendela |
| bookmarks.js | Bar, folder, seret, impor/ekspor HTML, halaman bookmark |
| shortcuts.js | Pintasan yang bisa diganti (`shortcuts: {perintah: "bit:vk"}`, kosong = mati); berlaku juga saat fokus di halaman (`command_for`, tab.rs) |
| sync.js | Baris Pengaturan sinkronisasi dan penerapan hasilnya |
| agen.js | Perintah dari agen AI (`AGENT_TOOLS`) dan baris Pengaturan, Agen AI |
| onboarding.js | `ONBOARDING`: satu hal per langkah, `ONBOARDING_SCENES`: adegan bergerak sekali di atasnya. Kunci profil/situs hanya dikenalkan |
| suggest.js, address.js | Bang, pilihan AI, saran; ketikan menjadi alamat |
| tegel.js (juga `HOME_SCENES`/`HOME_BACKGROUNDS`, latar tab baru), avatars.js, orbit.js, photos.js | Gambar latar, avatar profil, permainan offline, ilustrasi error |
| home.html, picker.html + picker.js | Beranda tab baru (berkomunikasi lewat event `pufu-send`), pemilih profil |

- Tab: id `tab-<nomor>`; `tabEntry(id)` memberi `{element, webview}`; `webview.pufuState` memuat `url, back, forward, muted, playing, made, committed`. `made=false` berarti halamannya belum/tidak lagi ada di memori dan dimuat saat dibuka (`wake`).
- **Halaman Flow (setelan, riwayat, ...) adalah isi tab**, beralamat `flow://<nama>`. `webview.page` = halaman yang tampil, `webview.trail` = jejak Kembali/Maju (keterangan di pages.js). Selama tampil, `safeUrl(webview)` memberi alamat halaman itu dan webnya tidak digambar. Buka dengan `openPageView(nama)`; `true` sebagai argumen kedua berarti di tab ini juga. Alamat lama `pufutara://` masih diterima. Situs web tidak boleh membukanya. Tab yang dibuka khusus untuk halaman tidak punya WebView2, jadi hampir tidak memakan memori.
- Perintah: satu nama dipakai di `command()` (tab.rs, saat fokus di halaman), `commandFromEvent` (script.js, saat fokus di shell), `COMMANDS` (palet), dan `handleCommand`. Pintasan baru harus masuk ke keempatnya.
- Warna hanya lewat variabel CSS di awal style.css; tema gelap = `body.dark-theme`.
- Teks dari situs selalu lewat `textContent`, tidak pernah `innerHTML`.

### Bahasa (bahasa.rs + bahasa/en.tsv)
- 22 bahasa, sama dengan `TRANSLATE_LANGUAGES`. Pilihan ada di langkah pertama sambutan dan di Pengaturan, Utama (`language`); dipakai setelah dibuka ulang. Profil yang belum memilih, tamu, dan pemilih profil mengikuti profil Default. Pemasangan baru (belum `welcomed`) mulai dalam Inggris; pengguna lama tanpa pilihan tetap Indonesia.
- Teks baru ditulis dalam bahasa Indonesia seperti biasa, lalu tambahkan barisnya di `bahasa/en.tsv`: `teks asli<TAB>terjemahan`, persis seperti di kode (termasuk `\n`); `${...}` menjadi {0}, {1}, dan urutannya boleh diubah. Teks yang belum ada di kamus tampil dalam bahasa Indonesia.
- Mencari yang tertinggal: `cmd /c .\build.bat test tulis_teks -- --ignored`, lalu `node alat/teks.mjs`. Uji `kamus_sah` menolak baris yang sudah tidak dipakai atau lubangnya tidak cocok.
- Seluruh literal yang sama ikut terganti di semua berkas. Jangan memakai kata yang ada di kamus sebagai nama keadaan, kunci, atau id. Judul kelompok di settings.js ditulis sebagai kunci berkutip supaya ikut terbaca.
- Hanya `en.tsv` yang ditanam. Dua puluh kamus lain (252 KB terkompresi) tidak muat di batas installer 1 MB, jadi `update::language` mengunduhnya dari `unduh/bahasa/<kode>-<hash>.tsv` saat dipilih ke `%LOCALAPPDATA%\Pufutara Browser\Bahasa`, dicek dengan SHA-256 di `bahasa/daftar.tsv`. Setelah pembaruan, kamus lama dipakai dulu dan yang baru diunduh di latar; teks yang belum ada tampil dalam bahasa Inggris.
- **Tiap kali en.tsv berubah, jalankan `node alat/terjemahkan.mjs` sebelum build** (hanya baris baru yang dikirim ke Google Translate). Hasil mesin diperbaiki lewat `bahasa/istilah.txt` (istilah ditulis tangan per bahasa) atau `bahasa/jelas.txt` (sumber Inggris yang lebih jelas), bukan di .tsv-nya. Belum diperiksa penutur asli.
- Kunci `id-ID` di kamus menentukan format tanggal dan angka. Bahasa Arab memakai `dir="rtl"`: tulis CSS dengan properti logis (`margin-inline-start`), dan pakai `RTL` (shim.js) untuk hitungan posisi di JS. Pesan untuk agen AI dan installer sengaja tidak diterjemahkan.

### Sinkronisasi (sinkron.rs + sync.js)
Bookmark, riwayat, dan setelan digabung lewat satu berkas `flow.json` di folder aplikasi Drive pengguna (`drive.appdata`; berkas Drive lain tidak terlihat). Sandi tidak ikut. Login lewat tab biasa dengan PKCE dan alamat balik 127.0.0.1. Kunci masuk ada di `sinkron.json`, dikunci DPAPI; keadaan bersama terakhir ada di `sinkron-lama.json`. Jalan 20 detik setelah dibuka, lalu tiap 10 menit. `merge` menggabungkan tiga arah: yang hilang sejak sinkron terakhir berarti dihapus, yang tidak ada di Drive tanpa penanda hapus tidak pernah dihapus. Setelan khusus komputer ada di `LOCAL_ONLY`.

**Tidak tampil selama `src/google.txt` belum berisi id klien** (baris pertama client ID jenis Desktop app, baris kedua client secret; cakupan `drive.appdata`).

### Versi portabel
Folder `Data` di sebelah exe (`util::portable`) menjadi akar data; tanpa ajakan browser utama. `siapkan-rilis.mjs` membuat zip-nya. Login situs dikunci Windows ke satu komputer.

### Terjemahan halaman (tools.js)
`translatePage` (Alt+T) menyala sampai dimatikan atau pindah situs. `pageTexts` berjalan di halaman dan mengirim teks di dekat layar per kalimat utuh; `<a i=n>` menandai potongannya (tautan, huruf tebal), dan `splitSentence` mengembalikannya ke tempatnya. Isi baru dan yang digulir ikut lewat MutationObserver. Isi `code` tidak diubah; iframe belum diterjemahkan. Bahasa tujuan = `translateTo` (22 pilihan di `TRANSLATE_LANGUAGES`, juga di langkah pertama sambutan); kosong berarti mengikuti bahasa Flow. `window.pufuTexts` di halaman menandai putaran yang sudah jalan, supaya dom-ready yang terlambat tidak memulai putaran kedua.

### Gerak (gerak.js + bagian "Gerak" di style.css)
Satu keluarga gerak, jangan menambah kurva baru.

1. Gerak hanya menjawab tindakan pengguna, sekali, lalu diam. Tidak ada animasi berulang, kecuali penanda memuat.
2. Masuk memakai `--keluar: cubic-bezier(.16, 1, .3, 1)`: cepat di awal, mendarat halus. Keluar langsung hilang.

| Kejadian | Gerak | Lama |
|---|---|---|
| Panel, menu, dialog, halaman internal, beranda | `masuk-naik`: naik 10px + pudar | .3s, jeda 22ms per butir, paling banyak 88ms |
| Tab baru | `masuk-besar`: skala .94 + naik 10px | .28s |
| Langkah onboarding | `masuk-samping`: 28px, arah ikut maju/mundur (`--arah`) | .42s, jeda 50ms |
| Layar kunci | isi `masuk-besar` | .34s |
| Toast | warna teks saja (`masuk-teks`) | .28s |
| Tombol | hover ganti warna; ditekan skala .96 | .15s |
| Saklar | kenop bergeser | .28s |

3. **Kotak panel mengambang tidak boleh memudar, bergeser, atau berubah ukuran.** Halaman web di bawahnya dilubangi persis seukuran kotak itu; kalau kotaknya bergerak, pinggirnya terpotong atau latar kosong terlihat. Hanya isinya yang bergerak. Karena itu juga tidak ada animasi keluar untuk panel.
4. Animasikan `transform`, `opacity`, dan warna saja. Jangan `transition: 0.2s` tanpa nama properti, jangan lebar/tinggi/posisi. Jangan menganimasikan jendela tab.
5. Isi yang digambar ulang tidak boleh ikut bergerak lagi. Pakai `moveIn(elemen)`: kelas `masuk` dipasang lalu dilepas. Panel baru: tambahkan id-nya di gerak.js. Saran kotak alamat dan palet perintah tidak dianimasikan karena berubah tiap ketikan.
6. Tidak menunda: panel bisa diklik dan kotak isian fokus sejak bingkai pertama. Halaman web tidak pernah dianimasikan.
7. Pakai `backwards`, jangan `forwards`/`both`: transform yang tertinggal membuat elemen `fixed` di dalamnya menempel ke induknya. Jangan membuka dialog dari dalam elemen yang masih bergerak.
8. Latar layar kunci tidak boleh memudar masuk, karena isi di baliknya sempat terlihat. Hanya isinya yang bergerak.
9. Panel yang bisa bergulir (`#site-panel`) isinya cukup memudar, supaya bilah gulir tidak berkedip.
10. Animasi tidak boleh berat atau terlalu ramai.
11. "Kurangi animasi" di Windows mematikan semuanya (`prefers-reduced-motion`), termasuk jedanya.

### Resep singkat
- **Setelan baru:** `defaults()` di store.rs, satu baris di `settingSections()`, lalu pemakaiannya. Kunci yang tidak ada di `defaults()` dibuang.
- **Tombol toolbar baru:** index.html, `show…` di `defaults()`, `settingRow.toggle`, dan `applyLook`. Semua tombol tambahan harus bisa disembunyikan.
- **Halaman internal baru:** `INTERNAL_PAGES` (script.js), `PAGE_TITLES` dan `pageRenderers` (pages.js), `PAGE_WORDS` (suggest.js) supaya disarankan.
- **Buka tab dari halaman:** `NewWindowRequested` di tab.rs. Ctrl+klik dan klik tengah dibuka di latar; jendela kecil berukuran (login) ditangani WebView2 sendiri (`SetHandled(false)`); tab baru dihubungkan ke pembukanya lewat deferral (`Ev::Opened`, `SetNewWindow`), kalau tidak `window.open` mengembalikan null dan login Google gagal. Yang muncul tanpa klik ditahan (`popup-held`).
