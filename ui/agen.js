/* Flow Browser - perintah dari agen AI (src/agen.rs). Agen hanya memegang tab yang ia buka sendiri. */

const agentTabs = () => allTabIds().filter((id) => $(id)?.agent);
const AGENT_TEXT_MAX = 20000;

function agentTab(number) {
    const ids = agentTabs();
    const id = number === undefined || number === null ? ids.at(-1) : ids.find((item) => item === `tab-${number}`);
    if (!id) throw new Error(ids.length ? `Tab ${number} bukan milik agen. Yang ada: ${ids.map((item) => item.slice(4)).join(', ')}.` : 'Agen belum membuka tab. Pakai flow_buka.');
    return id;
}

/** Halaman yang ditahan kunci atau mode fokus tidak boleh dibaca lewat jalan lain. */
async function agentView(number) {
    const id = agentTab(number);
    const { webview } = tabEntry(id);
    if (webview.page) throw new Error('Tab ini sedang menampilkan halaman Flow. Pakai flow_pergi.');
    // Tab yang dipulihkan atau dilepas dari memori baru dimuat saat dipakai.
    if (!webview.pufuState.made) { webview.wake(); await agentLoaded(id); }
    const screen = tabScreens.get(id)?.kind;
    if (screen) throw new Error(GUARD_SCREENS.includes(screen) ? 'Situs ini dikunci atau diblokir pengguna.' : 'Halaman ini gagal dimuat. Coba flow_pergi ke alamat yang sama.');
    return { id, webview };
}

const agentPause = (ms) => new Promise((done) => setTimeout(done, ms));

/** false kalau halamannya masih memuat setelah batas waktu. */
async function agentLoaded(id) {
    await agentPause(400);
    for (const end = Date.now() + 20000; Date.now() < end; await agentPause(150)) {
        const entry = tabEntry(id);
        if (!entry || tabScreens.has(id) || (entry.webview.pufuState.committed && entry.element.dataset.loading !== 'true')) return true;
    }
    return false;
}

/** Kalimat penutup sesudah berpindah halaman. */
function agentWhere(id, done) {
    const kind = tabScreens.get(id)?.kind;
    if (kind) throw new Error(GUARD_SCREENS.includes(kind) ? 'Situs ini dikunci atau diblokir pengguna.' : `Halaman gagal dimuat: ${safeUrl($(id))}`);
    return `${safeUrl($(id))}${done ? '' : ' (belum selesai dimuat setelah 20 detik)'}`;
}

function agentUrl(text) {
    const url = toAddress(String(text || ''));
    if (!isHttp(url)) throw new Error('Hanya alamat http dan https.');
    return url;
}

/* Fungsi agentKit sampai agentType dijalankan di halaman web, jadi tidak memakai apa pun dari berkas lain. */

