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
function agentView(number) {
    const id = agentTab(number);
    const screen = tabScreens.get(id)?.kind;
    if (screen) throw new Error(GUARD_SCREENS.includes(screen) ? 'Situs ini dikunci atau diblokir pengguna.' : 'Halaman ini gagal dimuat.');
    const { webview } = tabEntry(id);
    if (webview.page) throw new Error('Tab ini sedang menampilkan halaman Flow. Pakai flow_pergi.');
    return { id, webview };
}

async function agentLoaded(id) {
    await new Promise((done) => setTimeout(done, 400));
    for (const end = Date.now() + 20000; Date.now() < end; await new Promise((done) => setTimeout(done, 150))) {
        const entry = tabEntry(id);
        if (!entry || tabScreens.has(id) || (entry.webview.pufuState.committed && entry.element.dataset.loading !== 'true')) return;
    }
}

function agentUrl(text) {
    const url = toAddress(String(text || ''));
    if (!isHttp(url)) throw new Error('Hanya alamat http dan https.');
    return url;
}

/* Tiga fungsi ini dijalankan di halaman web, jadi tidak memakai apa pun dari berkas lain. */
function agentRead(max) {
    const list = globalThis.__flowAgen = [];
    const shown = (el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const short = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const lines = [];
    for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), textarea, select, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [contenteditable=""], [contenteditable=true]')) {
        if (list.length >= 300) break;
        if (el.disabled || !shown(el)) continue;
        const kind = el.matches('input, textarea, select, [contenteditable]') ? `isian${el.type ? ` ${el.type}` : ''}` : el.matches('a, [role=link]') ? 'tautan' : 'tombol';
        const name = short(el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.placeholder || el.innerText || el.title || el.name || el.querySelector('img')?.alt);
        const value = el.type === 'password' ? '' : el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? ' (terpilih)' : '') : el.matches('input, textarea, select') && el.value ? ` = "${short(el.value)}"` : '';
        if (!name && !kind.startsWith('isian')) continue;
        list.push(el);
        lines.push(`[${list.length}] ${kind}: ${name}${value}`);
    }
    const text = (document.body?.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    return `Judul: ${document.title}\nAlamat: ${location.href}\n\nElemen:\n${lines.join('\n') || '(tidak ada)'}\n\nTeks:\n${text.slice(0, max)}${text.length > max ? `\n(dipotong, ${text.length} huruf seluruhnya)` : ''}`;
}

function agentClick(number) {
    const el = globalThis.__flowAgen?.[number - 1];
    if (!el?.isConnected) return 'hilang';
    el.scrollIntoView({ block: 'center' });
    const box = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    el.dispatchEvent(new MouseEvent('mousedown', at));
    el.focus?.();
    el.dispatchEvent(new PointerEvent('pointerup', at));
    el.dispatchEvent(new MouseEvent('mouseup', at));
    el.click();
    return 'ok';
}

function agentType(number, text, enter) {
    const el = globalThis.__flowAgen?.[number - 1];
    if (!el?.isConnected) return 'hilang';
    if (el.type === 'password' || /^cc-|password|one-time-code/.test(el.autocomplete || '')) return 'rahasia';
    if (!el.matches('input, textarea, select, [contenteditable]')) return 'bukan';
    el.scrollIntoView({ block: 'center' });
    el.focus();
    if (el.isContentEditable) { getSelection().selectAllChildren(el); document.execCommand('insertText', false, text); }
    else if (el.matches('select')) {
        const option = [...el.options].find((item) => item.value === text || item.text.trim().toLowerCase() === text.trim().toLowerCase());
        if (!option) return 'pilihan';
        el.value = option.value;
    } else Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, text); // Lewat pengisi asli, supaya React dan kawan-kawannya melihat perubahannya.
    if (!el.isContentEditable) { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    if (enter) {
        const key = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
        const go = el.dispatchEvent(new KeyboardEvent('keydown', key));
        el.dispatchEvent(new KeyboardEvent('keyup', key));
        if (go && el.form && !el.matches('textarea')) el.form.requestSubmit();
    }
    return 'ok';
}

