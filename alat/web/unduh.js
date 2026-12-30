    // Cloudflare Pages membatasi 25 MB per berkas, jadi installer dipecah dan digabung lagi di sini.
    // Isi unduh/info.json dan potongannya dibuat oleh siapkan-unduhan.mjs.
    const downloadButtons = [...document.querySelectorAll('[data-download]')];
    const downloadLabels = downloadButtons.map((button) => button.textContent);
    const downloadStatus = document.getElementById('download-status');
    let downloading = false;

    async function downloadInstaller() {
        if (downloading) return;
        downloading = true;
        downloadStatus.textContent = 'Mengunduh installer.';
        const say = (text) => downloadButtons.forEach((button) => { button.textContent = text; });
        try {
            say('Menyiapkan');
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
                    say(`Mengunduh ${Math.min(99, Math.floor(received / info.size * 100))}%`);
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
            downloadStatus.textContent = 'Selesai. Buka berkasnya dari folder unduhan.';
        } catch (error) {
            downloadStatus.textContent = 'Unduhan gagal. Periksa koneksi, lalu coba lagi.';
        }
        downloadButtons.forEach((button, index) => { button.textContent = downloadLabels[index]; });
        downloading = false;
    }
    downloadButtons.forEach((button) => button.addEventListener('click', downloadInstaller));