/** Dipasang sekali per halaman. Nomor menempel ke elemennya dan tidak dipakai ulang, juga setelah pindah halaman (`first`). */
function agentKit(first) {
    if (globalThis.__flowAgen) return;
    const numbers = new WeakMap(), elements = new Map();
    const short = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const kit = globalThis.__flowAgen = {
        next: first, isi: 0, gaya: 0,
        shown: (el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden'; },
        field: (el) => el.matches('input, textarea, select, [contenteditable=""], [contenteditable=true]'),
        name: (el) => short(el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.placeholder || el.innerText || el.title || el.name || el.querySelector('img')?.alt || el.querySelector('svg title')?.textContent),
        number(el) {
            if (!numbers.has(el)) { numbers.set(el, kit.next); elements.set(kit.next++, new WeakRef(el)); }
            return numbers.get(el);
        },
        get: (number) => { const el = elements.get(number)?.deref(); return el?.isConnected ? el : null; },
        line(el) {
            const kind = kit.field(el) ? `isian${el.type ? ` ${el.type}` : ''}` : el.matches('a, [role=link]') ? 'tautan' : 'tombol';
            const value = el.type === 'password' ? '' : el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? ' (terpilih)' : '') : el.matches('input, textarea, select') && el.value ? ` = "${short(el.value)}"` : '';
            return `[${kit.number(el)}] ${kind}: ${kit.name(el) || '(tanpa nama)'}${value}`;
        },
        list: (root) => [...root.querySelectorAll('a[href], button, input:not([type=hidden]), textarea, select, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=checkbox], [contenteditable=""], [contenteditable=true]')]
            .filter((el) => !el.disabled && kit.shown(el) && (kit.name(el) || kit.field(el) || !el.matches('a, [role=link]'))),
        /** Elemen menurut nomor atau nama. Mengembalikan kalimat kesalahan kalau tidak tepat satu. */
        find({ nomor, nama }, fields) {
            if (!nama) return kit.get(nomor) || 'Elemen itu tidak ada lagi. Panggil flow_baca untuk nomor yang baru.';
            const word = nama.trim().toLowerCase();
            const all = kit.list(document).filter((el) => !fields || kit.field(el));
            const same = all.filter((el) => kit.name(el).toLowerCase() === word);
            const found = same.length ? same : all.filter((el) => kit.name(el).toLowerCase().includes(word));
            if (found.length === 1) return found[0];
            return found.length ? `Ada ${found.length} elemen bernama "${nama}". Pakai nomornya:\n${found.slice(0, 10).map(kit.line).join('\n')}` : `Tidak ada elemen bernama "${nama}".`;
        },
        watch() {
            if (kit.watcher) return;
            kit.watcher = new MutationObserver((list) => list.forEach((item) => { kit[item.type === 'attributes' ? 'gaya' : 'isi']++; }));
            kit.watcher.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
        }
    };
}

function agentRead(max, cari, bagian) {
    const kit = globalThis.__flowAgen;
    const dialog = [...document.querySelectorAll('[role=dialog], [aria-modal=true], dialog[open]')].filter(kit.shown).at(-1);
    const root = (bagian === 'utama' && (dialog || document.querySelector('main, [role=main], article'))) || document.body;
    if (!root) return { error: `Halaman masih kosong (${document.readyState}). Pakai flow_tunggu.` };
    const word = cari.trim().toLowerCase();
    let lines = kit.list(root).map(kit.line), text = root.innerText.replace(/\n{3,}/g, '\n\n').trim();
    if (word) {
        lines = lines.filter((line) => line.toLowerCase().includes(word));
        const rows = text.split('\n').filter((row) => row.trim());
        const keep = new Set(rows.flatMap((row, at) => (row.toLowerCase().includes(word) ? [at - 2, at - 1, at, at + 1, at + 2] : [])));
        text = rows.map((row, at) => (keep.has(at) ? row : keep.has(at - 1) ? '…' : null)).filter((row) => row !== null).join('\n');
        if (!lines.length && !text) return { error: `"${cari}" tidak ada di halaman ini: ${document.title} (${location.href}).` };
    }
    if (!lines.length && !text) return { error: `Halaman ini tidak berisi teks (${document.readyState}): ${location.href}. Pakai flow_tunggu, atau flow_gambar untuk melihatnya.` };
    const parts = [`Judul: ${document.title}\nAlamat: ${location.href}${document.readyState === 'complete' ? '' : '\n(masih dimuat)'}`];
    if (bagian !== 'teks') parts.push(`Elemen:\n${lines.slice(0, 300).join('\n') || '(tidak ada)'}${lines.length > 300 ? `\n(${lines.length - 300} lagi tidak ditampilkan, pakai cari)` : ''}`);
    if (bagian !== 'elemen') parts.push(`Teks:\n${text.slice(0, max)}${text.length > max ? `\n(dipotong, ${text.length} huruf seluruhnya)` : ''}`);
    return parts.join('\n\n');
}

function agentHas(text) {
    const kit = globalThis.__flowAgen, word = text.trim().toLowerCase();
    return Boolean(document.body?.innerText.toLowerCase().includes(word) || kit.list(document).some((el) => kit.name(el).toLowerCase().includes(word)));
}

