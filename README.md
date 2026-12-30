# Flow Browser

Browser kecil, serba bisa, untuk Windows 10 dan 11. Ditulis dengan Rust; halaman web digambar oleh WebView2, mesin Edge yang sudah ada di Windows, jadi installernya kurang dari 1 MB.

Unduh: https://flowbrowser.web.app

- Dua belas alat di satu tombol (Alt+A): terjemahan, mode baca, tangkap layar, layar terbagi, unduh video, kode QR, dan lainnya
- MCP bawaan, supaya aplikasi AI bisa memakai browser ini. Mati secara bawaan
- Extension Chrome, pemblokir iklan, unduhan banyak jalur, brankas sandi, profil, kunci situs
- Menu dalam 22 bahasa

## Build

Butuh Rust dan Visual Studio Build Tools (C++).

```
cargo build --release
cargo test
```

Hasilnya `target/release/Pufutara.exe`. `Pufutara` adalah nama lama Flow, sengaja dipertahankan supaya pembaruan dan data pengguna tidak putus. `build.bat` memakai letak perkakas di komputer pembuatnya.

UI di `ui/` ditulis dengan HTML, CSS, dan JavaScript biasa, lalu ditanam ke exe saat build. Uji UI ada di `alat/uji/` dan butuh Node.js, misalnya `node alat/uji/tab.js`.

## Lisensi

[MIT](LICENSE). Huruf Inter dan Caveat memakai SIL Open Font License; teksnya ada di `ui/assets/fonts/`.
