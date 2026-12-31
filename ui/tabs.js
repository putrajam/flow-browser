/* Flow Browser - mengurus banyak tab: urutan, grup, daftar tab, dan menutup sekaligus */

const GROUP_COLORS = ['#737373', '#b5503f', '#b0741c', '#477f55', '#2f7f85', '#4a6fb5', '#7d59a8', '#b3547c'];
const tabGroups = new Map(); // id -> { id, name, color, folded }

const isPinned = (tab) => tab.classList.contains('pinned');
const tabTitle = (id) => tabElement(id).querySelector('span').textContent;
/** Tab yang tampil di deretan: yang ada di grup terlipat dilewati. */
const visibleTabIds = () => allTabIds().filter((id) => !tabElement(id).classList.contains('folded'));

/** Rapikan urutan: sematan di depan, anggota grup berdampingan setelah kepala grupnya. Dipanggil tiap kali susunannya berubah. */
function arrangeTabs() {
    const box = $('tabs-container');
    joinPair();
    const tabs = [...box.querySelectorAll('.tab')];
    const order = tabs.filter(isPinned);
    order.forEach((tab) => { delete tab.dataset.group; });
    const members = new Map();
    tabs.filter((tab) => !isPinned(tab)).forEach((tab) => {
        const group = tabGroups.get(tab.dataset.group);
        if (!group) { delete tab.dataset.group; order.push(tab); return; }
        if (!members.has(group.id)) { members.set(group.id, []); order.push(group); }
        members.get(group.id).push(tab);
    });
    [...tabGroups.keys()].filter((id) => !members.has(id)).forEach((id) => tabGroups.delete(id));
    const wanted = order.flatMap((item) => (item instanceof Element ? [item] : [groupHead(item, members.get(item.id).length), ...members.get(item.id)]));
    [...box.children].filter((item) => !wanted.includes(item)).forEach((item) => item.remove());
    wanted.forEach((item, index) => { if (box.children[index] !== item) box.insertBefore(item, box.children[index] || null); });
    tabs.forEach((tab) => {
        const group = tabGroups.get(tab.dataset.group);
        tab.classList.toggle('folded', Boolean(group?.folded) && tab.dataset.tabId !== App.activeId);
        if (group) tab.style.setProperty('--group', GROUP_COLORS[group.color]);
    });
    $('tab-list-btn').querySelector('b').textContent = tabs.length;
    paintPair();
    paintLogins();
}

function groupHead(group, count) {
    let head = $(`grup-${group.id}`);
    if (!head) {
        head = Object.assign(document.createElement('button'), { type: 'button', id: `grup-${group.id}`, className: 'tab-group' });
        head.dataset.group = group.id;
        head.addEventListener('click', () => foldGroup(group.id));
        head.addEventListener('contextmenu', (event) => { event.preventDefault(); editGroup(group.id); });
    }
    head.style.setProperty('--group', GROUP_COLORS[group.color]);
    head.textContent = [group.name, group.folded || !group.name ? count : ''].filter(Boolean).join(' ');
    head.title = `${group.name || 'Grup'}: ${count} tab. Klik untuk ${group.folded ? 'membuka' : 'melipat'}, klik kanan untuk mengubah.`;
    head.setAttribute('aria-expanded', String(!group.folded));
    return head;
}

function foldGroup(id) {
    const group = tabGroups.get(id);
    group.folded = !group.folded;
    // Tab yang sedang dibuka ikut terlipat, jadi pindah ke tab terdekat di luar grup kalau ada.
    if (group.folded && tabElement(App.activeId)?.dataset.group === id) {
        const outside = visibleTabIds().find((other) => tabElement(other).dataset.group !== id);
        if (outside) switchTab(outside);
    }
    arrangeTabs();
    scheduleSessionSave();
}

function newGroup(ids, name = '') {
    const used = [...tabGroups.values()].map((group) => group.color);
    const color = Math.max(0, GROUP_COLORS.findIndex((_, index) => index && !used.includes(index)));
    const group = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, color, folded: false };
    tabGroups.set(group.id, group);
    joinGroup(ids, group.id);
    return group;
}

/** Tanpa `groupId`, tabnya keluar dari grup. */
function joinGroup(ids, groupId) {
    ids.map(tabElement).forEach((tab) => {
        tab.classList.remove('pinned');
        if (groupId) tab.dataset.group = groupId;
        else delete tab.dataset.group;
    });
    arrangeTabs();
    scheduleSessionSave();
}