/** Titik yang akan diklik. `hit` false kalau titik itu tertutup elemen lain. */
function agentAim(target) {
    const kit = globalThis.__flowAgen;
    let el, x, y;
    if (target.lebar) {
        x = target.x / target.lebar * innerWidth; y = target.y / target.lebar * innerWidth;
        el = document.elementFromPoint(x, y);
        if (!el) return { error: 'Titik itu di luar halaman.' };
    } else {
        el = kit.find(target);
        if (typeof el === 'string') return { error: el };
        if (el.matches('select')) return { error: 'Daftar pilihan diisi dengan flow_ketik, teksnya nama pilihan.' };
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const box = el.getBoundingClientRect();
        x = box.x + box.width / 2; y = box.y + box.height / 2;
    }
    const top = document.elementFromPoint(x, y);
    kit.watch();
    const moving = kit.isi > 0;
    kit.isi = kit.gaya = 0;
    return { nomor: kit.number(el), x, y, moving, hit: Boolean(top && (el.contains(top) || top.contains(el) || el.getRootNode().host === top)), line: kit.line(el) };
}

function agentPress(number) {
    const el = globalThis.__flowAgen.get(number);
    if (!el) return false;
    const box = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    el.dispatchEvent(new MouseEvent('mousedown', at));
    el.focus?.();
    el.dispatchEvent(new PointerEvent('pointerup', at));
    el.dispatchEvent(new MouseEvent('mouseup', at));
    el.click();
    return true;
}

function agentType(target, text, enter) {
    const kit = globalThis.__flowAgen;
    const el = kit.find(target, true);
    if (typeof el === 'string') return { error: el };
    if (el.type === 'password' || /^cc-|password|one-time-code/.test(el.autocomplete || '')) return { error: 'Kolom sandi, kode, dan kartu diisi sendiri oleh pengguna.' };
    if (!kit.field(el)) return { error: 'Elemen itu bukan kotak isian.' };
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.focus();
    if (el.isContentEditable) { getSelection().selectAllChildren(el); document.execCommand('insertText', false, text); }
    else if (el.matches('select')) {
        const option = [...el.options].find((item) => item.value === text || item.text.trim().toLowerCase() === text.trim().toLowerCase());
        if (!option) return { error: `Pilihan itu tidak ada di daftarnya. Yang ada: ${[...el.options].slice(0, 40).map((item) => item.text.trim()).join(', ')}` };
        el.value = option.value;
    } else Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, text); // Lewat pengisi asli, supaya React dan kawan-kawannya melihat perubahannya.
    if (!el.isContentEditable) { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    const now = String(el.isContentEditable ? el.innerText : el.matches('select') ? el.selectedOptions[0]?.text : el.value).trim();
    if (enter) {
        const key = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
        const go = el.dispatchEvent(new KeyboardEvent('keydown', key));
        el.dispatchEvent(new KeyboardEvent('keyup', key));
        if (go && el.form && !el.matches('textarea')) el.form.requestSubmit();
    }
    return { nomor: kit.number(el), now: now.slice(0, 200), empty: Boolean(text.trim() && !now) };
}

/** Gulir kotak yang memuat elemennya. Tanpa elemen: halamannya, atau kotak gulir terbesar kalau halamannya diam. */
function agentScroll(target, side) {
    const kit = globalThis.__flowAgen, page = document.scrollingElement || document.documentElement;
    const scrolls = (el) => el.scrollHeight > el.clientHeight + 4 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY) && kit.shown(el);
    let box = page;
    if (target) {
        const el = kit.find(target);
        if (typeof el === 'string') return { error: el };
        for (box = el; box && box !== page && !scrolls(box);) box = box.parentElement;
        box ||= page;
    } else if (page.scrollHeight <= innerHeight + 4) {
        const area = (el) => el.clientWidth * el.clientHeight;
        box = [...document.querySelectorAll('*')].filter(scrolls).sort((a, b) => area(b) - area(a))[0] || page;
    }
    const before = box.scrollTop, view = box === page ? innerHeight : box.clientHeight;
    box.scrollBy({ top: view * .85 * side, behavior: 'instant' });
    const end = Math.max(0, Math.round(box.scrollHeight - view));
    return `${box === page ? 'Halaman' : 'Kotak'} di posisi ${Math.round(box.scrollTop)} dari ${end}.${Math.abs(box.scrollTop - before) < 1 ? ` Tidak bergerak, sudah di ujung ${side > 0 ? 'bawah' : 'atas'}.` : ''}`;
}

