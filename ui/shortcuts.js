/* Flow Browser - pintasan yang bisa diubah. Tombolnya disimpan sebagai "ctrl,shift,alt:kode", dan dibaca juga oleh command_for di tab.rs. */

const comboOf = (event) => `${(event.ctrlKey || event.metaKey ? 4 : 0) + (event.shiftKey ? 2 : 0) + (event.altKey ? 1 : 0)}:${event.keyCode}`;
const KEY_NAMES = { 8: 'Backspace', 9: 'Tab', 13: 'Enter', 27: 'Esc', 32: 'Spasi', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home', 37: 'Kiri', 38: 'Atas', 39: 'Kanan', 40: 'Bawah', 45: 'Insert', 46: 'Delete', 186: ';', 187: '+', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'" };

function comboText(combo) {
    const [mods, key] = combo.split(':').map(Number);
    const name = KEY_NAMES[key] || (key >= 112 && key <= 135 ? `F${key - 111}` : key >= 96 && key <= 105 ? `Num${key - 96}` : String.fromCharCode(key));
    return [mods & 4 && 'Ctrl', mods & 2 && 'Shift', mods & 1 && 'Alt', name].filter(Boolean).join('+');
}

/** Pintasan yang berlaku untuk sebuah perintah: buatan pengguna, atau bawaannya. */
function shortcutOf(command, usual) {
    const own = App.settings?.shortcuts?.[command];
    return own === undefined ? usual : own ? comboText(own) : '';
}

/** Pintasan yang berlaku untuk perintah yang ada di COMMANDS. */
const keysOf = (command) => shortcutOf(command, COMMANDS.flatMap((group) => group.items).find((item) => item[0] === command)?.[2] || '');

function commandFromEvent(event) {
    const own = App.settings?.shortcuts || {}, combo = comboOf(event);
    const chosen = Object.keys(own).find((command) => own[command] === combo);
    if (chosen) return chosen;
    const usual = usualCommand(event);
    return usual in own ? null : usual;
}

function paintMenuShortcuts() {
    document.querySelectorAll('#toolbar-menu-panel [data-command] .menu-shortcut').forEach((label) => {
        label.dataset.usual ??= label.textContent;
        label.textContent = shortcutOf(label.closest('[data-command]').dataset.command, label.dataset.usual);
    });
}

function setShortcut(command, combo) {
    const own = { ...App.settings.shortcuts };
    if (combo === undefined) delete own[command]; else own[command] = combo;
    setSetting('shortcuts', own);
    paintMenuShortcuts();
    refreshActivePageView();
}

/** Tunggu satu kombinasi tombol. Esc membatalkan, Backspace mematikan pintasannya. */
function recordShortcut(command, label, key) {
    key.textContent = 'Tekan tombolnya';
    key.classList.add('merekam');
    const stop = () => { removeEventListener('keydown', press, true); key.removeEventListener('blur', cancel); };
    const cancel = () => { stop(); refreshActivePageView(); };
    const press = (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if ([16, 17, 18, 91, 92].includes(event.keyCode)) return;
        if (event.key === 'Escape' && !event.shiftKey) { cancel(); return; }
        if (event.key === 'Backspace' && !event.ctrlKey && !event.altKey) { stop(); setShortcut(command, ''); return; }
        const isF = event.keyCode >= 112 && event.keyCode <= 135;
        if (!isF && !event.ctrlKey && !event.altKey) { toast('Pakai Ctrl atau Alt, supaya tidak bentrok dengan mengetik.'); return; }
        // Ctrl+Alt sama dengan AltGr, yang dipakai mengetik simbol di banyak papan ketik.
        if (event.ctrlKey && event.altKey) { toast('Ctrl+Alt dipakai untuk mengetik simbol. Pilih yang lain.'); return; }
        if (event.ctrlKey && !event.shiftKey && 'CVXAZY'.includes(String.fromCharCode(event.keyCode))) { toast('Tombol itu dipakai untuk menyalin dan menempel. Pilih yang lain.'); return; }
        const used = commandFromEvent(event);
        if (used && used !== command) {
            const name = COMMANDS.flatMap((group) => group.items).find((item) => item[0] === used)?.[1];
            toast(name ? `${comboText(comboOf(event))} sudah dipakai untuk "${name}".` : `${comboText(comboOf(event))} sudah dipakai Flow.`);
            return;
        }
        stop();
        setShortcut(command, comboOf(event));
        toast(`${label}: ${comboText(comboOf(event))}`);
    };
    addEventListener('keydown', press, true);
    key.addEventListener('blur', cancel);
}

function renderShortcutsPage(body, actions) {
    const own = App.settings.shortcuts || {};
    if (Object.keys(own).length) actions.append(screenButton('Kembalikan bawaan', () => { setSetting('shortcuts', {}); paintMenuShortcuts(); refreshActivePageView(); }));
    const wrap = narrowWrap(body);
    wrap.append(Object.assign(document.createElement('p'), { className: 'page-lead', textContent: 'Klik sebuah tombol, lalu tekan kombinasi barunya. Backspace mematikannya, Esc membatalkan.' }));
    const grid = Object.assign(document.createElement('div'), { className: 'shortcut-grid' });
    COMMANDS.forEach((group) => {
        const section = document.createElement('section');
        section.append(sectionTitle(group.group));
        group.items.forEach(([command, label, usual]) => {
            const row = Object.assign(document.createElement('div'), { className: 'shortcut-row' });
            const now = shortcutOf(command, usual);
            const key = Object.assign(document.createElement('button'), { type: 'button', className: `shortcut-key${command in own ? ' ubahan' : ''}${now ? '' : ' kosong'}`, textContent: now || 'Atur' });
            key.setAttribute('aria-label', `${label}: ${now || 'belum ada pintasan'}`);
            key.addEventListener('click', () => recordShortcut(command, label, key));
            row.append(Object.assign(document.createElement('span'), { textContent: label }), key);
            section.append(row);
        });
        grid.append(section);
    });
    wrap.append(grid);
}
