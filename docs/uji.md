# Uji

`node alat/uji/<nama>.js` membuka exe debug dengan profil sementara dan mengendalikannya lewat CDP (`alat/uji/alat.js`). Bangun dulu: `ui/` tertanam di exe. `RILIS=1` memakai exe rilis, `FOTO=1` menyimpan foto ke `target/uji/foto`. Kode keluar 0 berarti lulus.

Tiap skrip memakai port sendiri, tapi uji yang memakai fokus atau posisi jendela (daftar `TAMPIL` di alat.js) harus jalan sendirian; berebut fokus membuatnya gagal palsu. Sisanya dibuka di luar layar (`FLOW_LUAR`, hanya exe debug), supaya tidak mengganggu yang memakai komputer.

| Uji | Yang diperiksa |
|---|---|
| tab | Ctrl+klik, ikon suara |
| baca | mode baca memilih artikelnya |
| saran | sesuai namanya |
| tombol-alat | sesuai namanya |
| situs-profil | sesuai namanya |
| sambutan | sesuai namanya |
| layar-terbagi | sesuai namanya |
| panel-samping | sesuai namanya |
| popup-ekstensi | `VSC=<folder extension>` menguji Video Speed Controller asli, `LAMA=<exe>` memperbarui dari versi lama; hanya exe debug, kecuali `KLIK=1 TAMPIL=1` yang mengeklik sungguhan dan harus sendirian |
| pilih-video | sesuai namanya |
| kunci-profil | sesuai namanya |
| kunci-situs | sesuai namanya |
| memori | sesuai namanya |
| bookmark | folder, impor, pintasan, EasyList |
| samping | tab samping dan kotak alamatnya |
| tulang | kerangka tab baru, gerak tab samping, tombol layar terbagi |
| performa | kipas memori, cache tanpa disk, akselerasi |
| menu | menu titik tiga, tombol terjemah, kelompok Pengaturan |
| muat-awal | tab pertama tampil sebelum UI |
| portabel | sesuai namanya |
| sinkron | server Google tiruan |
| ram | RAM per proses untuk membandingkan argumen mesin |
| dns | butuh internet |
| unduhan | sesuai namanya |
| unduhan-cadangan | sesuai namanya |
| perbarui | data dari versi lama tetap utuh |
| buka-lagi | dibuka lagi tepat setelah ditutup |
| gerak | kotak panel diam, isi bergerak sekali |
| tab-banyak | grup, sesi, saran, tautan dari luar |
| alamat-halaman | halaman Flow sebagai tab |
| jendela-baru | login, blob, popup tanpa klik |
| flow | tab baru, latar, setelan, Tab Angin |
| agen | MCP: izin, tab, token |
| agen-lanjut | MCP: tunggu, langkah beruntun, klik, gulir, titik gambar, profil, dibuka ulang |
| ganti-mesin | Flow tetap terbuka saat mesin web lama dengan setelan lain masih jalan, macet, atau ditahan. `PORT=` memilih port lain |
| akun-tab | login akun lain di tab; layar terbagi di menu |
| ikon-ai | butuh internet; gambar tombol AI |
| bahasa | sambutan, Pengaturan, dan semua halaman tanpa sisa teks Indonesia; ganti bahasa |
| bahasa-lain | kamus yang diunduh; `node bahasa-lain.js de,ar [port]` |
| terjemah | butuh internet; juga tab samping, menu ringkas, tombol tutup, dan profil |
| klik-kanan | menu gambar; `FLOW_MENU`/`FLOW_PILIH` hanya di exe debug |
| ikon | ikon situs, tab tidur, tempel dan buka, Ctrl+Enter, tutup kiri |
| login-ganda | cookie terpisah, sesi, pindah jendela, hapus data |
| zoom | Ctrl+gulir asli lewat roda.ps1, cubitan |
| tombol-asli | Ctrl+F dan zoom ditekan sungguhan |
| buka | mengukur lama pembukaan; `EXE=<exe>` untuk membandingkan |