/** Jalankan fungsi di halaman. Halaman yang macet atau kosong menjadi pesan yang jelas, bukan jawaban kosong. */
async function inPage(webview, run, ...args) {
    const code = `(${agentKit})(${webview.agentNext || 1}); ({ value: (${run})(${args.map((arg) => JSON.stringify(arg)).join(',')}), next: __flowAgen.next })`;
    const answer = await Promise.race([webview.executeJavaScript(code).catch(() => null), agentPause(8000).then(() => 'macet')]);
    if (answer === 'macet') throw new Error('Halaman tidak menjawab dalam 8 detik: macet, atau sedang menampilkan kotak dialog. Coba lagi, muat ulang dengan flow_pergi, atau flow_tutup.');
    if (!answer) throw new Error('Halaman tidak bisa dibaca: sedang berganti atau baru saja mogok. Pakai flow_tunggu, atau muat ulang dengan flow_pergi.');
    webview.agentNext = answer.next;
    if (answer.value?.error) throw new Error(answer.value.error);
    return answer.value;
}

function agentTarget({ nomor, nama }) {
    if (nama) return { nama: String(nama) };
    if (nomor === undefined || nomor === null) throw new Error('Sebutkan nomor atau nama elemennya.');
    return { nomor: Number(nomor) };
}

/** Yang berubah sesudah klik atau Enter. Tidak pernah bilang berhasil kalau tidak ada yang bergerak. */
async function agentChange(id, before, tabs, moving) {
    const done = await agentLoaded(id);
    const extra = agentTabs().filter((item) => !tabs.includes(item));
    const opened = extra.length ? ` Tab baru terbuka: ${extra.map((item) => item.slice(4)).join(', ')}.` : '';
    if (!tabEntry(id)) return `Tab itu menutup dirinya.${opened}`;
    const { webview } = tabEntry(id);
    if (safeUrl(webview) !== before) return `Sekarang di ${agentWhere(id, done)}.${opened}`;
    let seen;
    for (const end = Date.now() + 1500; ; await agentPause(150)) {
        seen = await inPage(webview, () => ({ fresh: !__flowAgen.watcher, isi: __flowAgen.isi, gaya: __flowAgen.gaya })).catch((error) => ({ trouble: error.message }));
        if (seen.fresh || seen.isi || Date.now() > end) break;
    }
    if (seen.trouble) return `Belum tentu berhasil. ${seen.trouble}${opened}`;
    if (seen.fresh) return `Halaman dimuat ulang.${opened}`;
    if (seen.isi && moving) return `Isi halaman berubah, tetapi halaman ini memang bergerak sendiri. Pastikan dengan flow_baca.${opened}`;
    if (seen.isi) return `Isi halaman berubah.${opened}`;
    if (opened) return opened.trim();
    const again = tabShown(id) ? '' : ' Tab ini tidak sedang tampil. Panggil flow_gambar untuk menampilkannya, lalu klik lagi.';
    return (seen.gaya ? 'Hanya tampilannya yang berubah, isinya tidak. Mungkin belum bereaksi; pastikan dengan flow_baca.' : 'TIDAK ada yang berubah di halaman. Tombolnya mungkin tidak bereaksi.') + again;
}

