# Arsitektur

Dibuka seperlunya: cara kerja, data, modul Rust, kejadian, dan RPC. Titik masuknya [AGENTS.md](../AGENTS.md).

## Cara kerja dalam satu menit

```
Jendela tao (Win)
 ├─ shell: satu WebView2 profil "shell" → ui/index.html (bar, tab, menu, halaman internal)
 └─ tabs: tiap tab satu WebView2 asli, anak jendela, ditaruh DI ATAS shell
        halaman web ── window.ipc ──► Ev::Page ─┐
 shell: pufu.* (ui/shim.js) ── ipc ► Ev::Shell ─┤► loop utama App::event ─► App::call / App::later
 thread lain ── proxy.send_event(UserEvent) ────┘        │
                                         App::emit ─► pufuEmit(channel) ─► pufu.on.*
```

- **Semua keadaan ada di `App` (src/main.rs) di thread utama.** Objek COM hanya boleh disentuh di sana. Pekerjaan lama (jaringan, berkas besar) jalan di `std::thread`, lalu mengirim `Ev` lewat proxy.
- **Panggilan UI ke Rust:** `pufu.grup.metode(...)` di `ui/shim.js` menjadi pesan `{id, method, args}` ke `Ev::Shell`. Jawaban langsung ditangani `App::call`; yang menunggu mesin web ditangani `App::later`; yang memakai thread ditangani di `App::event` cabang `Ev::Shell`, lalu dibalas `Ev::Reply(win, id, value)`.
- **Tab di atas shell.** Karena halaman web adalah jendela asli, menu HTML tidak bisa menutupinya. `sendLayout` di shim.js mengirim posisi tiap `.pane`, daftar "lubang" untuk elemen mengambang (`FLOATING`), dan tanda `COVERING` / `MODAL`. `App::layout` memotong region jendela tab. **Panel mengambang baru wajib ditambahkan ke `FLOATING`, layar penuh baru ke `COVERING`, dialog baru ke `MODAL`.** Kalau lupa, panelnya tertutup halaman web.
- **Profil** = proses dan folder sendiri. `--profile=<id>` dan `--user-data-dir=<folder>` dibaca di profiles.rs. Tautan dari aplikasi lain datang sebagai `--buka <alamat>`: semua yang sesudahnya bukan flag. `--mcp` menjalankan server MCP (agen.rs) tanpa jendela. `--daftar` (dipakai installer) mendaftarkan browser ke Windows lalu keluar. Id khusus: `default`, `guest` (dihapus saat tutup), `picker` (membuka picker.html).
- **Pembukaan:** `kerangka.rs` menggambar kerangka jendela dengan GDI sebelum mesin web menyala. Tab pertama dibuat lebih dulu selagi UI dimuat (`ready_tab`), lalu diambil alih `tab:create` dengan id yang sama. Semua skrip index.html disajikan sebagai satu `semua.js` (`shell_page`). Selama halaman belum datang, `.kerangka` di pane tampil (shim.js, paling lama `WAIT_MS`).
- **Halaman lebih dulu saat dibuka.** `open_first` membuat tab pertama dan memuat alamatnya sebelum WebView2 shell dibuat; `Early` menampung kejadian tab itu sampai UI mengambilnya lewat `tab_call("create")` tanpa memuat ulang. `tab::engine` membuat mesin web sekali dan memanaskannya; `tab::cool` menutup pemanasnya.
- **Tinggi bar judul** `--bar-h` 42px (rapat 36px); tab setinggi bar supaya ujung atas layar tetap kena klik. Daftar tab (`#tab-list-btn`) ada di paling kiri.
- **Menu titik tiga** punya bidang akun, lima tombol kotak (Pengaturan, Extension, Riwayat, Bookmark, Unduhan), Layar terbagi, blok "Halaman ini", dan baris bawah tetap (`.menu-foot`). Klik akun mengganti isinya dengan `accountNodes()` (profiles.js), yang juga dipakai panel akun. Yang tidak ada di menu (Tab Angin, hapus data, palet, pengelola tab, pintasan, alat pengembang) tetap ada di Pengaturan, pintasan, dan `COMMANDS`.
- **Panel mengambang mulai di `--panel-top`**, di bawah toolbar, supaya toolbar tidak tertimpa. Pengaturan tanpa garis pemisah: kelompoknya bidang abu-abu. Avatar bulat, kecuali Sudut diatur Kotak.
- **Alat situs** (Alt+A, `openToolsPanel`): tiga kelompok berisi empat alat, pintasannya dibaca lewat `keysOf`.
- Menu titik tiga: cari di halaman, grup tab, dan kata sandi sengaja tidak ada di sini.
- **Tab Angin** = satu tab incognito di jendela biasa (`webview.wind`, `Tab.private`), tertutup sendiri setelah `windMinutes`. Tidak menulis riwayat, sesi, sandi, atau skrip, dan tidak bisa dipindah jendela.
- **Login ganda** = beberapa login situs yang sama dalam satu profil Flow. `webview.login` (0 = utama, 2, 3; `LOGINS` di script.js, `SLOTS` di main.rs) menjadi profil mesin web `login-N`, foldernya `EBWebView/WV2Profile_login-N`. Menurun ke tab yang dibuka dari situ, ikut sesi dan pindah jendela. Riwayat, bookmark, izin, dan sandi tetap bersama; extension hanya jalan di login utama. `clear_data` menghapus semua login, juga yang tabnya tidak terbuka. Di elemen jangan memakai nama `slot`: itu atribut HTML dan nilainya selalu teks. Kata "akun" di UI berarti profil Flow, jadi di sini dipakai "login". Tombol profil menumpuk satu gambar per login yang terbuka (`paintLogins`, profiles.js) dan tampil sendiri walau `showProfile` mati; warnanya sama dengan nomor di tab, dimatikan lewat `showLogins`. Uji: `login-ganda.js`.
- **Login akun lain di tab** (`Buka dengan akun …`): `webview.login` berisi id profilnya (teks). `borrow_login` (main.rs) membuat mesin web kedua di folder `WebView` profil itu dengan setelan mesin profil itu (`Ctx.lent`, nomor `slot` mulai `LENT`), jadi semua situsnya sudah masuk dan bisa berjalan bersama jendelanya. Argumen mesin kedua proses harus sama persis, kalau tidak mesin menolak (0x8007139F). Profil yang punya kunci apa pun tidak dipinjamkan (`Profiles::lend`). Gagal berarti tab tidak dibuat, tidak pernah jatuh ke login utama. Riwayat, izin, dan bookmark tetap milik jendela yang membuka; hapus data tidak menyentuh akun yang dipinjam. Uji: `akun-tab.js`.
- **Mode privat** = jendela di proses yang sama dengan WebView2 incognito; tidak menulis riwayat, sesi, atau skrip.

