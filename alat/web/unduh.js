    // Penghitung tanpa identitas: tiap kejadian hanya menaikkan satu angka harian. Tidak ada id, alamat IP, atau isi yang dikirim.
    // Aturannya flow_harian di firestore.rules situs Pufutara; hasilnya di /ekosistem/admin/#flow. Buka dengan ?jangan-catat supaya browser ini tidak dihitung.
    const TANYA = new URLSearchParams(location.search), UA = navigator.userAgent;
    const DI_WINDOWS = /Windows NT/.test(UA);
    const ingat = (key, value) => { try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch { /* Penyimpanan diblokir. */ } return null; };
    if (TANYA.has('jangan-catat')) ingat('flow-diam', '1');
    function catat(...names) {
        if (!/\.(web\.app|pages\.dev)$/.test(location.hostname) || ingat('flow-diam') || navigator.globalPrivacyControl) return;
        const base = 'projects/putraazzamelfathin/databases/(default)/documents';
        // Lima dokumen per hari, supaya banyak pengunjung bersamaan tidak berebut satu dokumen.
        const id = `${new Date().toLocaleDateString('sv')}-${Math.floor(Math.random() * 5)}`;
        fetch(`https://firestore.googleapis.com/v1/${base}:commit?key=AIzaSyDyk5Ig_R_B2WJHYu2yzJX2zt9ZbWixh-g`, { // kunci web Firebase memang publik
            method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ writes: [{ update: { name: `${base}/flow_harian/${id}`, fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: names.map((fieldPath) => ({ fieldPath, increment: { integerValue: '1' } })) }] })
        }).catch(() => {});
    }
    // Tautan di bio: tambahkan ?dari=ig. Aplikasi yang membuka di dalam dirinya sendiri dikenali dari UA.
    function asal() {
        let from = TANYA.get('dari') || TANYA.get('utm_source') || '';
        if (!from) { try { from = new URL(document.referrer).hostname; } catch { /* Dibuka langsung. */ } from += ` ${UA}`; }
        const found = [['d_ig', /\big\b|instagram/i], ['d_tiktok', /tiktok|musical_ly|bytedance/i], ['d_wa', /\bwa\b|whatsapp/i], ['d_yt', /\byt\b|youtu/i], ['d_github', /github/i], ['d_cari', /google\.|bing\.|duckduckgo/i]].find(([, pattern]) => pattern.test(from));
        return found ? found[0] : document.referrer || TANYA.get('dari') ? 'd_lain' : 'd_langsung';
    }
    const HARI_INI = new Date().toLocaleDateString('sv');
    if (ingat('flow-hari') !== HARI_INI) { ingat('flow-hari', HARI_INI); catat('buka', DI_WINDOWS ? 'windows' : 'lain', asal()); }

    // Cloudflare Pages membatasi 25 MB per berkas, jadi installer dipecah dan digabung lagi di sini.
    // Isi unduh/info.json dan potongannya dibuat oleh siapkan-rilis.mjs.
    const pasang = document.getElementById('pasang'), isiPasang = (name) => pasang.querySelector(`[data-p="${name}"]`);
    const putar = isiPasang('kipas');
    putar.innerHTML = LOGO_MARK;
    let downloading = false;

    async function downloadInstaller() {
        if (downloading) return;
        downloading = true;
        const say = (title, text) => { isiPasang('judul').textContent = title; isiPasang('status').textContent = text; };
        isiPasang('ulang').hidden = true;
        putar.style.setProperty('--sudut', '0deg');
        say('Flow sedang diunduh', 'Menyiapkan.');
        try {
            const load = async (path) => {
                const response = await fetch(`unduh/${path}`);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response;
            };
            const info = await (await load('info.json')).json();
            const chunks = [];
            let received = 0;
            for (const part of info.parts) {
                const reader = (await load(part)).body.getReader();
                for (let step = await reader.read(); !step.done; step = await reader.read()) {
                    chunks.push(step.value);
                    received += step.value.length;
                    putar.style.setProperty('--sudut', `${received / info.size * 720}deg`);
                    isiPasang('status').textContent = `${Math.min(99, Math.floor(received / info.size * 100))}%`;
                }
            }
            const file = new Blob(chunks, { type: 'application/octet-stream' });
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
            if ([...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('') !== info.sha256) throw new Error('Isi berkas tidak cocok');

            const link = document.createElement('a');
            link.href = URL.createObjectURL(file);
            link.download = info.name;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
            isiPasang('sidik').textContent = info.sha256;
            say('Tinggal dibuka', `${info.name} ada di folder unduhanmu. Isinya utuh, sama dengan yang kami terbitkan.`);
            catat('unduh');
        } catch {
            say('Unduhan terputus', 'Periksa koneksi, lalu coba lagi.');
            catat('gagal');
        }
        isiPasang('ulang').hidden = false;
        downloading = false;
    }

    // Latihan: jendela tiruan yang bisa diklik, dalam bahasa Windows orang yang membukanya.
    const LATIHAN = /^id/i.test(navigator.language)
        ? { judul: 'Windows melindungi PC Anda', isi: 'Microsoft Defender SmartScreen mencegah aplikasi yang tidak dikenal untuk dimulai.', info: 'Info selengkapnya', aplikasi: 'Aplikasi:', penerbit: 'Penerbit:', asing: 'Penerbit tidak diketahui', jalan: 'Tetap jalankan', jangan: 'Jangan jalankan' }
        : { judul: 'Windows protected your PC', isi: 'Microsoft Defender SmartScreen prevented an unrecognized app from starting.', info: 'More info', aplikasi: 'App:', penerbit: 'Publisher:', asing: 'Unknown publisher', jalan: 'Run anyway', jangan: "Don't run" };
    pasang.querySelectorAll('[data-l]').forEach((slot) => { slot.textContent = LATIHAN[slot.dataset.l]; });
    const latihan = isiPasang('latihan');
    const langkah = (step) => {
        latihan.dataset.langkah = step;
        isiPasang('info').hidden = step !== 1;
        isiPasang('rincian').hidden = isiPasang('jalan').hidden = step !== 2;
        isiPasang('jendela').hidden = step === 3;
        isiPasang('kata').textContent = [, `Coba klik “${LATIHAN.info}”.`, `Cocokkan namanya, lalu klik “${LATIHAN.jalan}”.`, 'Sudah, cuma itu. Flow memasang dirinya sendiri lalu terbuka.'][step];
        isiPasang('lagi').hidden = step !== 3;
    };
    isiPasang('info').addEventListener('click', () => { langkah(2); isiPasang('jalan').focus(); });
    isiPasang('jalan').addEventListener('click', () => { langkah(3); isiPasang('lagi').focus(); });
    isiPasang('lagi').addEventListener('click', () => { langkah(1); isiPasang('info').focus(); });
    isiPasang('peramban').textContent = /Edg\//.test(UA) ? 'Kalau Edge menulis “jarang diunduh”: buka titik tiga di sebelah berkasnya, lalu pilih Keep atau Simpan.' : /Firefox\//.test(UA) ? 'Kalau Firefox menahan berkasnya: klik kanan, lalu pilih izinkan unduhan.' : 'Kalau browsermu menahan berkasnya: buka daftar unduhan, lalu pilih Keep atau Simpan.';

    // Selain Windows: berkasnya tidak bisa dibuka di sini, jadi yang ditawarkan memindahkan tautannya ke laptop.
    const TAUTAN = 'https://flowbrowser.web.app/?dari=kirim';
    const downloadButtons = [...document.querySelectorAll('[data-download]')];
    if (!DI_WINDOWS) downloadButtons.forEach((button) => { button.textContent = 'Kirim ke laptop'; });
    isiPasang('windows').hidden = isiPasang('cara-windows').hidden = !DI_WINDOWS;
    isiPasang('hp').hidden = DI_WINDOWS;
    isiPasang('wa').href = `https://wa.me/?text=${encodeURIComponent(`Flow Browser, dibuka di laptop: ${TAUTAN}`)}`;
    isiPasang('wa').addEventListener('click', () => catat('kirim'));
    isiPasang('bagikan').hidden = !navigator.share;
    isiPasang('bagikan').addEventListener('click', () => navigator.share({ title: 'Flow Browser', url: TAUTAN }).then(() => catat('kirim'), () => {}));
    isiPasang('salin').addEventListener('click', async () => {
        const box = isiPasang('tautan');
        try { await navigator.clipboard.writeText(TAUTAN); } catch { box.select(); document.execCommand('copy'); }
        isiPasang('salin').textContent = 'Tersalin';
        catat('kirim');
    });
    isiPasang('tautan').value = TAUTAN;

    downloadButtons.forEach((button) => button.addEventListener('click', (event) => {
        event.preventDefault();
        langkah(1);
        if (!pasang.open) pasang.showModal();
        if (DI_WINDOWS) downloadInstaller();
        else isiPasang('judul').textContent = 'Flow dipasang di laptop';
    }));
    isiPasang('ulang').addEventListener('click', downloadInstaller);
    isiPasang('tutup').addEventListener('click', () => pasang.close());
    pasang.addEventListener('click', (event) => { if (event.target === pasang) pasang.close(); });
    document.querySelectorAll('[data-catat]').forEach((link) => link.addEventListener('click', () => catat(link.dataset.catat)));