const AGENT_ERRORS = { hilang: 'Elemen itu tidak ada lagi. Panggil flow_baca untuk nomor yang baru.', rahasia: 'Kolom sandi, kode, dan kartu diisi sendiri oleh pengguna.', bukan: 'Elemen itu bukan kotak isian.', pilihan: 'Pilihan itu tidak ada di daftarnya.' };
const inPage = (webview, run, ...args) => webview.executeJavaScript(`(${run})(${args.map((arg) => JSON.stringify(arg)).join(',')})`);
async function agentAct(tab, run, ...args) {
    const { id, webview } = agentView(tab);
    const result = await inPage(webview, run, ...args);
    if (result !== 'ok') throw new Error(AGENT_ERRORS[result] || 'Halaman menolak perintah itu.');
    await agentLoaded(id);
    return { text: `Selesai. Sekarang di ${safeUrl(tabEntry(id)?.webview)}. Pakai flow_baca untuk melihat hasilnya.` };
}

const AGENT_TOOLS = {
    async flow_buka({ url }) {
        const id = createTab(agentUrl(url), { agent: true });
        const group = [...tabGroups.values()].find((item) => item.agent);
        if (group) joinGroup([id], group.id); else newGroup([id], 'Agen AI').agent = true;
        await agentLoaded(id);
        return { text: `Tab ${id.slice(4)} terbuka: ${safeUrl(tabEntry(id)?.webview)}` };
    },
    flow_tab: () => ({ text: agentTabs().map((id) => `${id.slice(4)}: ${tabTitle(id)} (${safeUrl($(id))})`).join('\n') || 'Agen belum membuka tab.' }),
    async flow_pergi({ url, tab }) {
        const id = agentTab(tab);
        navigateWebview($(id), agentUrl(url));
        await agentLoaded(id);
        return { text: `Sekarang di ${safeUrl($(id))}` };
    },
    flow_baca: async ({ tab }) => ({ text: await inPage(agentView(tab).webview, agentRead, AGENT_TEXT_MAX) }),
    flow_klik: ({ nomor, tab }) => agentAct(tab, agentClick, Number(nomor)),
    flow_ketik: ({ nomor, teks, enter, tab }) => agentAct(tab, agentType, Number(nomor), String(teks ?? ''), enter === true),
    flow_gulir: async ({ arah, tab }) => ({ text: await inPage(agentView(tab).webview, (side) => { scrollBy(0, innerHeight * .85 * side); return `Posisi ${Math.round(scrollY)} dari ${Math.round(document.documentElement.scrollHeight - innerHeight)}.`; }, arah === 'atas' ? -1 : 1) }),
    async flow_mundur({ tab }) {
        const { id, webview } = agentView(tab);
        if (!webview.pufuState.back) throw new Error('Tidak ada halaman sebelumnya.');
        webview.goBack();
        await agentLoaded(id);
        return { text: `Sekarang di ${safeUrl(webview)}` };
    },
    async flow_gambar({ tab }) {
        const { id, webview } = agentView(tab);
        if (App.activeId !== id) { switchTab(id); await new Promise((done) => setTimeout(done, 500)); }
        const image = await pufu.agent.snapshot(webview.id);
        if (!image) throw new Error('Gambar halaman tidak bisa diambil.');
        return { image };
    },
    flow_tutup({ tab }) { closeTab(agentTab(tab)); return { text: 'Tab ditutup.' }; }
};

async function onAgent({ id, tool, args }) {
    let answer;
    try {
        if (!App.settings) throw new Error('Flow sedang terkunci. Minta pengguna membukanya dulu.');
        if (!Object.hasOwn(AGENT_TOOLS, tool)) throw new Error(`Alat ${tool} tidak ada.`);
        answer = await AGENT_TOOLS[tool](args || {});
    } catch (error) { answer = { error: error.message }; }
    pufu.agent.reply(id, answer);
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
