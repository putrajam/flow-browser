<p align="center"><img src="gambar/icon.png" width="112" alt="Logo Flow Browser, kipas empat bilah"></p>

<h1 align="center">Flow Browser</h1>

<p align="center">Browser kecil, serba bisa, untuk Windows. Ditulis dengan Rust, installernya di bawah 1 MB.</p>

<p align="center">
  <a href="https://github.com/putrajam/flow-browser/releases/latest/download/Flow-Browser-Setup.exe"><b>Unduh untuk Windows 10 dan 11</b></a>,
  buka <a href="https://flowbrowser.web.app">situsnya</a>, atau baca dalam <a href="README.md">English</a>
</p>

![Halaman tab baru Flow](gambar/beranda.webp)

## Yang bisa dilakukan

**Alat untuk halaman yang sedang dibuka.** `Alt+A` membuka dua belas alat, antara lain terjemahan, mode baca, tangkap layar, layar terbagi, unduh video, kode QR, dan tautan tanpa pelacak.

**Bisa dipakai aplikasi AI.** Flow punya server [MCP](https://modelcontextprotocol.io) bawaan, jadi aplikasi AI yang mendukung MCP bisa membuka halaman, membaca, mengeklik, dan mengetik. Mati sampai kamu menyalakannya. AI hanya memegang tab yang dibukanya sendiri, dan kolom sandi serta kartu ditolak.

**Kunci.** Profil atau satu situs bisa diberi kata sandi. Sandi yang disimpan ada di brankas terenkripsi AES-256-GCM; kata sandi utamanya tidak pernah ditulis ke disk.

**Tab sesukamu.** Tab di atas atau di samping, grup, layar terbagi, dan panel samping. Tab yang lama ditinggal tidur, dan memori bisa dibatasi.

Juga ada pemblokir iklan (EasyList dan EasyPrivacy), extension Chrome, skrip pengguna, unduhan banyak jalur, Tab Angin yang tertutup sendiri, DNS terenkripsi, profil, folder bookmark, dan menu dalam 22 bahasa.

## Pasang

1. Unduh **Flow-Browser-Setup.exe** dari [rilis terbaru](https://github.com/putrajam/flow-browser/releases/latest).
2. Buka. Tidak perlu hak administrator.

Flow belum punya tanda tangan digital, jadi Windows bisa menampilkan peringatan SmartScreen. Cocokkan dulu SHA-256 berkasnya dengan yang tertulis di halaman rilis, baru pilih **Info selengkapnya**, lalu **Tetap jalankan**:

```powershell
Get-FileHash .\Flow-Browser-Setup.exe
```

**Portabel:** buka **Flow-Portable.zip**, lalu jalankan `Flow.exe`. Datanya tersimpan di folder `Data` di sebelahnya.

Privasi, pintasan, dan cara build ada di [README berbahasa Inggris](README.md). Ada masalah atau ide? [Tulis di sini](https://github.com/putrajam/flow-browser/issues/new/choose), boleh dalam bahasa Indonesia.
