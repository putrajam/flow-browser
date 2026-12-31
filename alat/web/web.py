"""Menyusun landing/index.html dari web.html, angka.txt, unduh.js, dan katalog fitur di bawah. Jalankan: python alat/web/web.py"""
import re,json,pathlib
D=pathlib.Path(__file__).parent
L=D.parents[2]/'landing'/'index.html'
baca=lambda n:(D/n).read_text(encoding='utf8')
F={
'Tab dan jendela':[
('Layar terbagi','Dua tab berdampingan dalam satu jendela. Geser batasnya sesukamu.','Ctrl+Shift+D'),
('Lepas dan kembalikan tab','Tarik tab keluar jadi jendela baru, lalu kembalikan. Video dan tulisan yang belum dikirim tidak hilang.',''),
('Grup tab','Kelompokkan tab, beri nama dan warna, lalu lipat. Bisa juga dikelompokkan otomatis per situs.',''),
('Tab Angin','Tab privat yang menutup dirinya sendiri setelah 5 menit sampai 1 jam. Riwayat dan cookie-nya ikut hilang.','Ctrl+Shift+K'),
('Tiga kecepatan','Hemat, Seimbang, atau Kencang: satu pilihan mengatur tidur tab, batas memori, dan kartu grafis.',''),
('Tab di samping','Tab pindah ke kiri atau kanan dan bisa disembunyikan penuh. Kotak alamat naik ke baris paling atas.',''),
('Tab tidur','Tab yang lama ditinggal berhenti memakai prosesor. Tab yang bersuara tidak ditidurkan.',''),
('Batas memori','Lewat batas pilihanmu, tab lama dilepas dan dimuat lagi saat dibuka. Isian yang belum dikirim aman.',''),
('Kurangi tulisan ke SSD','Cache situs hanya di memori dan hilang saat Flow ditutup. Mati sampai kamu menyalakannya.',''),
('Tombol memori','Lihat pemakaian memori, klik untuk melepas tab lain tanpa menutupnya.',''),
('Situs yang tidak tidur','Musik, chat, dan halaman pilihanmu tetap jalan di latar.',''),
('Sematkan dan bisukan','Tab penting tetap di depan. Tab yang berisik dibungkam dengan mengeklik ikon suaranya.',''),
('Buka di latar','Tautan terbuka di tab baru tanpa meninggalkan halaman ini.','Ctrl+klik'),
('Pulihkan sesi','Tab terakhir kembali, dan baru dimuat saat kamu klik.',''),
('Buka lagi tab tertutup','Untuk yang tidak sengaja ditutup.','Ctrl+Shift+T'),
('Cari tab dan perintah','Ketik beberapa huruf, tekan Enter, selesai.','Ctrl+Shift+A'),
('Pengelola tab','Lihat tab mana yang paling banyak memakan memori.','Shift+Esc'),
('Jendela privat','Riwayat dan cookie hilang begitu ditutup.','Ctrl+Shift+N')],
'Kunci dan fokus':[
('Kunci profil','Kata sandi diminta tiap kali profil dibuka.',''),
('Kunci situs','WhatsApp, Gmail, atau situs lain minta kata sandi dulu.',''),
('Kunci cepat dan otomatis','Kunci seketika lewat keyboard, atau sendiri setelah laptop didiamkan.','Ctrl+Shift+L'),
('Mode fokus','Situs pengganggu ditahan sampai waktu belajarmu habis.',''),
('Fokus ketat','Tidak bisa dihentikan sebelum waktunya.',''),
('Blokir situs','Tutup satu situs dan semua subdomainnya sampai kamu buka lagi.','')],
'Alamat dan pencarian':[
('Tiga gaya kotak alamat','Nama situs ditonjolkan, nama situs saja, atau alamat lengkap.',''),
('Peringatan sandi','Muncul saat ada kolom sandi di alamat yang tidak aman atau jaringan lokal.',''),
('Aplikasi Google','Gmail, Drive, Dokumen, dan lainnya dari titik tiga di tab baru. Bisa diganti ke Ekosistem Pufutara.',''),
('Panel situs','Izin, zoom, iklan, dan cookie diatur langsung di satu panel kecil.',''),
('Bang','Ketik !yt lagu tidur, langsung mencari di YouTube. Ribuan kode lain juga jalan.',''),
('Bang buatan sendiri','Tambahkan kode untuk situs langgananmu.',''),
('Enam mesin pencari','Google, Bing, DuckDuckGo, Brave, Ecosia, Yahoo, atau alamatmu sendiri.',''),
('Tombol Tanya AI','Pilih Gemini, ChatGPT, Claude, Copilot, Perplexity, DeepSeek, Grok, atau alamat lain.',''),
('Server lokal','Buka localhost, alamat IP, dan nama komputer di jaringanmu.',''),
('Tautan bersih','Salin alamat tanpa penanda pelacak.','')],
'Alat untuk halaman':[
('Satu tombol, dua belas alat','Terjemahkan, mode baca, tangkap layar, layar terbagi, dan lainnya dari satu panel.','Alt+A'),
('Mode baca','Menu dan iklan hilang, tinggal tulisannya.','Ctrl+Shift+E'),
('Tangkap layar','Halaman tersimpan sebagai PNG.','Ctrl+Shift+S'),
('Kode QR','Ubah halaman ini, atau tulisan apa pun, jadi kode QR.',''),
('Terjemahkan di tempat','Teks halaman berganti bahasa tanpa pindah halaman, dengan 22 pilihan bahasa tujuan. Teksnya dikirim ke Google Translate.','Alt+T'),
('Video mengambang','Tonton di jendela kecil sambil mengerjakan hal lain.','Ctrl+Shift+P'),
('Gelapkan semua situs','Untuk situs yang belum punya mode gelap.',''),
('Menu 22 bahasa','Indonesia, Inggris, Melayu, Jawa, Sunda, Arab, Jepang, dan lainnya. Selain Indonesia dan Inggris diterjemahkan mesin dan diunduh saat dipilih.',''),
('Zoom per situs','Cubit touchpad atau Ctrl+gulir untuk memperbesar. Ukuran dari Ctrl+gulir diingat per situs.',''),
('Cari, cetak, simpan','Temukan kata, cetak, atau simpan halaman.','Ctrl+F'),
('Alat pengembang','Periksa halaman dan lihat kode sumbernya.','F12')],
'Unduhan':[
('Unduhan banyak jalur','Berkas besar diambil lewat sampai 16 jalur sekaligus kalau servernya mendukung.',''),
('Kecepatan dan sisa waktu','Angka asli, bukan perkiraan awal.',''),
('Jeda dan lanjutkan','Hentikan unduhan besar, teruskan nanti.','Ctrl+J'),
('Unduh video','Tombolnya muncul di situs video yang dikenal. Pemakaian pertama mengunduh alat yt-dlp, 23 MB. Unduh hanya yang boleh kamu simpan.',''),
('Tunjuk videonya','Di halaman berisi banyak video, klik saja yang kamu mau.',''),
('Suara saja','Simpan suaranya tanpa gambar.',''),
('Folder sendiri','Pilih satu folder tetap, atau ditanya setiap kali.','')],
'Agen AI':[
('Kendali lewat MCP','Claude, Cursor, dan aplikasi AI lain bisa membuka, membaca, mengeklik, dan mengisi situs lewat Flow. Mati sampai kamu menyalakannya.',''),
('Beberapa langkah sekaligus','Agen bisa menunggu halaman dan menjalankan beberapa langkah dalam satu panggilan.',''),
('Tab terpisah','Agen hanya melihat tab yang ia buka sendiri. Kolom sandi dan kartu tidak bisa ia isi.','')],
'Extension dan skrip':[
('Extension Chrome','Pasang dari tautan Chrome Web Store, berkas .crx, atau folder. Yang butuh fitur khusus Chrome mungkin tidak jalan.',''),
('Panel samping','Extension yang butuh panel samping dibuka di sebelah halaman.',''),
('Batasi aksesnya','Tentukan situs mana saja yang boleh dibaca sebuah extension.',''),
('Sematkan, matikan, sembunyikan','Atur satu per satu, atau hilangkan semua ikonnya.',''),
('Skrip pengguna','Pasang skrip .user.js, format yang sama dengan Tampermonkey.','')],
'Profil dan sandi':[
('Folder bookmark','Seret untuk mengurutkan, impor dari browser lama, ekspor kapan saja.',''),
('Pintasan buatanmu','Ganti atau matikan pintasan keyboard satu per satu.',''),
('Banyak profil','Login, bookmark, riwayat, extension, dan tampilan terpisah.','Ctrl+Shift+M'),
('Beberapa login','Dua atau tiga akun di situs yang sama, tiap tab punya login sendiri.',''),
('Login profil lain di tab','Buka satu tab dengan semua login milik profil lain, tanpa pindah jendela.',''),
('Mode tamu','Untuk teman yang pinjam sebentar. Datanya dihapus setelah selesai.',''),
('Brankas sandi','Dienkripsi dengan satu kata sandi utama. Kalau lupa, kami pun tidak bisa membukanya.',''),
('Impor sandi','Pindahkan sandi dari Chrome, Edge, Firefox, atau Bitwarden lewat berkas CSV.',''),
('Isi otomatis','Sandi terisi di situs yang cocok saat brankas terbuka.','')],
'Privasi dan pembaruan':[
('Blokir iklan dan pelacak','Memakai EasyList dan EasyPrivacy, diperbarui sendiri. Bisa dimatikan per situs.',''),
('DNS terenkripsi','Cloudflare, Google, Quad9, AdGuard, Mullvad, OpenDNS, atau alamatmu sendiri.',''),
('Tahan putar otomatis','Video dan suara menunggu sampai kamu klik.',''),
('Izin per situs','Kamera, mikrofon, lokasi, dan lainnya: tanya, izinkan, atau tolak.',''),
('Hapus data','Bersihkan semuanya, atau hanya data satu situs.',''),
('Tanpa akun','Tidak perlu daftar untuk memakai apa pun.',''),
('Pembaruan diam-diam','Versi baru dicek keutuhannya, dipasang sendiri, lalu kamu diberi tahu apa yang berubah.','')]}
n=sum(map(len,F.values()))
cat=''.join(f'<section class="grup" data-grup><h3>{g}</h3><ul>'+''.join(f'<li><b>{t}</b>{f"<kbd>{k}</kbd>" if k else ""}<p>{d}</p></li>' for t,d,k in v)+'</ul></section>' for g,v in F.items())
T=[('polos','Polos','#0a0a0a','#d8d8d3'),('laut','Laut','#2f7fb8','#1d5f8f'),('hutan','Hutan','#3f8f5b','#2f6b45'),('senja','Senja','#d2603a','#9c4526'),('anggur','Anggur','#8a5bb0','#5f3c80'),('tinta','Tinta','#3b4a63','#26334a'),('langit','Langit','#3a78d6','#2a5aa6'),('bata','Bata','#b0483a','#7f3227'),('zaitun','Zaitun','#76803a','#535b27'),('mawar','Mawar','#c93d72','#8f2850'),('madu','Madu','#c08a1e','#80601c'),('batu','Batu','#64788c','#465666')]
sw=''.join(f'<button type="button" data-tema="{k}" data-a="{a}" data-t="{t}" aria-pressed="{str(k=="senja").lower()}" style="--a:{a};--t:{t}"><i></i>{nm}</button>' for k,nm,a,t in T)
def seg(key,label,opts,sel): return f'<div class="atur"><span id="l-{key}">{label}</span><div class="seg" role="group" aria-labelledby="l-{key}">'+''.join(f'<button type="button" data-key="{key}" data-val="{v}" aria-pressed="{str(v==sel).lower()}">{t}</button>' for v,t in opts)+'</div></div>'
ctl=seg('mode','Mode',[('terang','Terang'),('gelap','Gelap')],'gelap')+seg('letak','Letak tab',[('atas','Atas'),('samping','Samping')],'atas')+seg('bentuk','Bentuk tab',[('kapsul','Menyatu'),('pil','Pil'),('garis','Garis')],'kapsul')+seg('sudut','Sudut',[('bulat','Bulat'),('sedang','Sedang'),('kotak','Kotak')],'bulat')+seg('huruf','Huruf',[('inter','Inter'),('serif','Georgia'),('mono','Mono'),('tangan','Tangan')],'inter')+seg('beranda','Beranda',[('kiri','Rata kiri'),('tengah','Di tengah')],'tengah')
page=baca('web.html')
V=dict(re.findall(r'^(\w+)=(.*)$',baca('angka.txt'),re.M))
V.update(KATALOG=cat,JUMLAH=str(n),TEMA=sw,KONTROL=ctl,JSUNDUH=baca('unduh.js'))
A=lambda k:float(V[k].replace(',','.'))
V.update(L_MIN=f"{A('P_MIN')/A('P_RAM'):.4f}")
R=D.parents[1]
V['VERSI']=re.search(r'^version = "([^"]+)"',(R/'Cargo.toml').read_text(encoding='utf8'),re.M)[1]
IK=dict(re.findall(r"(\w+): '(<[^']*)'",re.search(r'const ICONS = \{(.*?)\n\};',(R/'ui/tools.js').read_text(encoding='utf8'),re.S)[1]))
P=[('translate','Terjemahkan','Halaman berganti bahasa di tempat.'),('read','Mode baca','Iklan dan menu hilang, tinggal tulisannya.'),('shot','Tangkap layar','Tersimpan sebagai PNG.'),('split','Layar terbagi','Dua tab berdampingan.'),
('video','Unduh video','Dari YouTube, TikTok, dan situs lain.'),('pip','Video mengambang','Tonton sambil mengerjakan hal lain.'),('link','Salin tautan bersih','Tanpa penanda pelacak.'),('qr','Buat kode QR','Buka halaman ini di HP.'),
('block','Blokir situs ini','Beserta semua subdomainnya.'),('lock','Kunci situs ini','Minta kata sandi dulu.'),('focus','Mode fokus','Tahan situs pengganggu.'),('puzzle','Extension','Extension Chrome bisa dipasang.')]
V['ALAT']=''.join(f'<li><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{IK[k]}</svg></i><b>{t}</b><p>{d}</p></li>' for k,t,d in P)
NAMA=dict((k.strip("' "),v) for k,v in re.findall(r"([\w'-]+): '([^']+)'",re.search(r'const TRANSLATE_LANGUAGES = \{(.*?)\};',(R/'ui/tools.js').read_text(encoding='utf8')).group(1)))
def kamus(kode):
    teks='Selamat pagi.'
    if kode=='id': return teks
    baca_k=lambda f:dict(b.split('\t')[:2] for b in (R/'bahasa'/f).read_text(encoding='utf8').splitlines() if '\t' in b)
    en,isi=baca_k('en.tsv'),baca_k(f'{kode}.tsv')
    return isi.get(teks) or en[teks]
K={k:kamus(k) for k in NAMA}
assert len(K)==22
V.update(KAMUS=json.dumps(K,ensure_ascii=False),SAPA=K['su'],
    BAHASA=''.join(f'<button type="button" data-bahasa="{k}" lang="{k}" aria-pressed="{str(k=="su").lower()}">{v}</button>' for k,v in NAMA.items()))
for k,v in V.items(): page=page.replace('{{'+k+'}}',v)
assert '{{' not in page, re.findall(r'\{\{\w+',page)
open(L,'w',encoding='utf8',newline='\n').write(page); print(len(page),n,'fitur')