const AGENT_TOOLS = {
    async flow_buka({ url }) {
        const id = createTab(agentUrl(url), { agent: true });
        const group = [...tabGroups.values()].find((item) => item.agent);
        if (group) joinGroup([id], group.id); else newGroup([id], 'Agen AI').agent = true;
        const done = await agentLoaded(id);
        return { text: `Tab ${id.slice(4)} terbuka: ${agentWhere(id, done)}` };
    },
    flow_tab: () => ({ text: agentTabs().map((id) => `${id.slice(4)}: ${tabTitle(id)} (${safeUrl($(id))})`).join('\n') || 'Agen belum membuka tab.' }),
    async flow_pergi({ url, tab }) {
        const id = agentTab(tab);
        navigateWebview($(id), agentUrl(url));
        return { text: `Sekarang di ${agentWhere(id, await agentLoaded(id))}` };
    },
    flow_baca: async ({ tab, cari, bagian }) => ({ text: await inPage((await agentView(tab)).webview, agentRead, AGENT_TEXT_MAX, String(cari ?? ''), String(bagian ?? '')) }),
    async flow_tunggu({ teks, hilang, detik, tab }) {
        if (!String(teks ?? '').trim()) throw new Error('Sebutkan teks yang ditunggu.');
        const { webview } = await agentView(tab);
        const limit = Math.min(30, Math.max(1, Number(detik) || 10)), start = Date.now();
        let trouble;
        do {
            // Halaman yang sedang berganti belum bisa ditanya; coba lagi sampai waktunya habis.
            const found = await inPage(webview, agentHas, String(teks)).catch((error) => { trouble = error; return null; });
            if (found !== null) trouble = null;
            if (found === !hilang) return { text: `"${teks}" sudah ${hilang ? 'hilang' : 'ada'} setelah ${((Date.now() - start) / 1000).toFixed(1)} detik.` };
            await agentPause(250);
        } while (Date.now() - start < limit * 1000);
        throw trouble || new Error(`"${teks}" ${hilang ? 'masih ada' : 'belum muncul'} setelah ${limit} detik di ${safeUrl(webview)}.`);
    },
    async flow_klik({ nomor, nama, x, y, tab }) {
        const { id, webview } = await agentView(tab);
        const point = x !== undefined && x !== null && y !== undefined && y !== null;
        if (point && !webview.agentImage) throw new Error('Ambil flow_gambar dulu: x dan y dihitung dari gambar itu.');
        const target = point ? { x: Number(x), y: Number(y), lebar: webview.agentImage } : agentTarget({ nomor, nama });
        // Dua kali: yang pertama menggulir dan mulai mengamati, jadi halaman yang bergerak sendiri ketahuan.
        const first = await inPage(webview, agentAim, target);
        await agentPause(250);
        const spot = await inPage(webview, agentAim, point ? target : { nomor: first.nomor });
        const [before, tabs] = [safeUrl(webview), agentTabs()];
        // Klik sungguhan lewat mesin: banyak tombol mengabaikan klik buatan skrip. Tab yang tidak tampil tidak menerimanya.
        if (spot.hit && tabShown(id)) await Promise.race([pufu.agent.mouse(webview.id, spot.x, spot.y), agentPause(3000)]);
        else await inPage(webview, agentPress, spot.nomor);
        return { text: `Diklik: ${spot.line}\n${await agentChange(id, before, tabs, spot.moving)}` };
    },
    async flow_ketik({ nomor, nama, teks, enter, tab }) {
        const { id, webview } = await agentView(tab);
        const [before, tabs] = [safeUrl(webview), agentTabs()];
        if (enter) await inPage(webview, () => { __flowAgen.watch(); __flowAgen.isi = __flowAgen.gaya = 0; });
        const typed = await inPage(webview, agentType, agentTarget({ nomor, nama }), String(teks ?? ''), enter === true);
        if (typed.empty) throw new Error('Kotaknya tetap kosong: halaman menolak tulisannya.');
        return { text: `Isi [${typed.nomor}] sekarang: "${typed.now}".${enter ? ` ${await agentChange(id, before, tabs, false)}` : ''}` };
    },
    async flow_gulir({ arah, nomor, nama, tab }) {
        const target = nama || (nomor !== undefined && nomor !== null) ? agentTarget({ nomor, nama }) : null;
        return { text: await inPage((await agentView(tab)).webview, agentScroll, target, arah === 'atas' ? -1 : 1) };
    },
    async flow_mundur({ tab }) {
        const { id, webview } = await agentView(tab);
        if (!webview.pufuState.back) throw new Error('Tidak ada halaman sebelumnya.');
        webview.goBack();
        return { text: `Sekarang di ${agentWhere(id, await agentLoaded(id))}` };
    },
    async flow_gambar({ tab }) {
        const { id, webview } = await agentView(tab);
        if (App.activeId !== id) { switchTab(id); await agentPause(500); }
        const data = await Promise.race([pufu.agent.snapshot(webview.id), agentPause(10000)]);
        if (!data) throw new Error('Gambar halaman tidak bisa diambil: halamannya macet, atau jendela Flow diminimalkan.');
        // Aplikasi AI mengecilkan gambar besar, dan titik yang ia sebut jadi meleset. Kecilkan di sini, lalu ingat lebarnya.
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]));
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(1280, image.width);
        canvas.height = Math.round(image.height * canvas.width / image.width);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        webview.agentImage = canvas.width;
        return { image: canvas.toDataURL('image/jpeg', .7).split(',')[1] };
    },
    flow_tutup({ tab, semua }) {
        const ids = semua === true ? agentTabs() : [agentTab(tab)];
        ids.forEach((id) => closeTab(id));
        return { text: `${ids.length} tab ditutup.` };
    },
    async flow_langkah({ langkah, tab }) {
        if (!Array.isArray(langkah) || !langkah.length) throw new Error('Isi langkah dengan daftar, misalnya [{"alat":"flow_buka","url":"…"},{"alat":"flow_baca"}].');
        const start = Date.now(), lines = [];
        for (const [at, step] of langkah.entries()) {
            const tool = String(step?.alat ?? '');
            try {
                if (['flow_langkah', 'flow_gambar', 'flow_profil'].includes(tool)) throw new Error(`${tool} dipanggil sendiri, di luar flow_langkah.`);
                if (Date.now() - start > 45000) throw new Error('Waktunya habis. Lanjutkan dengan panggilan baru.');
                lines.push(`${at + 1}. ${tool}: ${(await runAgentTool(tool, { tab, ...step })).text}`);
                if (tool === 'flow_buka') tab = undefined; // Langkah berikutnya memakai tab yang baru.
            } catch (error) { throw new Error([...lines, `${at + 1}. ${tool} GAGAL: ${error.message}`, `Berhenti di langkah ${at + 1} dari ${langkah.length}.`].join('\n')); }
        }
        return { text: lines.join('\n') };
    }
};