## Data di komputer pengguna

`%LOCALAPPDATA%\Pufutara Browser\` berisi `profiles.json`, `Alat/yt-dlp.exe`, dan satu folder per profil: `Default`, `Guest`, `Picker`, atau `Profiles/<id>`. Isi folder profil:

| Berkas | Isi | Modul |
|---|---|---|
| settings.json | hanya kunci yang dikenal `defaults()` di store.rs | store.rs |
| bookmarks.json, history.json (maks 5000), session.json, window.json, permission-preferences.json | sesuai namanya | store.rs |
| vault.json | sandi, AES-256-GCM, kunci scrypt dari kata sandi utama | vault.rs |
| locks.json | hash kata sandi kunci, situs terkunci, waktu fokus | guard.rs |
| Extensions/, Scripts/ | extension terbongkar + index.json, skrip pengguna | extensions.rs, scripts.rs |
| WebView/EBWebView/ | profil mesin web; `Local State` memuat setelan DNS | engine_dns di main.rs |
| latar | gambar latar beranda | background di main.rs |
| Ikon/ | ikon situs yang pernah dibuka | ikon.rs |
| Tautan/ | tautan dari aplikasi lain yang menunggu dibuka jendela yang sudah jalan | profiles.rs |

Penulisan JSON selalu lewat `util::write_json` (tulis ke berkas sementara, lalu ganti nama). Format harus tetap bisa membaca data versi 2.x dan 3.x lama.

## Modul Rust (src/)

| Berkas | Tanggung jawab dan hal yang perlu diingat |
|---|---|
| taskbar.rs | Ikon dan tombol taskbar per profil. Profil selain utama punya AppUserModelID `Pufutara.Flow.<id>`; profil utama tanpa id supaya menyatu dengan pintasan yang disematkan. Kalau profilnya lebih dari satu, `sendTaskbarIcon` (profiles.js) menggambar logo dengan gambar profil di sudut ke `<profil>/ikon.ico`. Uji: `taskbar.js` |
| main.rs | `App`, `Win`, `Download`, loop kejadian, semua RPC, unduhan, izin, dialog, extension, terjemahan, DNS mesin, `main()` |
| tab.rs | Membuat tab dan memasang semua kejadian WebView2 (`attach`), enum `Ev`, `Ctx` bersama, pintasan keyboard di halaman (`command`) |
| store.rs | Setelan bawaan (`defaults`), bookmark, riwayat, sesi, saran lokal |
| guard.rs | Kunci profil, kunci situs, mode fokus, blokir situs. `gate(url)` menentukan boleh tidaknya sebuah alamat; dipanggil di NavigationStarting, frame, dan jendela kecil. Saat terkunci hanya metode di `allowed()` yang dilayani; RPC baru otomatis tertolak saat terkunci |
| vault.rs | Brankas sandi. Kata sandi utama tidak pernah ditulis; lupa berarti isinya hilang, memang begitu |
| profiles.rs | Daftar profil, proses per profil, `claim` (satu proses per profil lewat event Windows), impor data 2.x |
| net.rs | HTTP kecil lewat WinHTTP + modul `dns` (DoH). `Answer` meminjam `Link`: sesi harus hidup sampai isi selesai dibaca |
| cepat.rs | Unduhan banyak jalur. Operasi milik mesin web dijeda sebagai cadangan; kalau server menolak Range atau berkas berubah, operasi itu diteruskan |
| clip.rs | Unduh video lewat yt-dlp. Diunduh sekali dari rilis resmi, SHA-256 dicek, dijalankan di dalam job object |
| extensions.rs | Pasang folder/.crx/tautan Web Store, batasi situs (menulis ulang manifest), jembatan side panel. `wants_tabs`: extension yang skripnya jalan di semua situs tapi tanpa izin `tabs` diberi izin itu, karena popup Flow bukan bagian dari jendela tab dan mengenali tab aktif lewat alamatnya (sisi.js) |
| scripts.rs + gm.js | Skrip pengguna gaya Tampermonkey di dunia JavaScript terpisah, izin `@connect` |
| adblock.rs | Memutuskan blokir: EasyList/EasyPrivacy kalau sudah ada (`filterLists`), selain itu daftar pendek bawaan |
| saringan.rs | Pembaca aturan EasyList (`Lists::new/blocks/hidden`). Aturan yang tidak dikenal dilewati. Daftarnya diunduh `update::filters` ke `<akar data>/Saringan` tiap 4 hari, hanya di build rilis; exe debug memakai `FLOW_SARINGAN` |
| youtube.js | Membuang jadwal iklan dari data pemutar YouTube. Belum dibuktikan dengan iklan sungguhan |
| sinkron.rs + google.txt | Sinkronisasi lewat Google Drive, lihat bagian Sinkronisasi |
| update.rs | Pembaruan diam-diam: baca `pembaruan.json`, cek SHA-256, tukar exe di tempat |
| page.js | Skrip di frame teratas tiap halaman: kolom sandi, tawaran simpan sandi, tanda klik "buka di latar". Halaman tidak dipercaya |
| sisi*.js | Tiruan API side panel Chrome untuk extension, juga menebak tab aktif untuk popup |
| popup.js | Skrip di popup extension: melaporkan ukuran isinya, Esc menutup, tab dan halaman opsi dibuka di Flow. Jendelanya `Popup` di main.rs, tanpa bingkai, di bawah ikon |
| utama.rs | Browser utama Windows: `register` menulis kunci HKCU, `is_default`, `ask` membuka Setelan Windows. Windows 10/11 tidak mengizinkan aplikasi memilih dirinya sendiri |
| agen.rs | MCP. `run` (`--mcp`) = server stdio yang dijalankan aplikasi agen; `serve` = penerima di tiap browser, 127.0.0.1 dengan token acak di `<profil>/agen.json`. `CHOSEN` = profil yang dipakai proses MCP ini; sekali terpakai tidak berganti sendiri, `flow_profil` yang menggantinya. Mati secara bawaan (`agentAccess`, per profil). Alat baru: tulis di `tools()` dan `AGENT_TOOLS` (ui/agen.js). Batasnya di ui/agen.js: hanya tab buatan agen, hanya http(s), kolom sandi/kartu ditolak, situs terkunci tetap tertutup. Klik memakai `agent.mouse` (tetikus sungguhan lewat CDP) kalau tabnya tampil dan titiknya tidak tertutup, selain itu klik buatan. Nomor elemen menempel ke elemennya (`agentKit`) dan tidak dipakai ulang di tab itu |
| bahasa.rs | Bahasa tampilan: kamus `bahasa/en.tsv` dipasang ke berkas UI saat disajikan, `t` untuk teks tetap di Rust, `reply` untuk isi `error`/`note` |
| kerangka.rs | Kerangka jendela saat dibuka; letaknya meniru style.css |
| ikon.rs | Ikon situs per profil; lihat jebakan.md |
| util.rs | JSON, hex, acak, salin folder, `is_http`; `flags` dan `target` memisahkan flag dari alamat di baris perintah |

### Kejadian `Ev` (tab.rs)
`Shell` RPC dari UI. `Page` pesan halaman. `Tab(win, id, nama, data)` diteruskan ke elemen `<webview>` sebagai Event DOM (did-navigate, title, favicon, nav-state, audio, gate, focus, ...). `Emit(win, channel, data)` ke `pufu.on`. `Reply` jawaban RPC. `Dialog`, `Permission`, `Download` menyimpan deferral sampai pengguna menjawab. `Fast` kabar cepat.rs, `Clip` kabar yt-dlp, `Script*` skrip pengguna, `Extension*`/`Package`/`Side`/`PopupLeft` extension, `Update`/`UpdateTick` pembaruan, `Suggest` saran pencarian, `Fullscreen`, `Blocked`, `Raise` (exe dibuka lagi).

### RPC (`App::call` kecuali disebut lain)
- **window**: minimize, toggleMaximize, toggleFullscreen, getState, resize, close, createNew({private,url}), moveTab, others, dragStart, takeLinks, welcomed (jendela sambutan 640×520 menjadi 1280×800)
- **tab:** (`tab_call`): create, close, load, focus, back, forward, reload, hard-reload, stop, suspend, zoom, mute, devtools, print, state, side-active, home-profile. Dipanggil lewat metode elemen `<webview>` di shim.js, bukan langsung
- **later()**: tab.eval, tab.eval-async, page.capture, page.savePage, agent.snapshot, agent.mouse, site.cookies, site.clear, data.tabMemory (KB per proses)
- **pakai thread (cabang Ev::Shell)**: history.suggestWeb, scripts.fetch, tools.dnsTest, tools.translate, extensions.installStore
- **settings** get, set, pickFolder, pickBackground. **theme.set**. **layout**. **find**. **respond** (jawaban izin/dialog)
- **sync** status, now, login, logout(hapus salinan) (dua yang terakhir pakai thread)
- **bookmarks** list, add, remove, removeByUrl, update, import, order, export, renameFolder. **history** list, add, remove, removeUrl, clear, suggest. **browser** isDefault, askDefault. **session** save, load
- **profiles** list, open, create, update, remove, setPicker. **downloads** list, openFolder, action(id, pause|resume|cancel|open|show|remove)
- **vault** status, setup, unlock, lock, changeMaster, list, reveal, add, update, remove, saveConfirm, saveDismiss
- **lock** status, gate, now, idle, setup, change, unlock, site, configure, focus, stopFocus
- **extensions** list, installFolder, installCrx, setEnabled, restart, setPinned, setSites, remove, popup. **scripts** list, code, put, setEnabled, forget, remove
- **update** check, state, restart. **clip** start, ready. **site** permissions, permit("asal|izin", allow|deny|""). **data** clear, adblockStats. **certificates.allow**. **tools.qr**. **page.openExternal**

Menambah RPC: tulis cabangnya di Rust, lalu daftarkan namanya di `group(...)` shim.js. Kejadian baru: `self.emit/broadcast` lalu `on('channel')` di shim.js.