function editGroup(id) {
    const group = tabGroups.get(id);
    const ids = () => allTabIds().filter((tab) => tabElement(tab).dataset.group === id);
    const changed = () => { arrangeTabs(); scheduleSessionSave(); };
    const name = Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', value: group.name, placeholder: 'Nama grup', maxLength: 30, spellcheck: false });
    name.setAttribute('aria-label', 'Nama grup');
    name.addEventListener('input', () => { group.name = name.value.trim(); changed(); });
    name.addEventListener('keydown', (event) => { if (event.key === 'Enter') closeExtensionPanels(); });
    const colors = document.createElement('div');
    colors.className = 'group-colors';
    colors.append(...GROUP_COLORS.map((color, index) => {
        const button = Object.assign(document.createElement('button'), { type: 'button' });
        button.style.background = color;
        button.setAttribute('aria-label', `Warna ${index + 1}`);
        button.setAttribute('aria-pressed', String(index === group.color));
        button.addEventListener('click', () => {
            group.color = index;
            [...colors.children].forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
            changed();
        });
        return button;
    }));
    const action = (label, run) => Object.assign(settingButton(label, () => { closeExtensionPanels(); run(); }), { className: 'menu-item' });
    openPanel('tabs-panel', panelHead('Grup tab'), name, colors,
        action('Tab baru di grup ini', () => { const tab = createTab(); joinGroup([tab], id); }),
        action('Bubarkan grup', () => joinGroup(ids(), '')),
        action('Tutup grup', () => closeTabs(ids())));
    name.focus();
}

/** Setelah tab ditarik: masuk ke grup kalau dilepas di antara anggotanya, keluar kalau dilepas di luarnya. */
function settleTab(tab) {
    const before = tab.previousElementSibling?.dataset.group;
    const after = tab.nextElementSibling?.matches('.tab') ? tab.nextElementSibling.dataset.group : '';
    if (before && before === after) tab.dataset.group = before;
    else if (tab.dataset.group && tab.dataset.group !== before && tab.dataset.group !== after) delete tab.dataset.group;
    arrangeTabs();
}

/** Tab dari tautan ditaruh di sebelah halaman asalnya, sesudah saudara-saudaranya, dan ikut grupnya. */
function placeBeside(element, openerId) {
    let last = tabElement(openerId);
    while (last.nextElementSibling?.dataset.opener === openerId) last = last.nextElementSibling;
    last.after(element);
    element.dataset.opener = openerId;
    if (tabElement(openerId).dataset.group) element.dataset.group = tabElement(openerId).dataset.group;
}

/** Tutup banyak tab tanpa sempat memuat tab tidur yang juga akan ditutup. */
function closeTabs(ids, stay) {
    const rest = visibleTabIds().filter((id) => !ids.includes(id));
    if (ids.includes(App.activeId) && (stay || rest.length)) switchTab(stay || rest[0]);
    ids.forEach((id) => closeTab(id));
}

function closeTwins() {
    const seen = new Set();
    // Tab aktif dan sematan didahulukan supaya kembarannya yang ditutup.
    const first = (id) => (id === App.activeId ? 0 : isPinned(tabElement(id)) ? 1 : 2);
    const twins = allTabIds().sort((a, b) => first(a) - first(b)).filter((id) => {
        const url = safeUrl($(id)), key = `${$(id).login} ${url}`;
        if (!isHttp(url) || !seen.has(key)) { seen.add(key); return false; }
        return !isPinned(tabElement(id));
    });
    closeTabs(twins);
    toast(twins.length ? `${twins.length} tab kembar ditutup. Ctrl+Shift+T untuk membukanya lagi.` : 'Tidak ada tab kembar.');
}

function groupBySite() {
    const sites = new Map();
    allTabIds().filter((id) => !isPinned(tabElement(id)) && !tabElement(id).dataset.group && isHttp(safeUrl($(id)))).forEach((id) => {
        const site = siteName(safeUrl($(id)));
        sites.set(site, [...(sites.get(site) || []), id]);
    });
    const many = [...sites].filter(([, ids]) => ids.length > 1);
    many.forEach(([site, ids]) => newGroup(ids, site));
    toast(many.length ? `${many.length} grup dibuat.` : 'Belum ada dua tab dari situs yang sama di luar grup.');
}

/** Kembalikan tab sesi lalu tanpa memuatnya. Mengembalikan id tab yang terakhir dibuka. */
function restoreTabs(tabs) {
    const ids = tabs.map((tab) => {
        const { id, name, color, folded } = tab.group || {};
        if (id && !tabGroups.has(id)) tabGroups.set(id, { id, name: String(name || ''), color: Number(color) % GROUP_COLORS.length || 0, folded: Boolean(folded) });
        if (tab.agent === true && tabGroups.has(id)) tabGroups.get(id).agent = true;
        return createTab(tab.url, { background: true, pinned: tab.pinned, lazy: true, title: tab.title, group: id, slot: LOGINS.includes(tab.slot) || isAccount(tab.slot) ? tab.slot : 0, agent: tab.agent === true });
    });
    arrangeTabs();
    return ids[Math.max(0, tabs.findIndex((tab) => tab.active))];
}

/* ---------------- Daftar tab ---------------- */