async function runAgentTool(tool, args) {
    if (!App.settings) throw new Error('Flow sedang terkunci. Minta pengguna membukanya dulu.');
    if (!Object.hasOwn(AGENT_TOOLS, tool)) throw new Error(`Alat ${tool} tidak ada.`);
    return AGENT_TOOLS[tool](args || {});
}

async function onAgent({ id, tool, args }) {
    pufu.agent.reply(id, await runAgentTool(tool, args).catch((error) => ({ error: error.message })));
}
document.addEventListener('DOMContentLoaded', () => pufu.on.agent(onAgent));

function copyAgentCommand() {
    pufu.page.copyText(`claude mcp add flow --scope user -- "${pufu.config.exe}" --mcp`);
    toast('Perintah disalin. Tempel di terminal.');
}

/** Baris di Pengaturan, Agen AI. */
function agentRows() {
    const copy = (text, message) => () => { pufu.page.copyText(text); toast(message); };
    return {
        '': [settingRow.toggle('agentAccess', 'Izinkan agen AI', 'Claude, Cursor, dan aplikasi AI lain di komputer ini bisa membuka dan memakai situs lewat Flow, termasuk situs tempat kamu sudah masuk.')],
        'Sambungkan': [
            glyphRow('chat', makeSettingsRow('Claude Code', 'Salin, lalu jalankan sekali di terminal.', settingButton('Salin perintah', copyAgentCommand))),
            glyphRow('buttons', makeSettingsRow('Claude Desktop, Cursor, dan lainnya', 'Tempel ke berkas pengaturan MCP aplikasinya.', settingButton('Salin setelan', copy(JSON.stringify({ mcpServers: { flow: { command: pufu.config.exe, args: ['--mcp'] } } }, null, 2), 'Setelan MCP disalin.'))))],
        'Batasnya': [
            glyphRow('tabs', makeSettingsRow('Tab sendiri', 'Agen hanya melihat tab di grup "Agen AI" yang ia buka. Tab lain milikmu tidak terlihat.', document.createElement('span'))),
            glyphRow('lock', makeSettingsRow('Sandi dan kartu', 'Kolom sandi dan kartu tidak bisa diisi agen. Situs yang kamu kunci atau blokir tetap tertutup.', document.createElement('span'))),
            glyphRow('shield', makeSettingsRow('Tetap awasi', 'Situs bisa menyelipkan perintah palsu untuk agen. Matikan kalau sedang tidak dipakai.', document.createElement('span')))]
    };
}