function openTabList() {
    const find = Object.assign(document.createElement('input'), { type: 'search', className: 'text-input', placeholder: 'Cari tab', spellcheck: false });
    find.setAttribute('aria-label', 'Cari tab');
    const list = Object.assign(document.createElement('div'), { className: 'tab-list' });
    const paint = () => {
        const words = find.value.trim().toLowerCase().split(/\s+/);
        const fits = (...texts) => words.every((word) => texts.join(' ').toLowerCase().includes(word));
        const open = allTabIds().map((id) => ({ id, title: tabTitle(id), url: safeUrl($(id)) }))
            .filter(({ id, title, url }) => fits(title, url, tabGroups.get(tabElement(id).dataset.group)?.name));
        const closed = App.closedTabs.map((tab, index) => ({ ...tab, index })).reverse().filter((tab) => fits(tab.title, tab.url)).slice(0, 10);
        list.replaceChildren(
            ...open.map((tab) => tabRow(tab, () => switchTab(tab.id), paint)),
            ...(open.length ? [] : [panelText('Tidak ada tab yang cocok.')]),
            ...(closed.length ? [sectionTitle('Baru ditutup')] : []),
            ...closed.map((tab) => tabRow(tab, () => reopenClosedTab(tab.index))));
        const title = $('tabs-panel').querySelector('h2');
        if (title) title.textContent = `${allTabIds().length} tab terbuka`;
    };
    find.addEventListener('input', paint);
    const action = (label, run) => settingButton(label, () => { closeExtensionPanels(); run(); });
    const tools = Object.assign(document.createElement('div'), { className: 'tab-tools' });
    tools.append(action('Grupkan per situs', groupBySite), action('Tutup yang kembar', closeTwins), action('Lepas dari memori', freeMemory));
    openPanel('tabs-panel', panelHead(''), find, list, tools);
    paint();
    find.focus();
}

function tabRow({ id, title, url }, open, repaint) {
    const row = Object.assign(document.createElement('div'), { className: 'ext-row' });
    const main = Object.assign(document.createElement('button'), { type: 'button', title: url });
    const image = Object.assign(new Image(), { src: id ? tabElement(id).querySelector('.favicon').src : faviconUrlFor(url), alt: '' });
    image.addEventListener('error', () => { image.src = 'assets/logo.svg'; }, { once: true });
    main.append(image, Object.assign(document.createElement('span'), { textContent: title || url }), Object.assign(document.createElement('small'), { textContent: isHttp(url) ? siteName(url) : '' }));
    main.addEventListener('click', () => { closeExtensionPanels(); open(); });
    row.append(main);
    if (!id) return row;
    const mark = tabElement(id).querySelector('.login-ke');
    if (mark) main.append(mark.cloneNode(true));
    const tab = tabElement(id);
    if (id === App.activeId) main.setAttribute('aria-current', 'true');
    if (tab.dataset.group) { row.style.setProperty('--group', GROUP_COLORS[tabGroups.get(tab.dataset.group).color]); row.classList.add('grouped'); }
    if (!tab.querySelector('.tab-audio').classList.contains('hidden')) row.append(Object.assign(toolButton('Bisukan atau bunyikan', () => toggleMuteTab(id)), { innerHTML: tab.querySelector('.tab-audio').innerHTML }));
    row.append(Object.assign(toolButton('Tutup tab', () => { closeTab(id); repaint(); }), { innerHTML: icon(ICONS.close, 14) }));
    return row;
}

document.addEventListener('DOMContentLoaded', () => {
    $('tab-list-btn').addEventListener('click', () => { if ($('tabs-panel').classList.contains('hidden')) openTabList(); else closeExtensionPanels(); });
    // Panah atas dan bawah berpindah antar baris, Enter di kotak cari membuka yang teratas.
    $('tabs-panel').addEventListener('keydown', (event) => {
        const rows = [...$('tabs-panel').querySelectorAll('.tab-list .ext-row > button:first-child')];
        if (event.key === 'Enter' && event.target.type === 'search') rows[0]?.click();
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (!step || !rows.length) return;
        event.preventDefault();
        const next = rows.indexOf(document.activeElement) + step;
        (rows[next] || (next < 0 ? $('tabs-panel').querySelector('input') : rows[0])).focus();
    });
    $('tabs-container').addEventListener('wheel', (event) => {
        if (!document.body.classList.contains('side-tabs')) $('tabs-container').scrollLeft += event.deltaY ? event.deltaY * (RTL ? -1 : 1) : event.deltaX;
    }, { passive: true });
});

/* ---------------- Tab samping yang menutup sendiri ---------------- */

document.addEventListener('DOMContentLoaded', () => {
    const box = $('tabs-container');
    let timer = 0;
    const set = (open, wait) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            // Menu klik kanan atau tab yang sedang diseret menahan daftarnya tetap terbuka.
            if (!open && (box.querySelector('.dragging') || !$('shell-menu').classList.contains('hidden'))) { set(false, 300); return; }
            document.body.classList.toggle('side-open', open && document.body.classList.contains('side-auto'));
        }, wait);
    };
    box.addEventListener('mouseenter', () => set(true, 120));
    box.addEventListener('mouseleave', () => set(false, 250));
    document.documentElement.addEventListener('mouseleave', () => set(false, 250));
    addEventListener('blur', () => set(false, 0)); // Halaman web diklik.
    box.addEventListener('focusin', (event) => { if (event.target.matches(':focus-visible')) set(true, 0); });
    box.addEventListener('focusout', () => { if (!box.matches(':hover')) set(false, 250); });
});
