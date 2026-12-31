/* Flow Browser - layar terbagi, panel samping extension, dan tab yang dilepas ke jendela lain */

let split = null; // { ids: [kiri, kanan], ratio }
let side = null; // { id, name, url }
const splitShown = () => Boolean(split?.ids.includes(App.activeId));
const tabShown = (id) => id === App.activeId || (splitShown() && split.ids.includes(id));

/** Samakan kotak halaman dengan tab yang harus terlihat. Posisinya dikirim ke Rust oleh shim.js. */
function syncPanes() {
    const shown = splitShown();
    const ids = shown ? split.ids : [App.activeId];
    ['pane-1', 'pane-2'].forEach((name, index) => {
        const pane = $(name);
        const id = ids[index] || '';
        pane.hidden = !id;
        pane.dataset.tab = id;
        pane.classList.toggle('split', shown);
        pane.classList.toggle('focused', shown && id === App.activeId);
        pane.style.flexGrow = shown ? (index ? 1 - split.ratio : split.ratio) : 1;
        if (id === App.activeId && $('tab-screen').parentElement !== pane) pane.append($('tab-screen'), $('page-view'));
        pane.querySelector('.pane-note')?.remove();
        const page = id && $(id).page;
        const screen = id && id !== App.activeId && (page || tabScreens.get(id));
        if (screen) {
            const note = Object.assign(settingButton(`${page ? pageTitle(page) : SCREEN_COPY[screen.kind].title}. Klik untuk membuka.`, () => switchTab(id)), { className: 'pane-note' });
            pane.append(note);
        }
        if (shown && !page) $(id).wake();
    });
    $('split-divider').hidden = !shown;
    $('split-btn').setAttribute('aria-pressed', String(shown));
    paintPair();
}

/** Pasangan layar terbagi selalu bersebelahan dan segrup, supaya bisa digambar sebagai satu tab. */
function joinPair() {
    const [left, right] = (split?.ids || []).map(tabElement);
    if (!left || !right || isPinned(left) !== isPinned(right)) return;
    if (left.dataset.group) right.dataset.group = left.dataset.group;
    else delete right.dataset.group;
    left.after(right);
}

function paintPair() {
    const [left, right] = (split?.ids || []).map(tabElement);
    const joined = Boolean(left && right && left.nextElementSibling === right);
    document.querySelectorAll('.tab').forEach((tab) => {
        tab.classList.toggle('paired', tab === left || tab === right);
        tab.classList.toggle('pair-start', joined && tab === left);
        tab.classList.toggle('pair-end', joined && tab === right);
        tab.classList.toggle('pair-open', joined && splitShown());
    });
}

function openSplit(other) {
    const left = App.activeId;
    const right = other && other !== left ? other : createTab(HOME_PAGE, { background: true });
    split = { ids: [left, right], ratio: .5 };
    arrangeTabs();
    switchTab(right);
}

function closeSplit() {
    split = null;
    syncPanes();
}

const toggleSplit = () => (splitShown() ? closeSplit() : openSplit());
document.addEventListener('DOMContentLoaded', () => $('split-btn').addEventListener('click', toggleSplit));

function swapSplit() {
    split.ids.reverse();
    split.ratio = 1 - split.ratio;
    arrangeTabs();
    syncPanes();
}

/** Tab ditutup atau pergi: pasangannya kembali memenuhi jendela. Mengembalikan pasangan itu. */
function leaveSplit(id) {
    if (!split?.ids.includes(id)) return '';
    const partner = split.ids.find((other) => other !== id);
    split = null;
    return partner;
}

/** Pembatas yang bisa ditarik, atau digeser dengan tombol panah. */
function dragDivider(divider, move, reset) {
    divider.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        divider.setPointerCapture(event.pointerId);
        divider.onpointermove = (drag) => move(drag.clientX);
    });
    ['pointerup', 'pointercancel'].forEach((name) => divider.addEventListener(name, () => { divider.onpointermove = null; }));
    divider.addEventListener('dblclick', reset);
    divider.addEventListener('keydown', (event) => {
        const step = { ArrowLeft: -24, ArrowRight: 24 }[event.key];
        if (step) move(divider.getBoundingClientRect().left + step);
    });
}

/* ---------------- Panel samping extension ---------------- */

async function openSide({ id, path }) {
    const item = (await pufu.extensions.list()).find((found) => found.id === id);
    const page = String(path || item?.side || '').replace(/^\//, '');
    if (!item?.enabled || !item.runtimeId || !page || page.includes('://')) return;
    const url = `chrome-extension://${item.runtimeId}/${page}`;
    if (side?.url === url) return;
    closeSide();
    side = { id, name: item.name, url };
    const webview = createWebview('sisi', url, true, { side: safeUrl(activeWebview()) });
    $('webview-container').append(webview);
    webview.wake();
    $('side-title').replaceChildren(extensionIcon(item), Object.assign(document.createElement('span'), { textContent: item.name }));
    $('side-pane').style.width = `${clamp(Number(App.settings.sidePanelWidth) || 380, 280, 720)}px`;
    $('pane-side').dataset.tab = 'sisi';
    $('side-pane').hidden = $('side-divider').hidden = false;
}

function closeSide() {
    if (!side) return;
    side = null;
    $('sisi').remove();
    $('pane-side').dataset.tab = '';
    $('side-pane').hidden = $('side-divider').hidden = true;
}

const toggleSide = (id) => (side?.id === id ? closeSide() : openSide({ id }));
const tellSide = () => { if (side) $('sisi').send('side-active', { url: safeUrl(activeWebview()) }); };

/* ---------------- Tab antar jendela ---------------- */

/** `how`: baru, utama, atau lepas (ditarik lalu dilepas di posisi kursor). Halamannya ikut pindah tanpa dimuat ulang. */
async function detachTab(id, how) {
    const entry = tabEntry(id);
    if (!entry) return;
    const { element, webview } = entry;
    const state = webview.pufuState;
    const only = allTabIds().length === 1;
    if (webview.wind) { toast('Tab Angin tidak bisa dipindah ke jendela lain.'); return; }
    if (webview.page) {
        // Halaman Flow digambar oleh jendelanya sendiri, jadi dibuka ulang di jendela baru.
        if (only) return;
        if (await pufu.window.createNew({ private: App.isPrivate, url: safeUrl(webview) })) closeTab(id, { silent: true });
        return;
    }
    if (webview.login) webview.wake(); // Yang belum dimuat dipindah lewat alamatnya saja, dan loginnya akan hilang.
    const moved = await pufu.window.moveTab(id, {
        id, only, slot: webview.login, url: safeUrl(webview), title: element.querySelector('span').textContent, tooltip: element.title,
        favicon: element.querySelector('.favicon').src, pinned: element.classList.contains('pinned'), zoom: webview.dataset.zoomFactor,
        muted: state.muted, playing: state.playing, committed: state.committed, screen: tabScreens.get(id) || null
    }, how);
    if (!moved) {
        if (how === 'baru' && only) toast('Jendela ini hanya punya satu tab.');
        return;
    }
    if (!only) { closeTab(id, { silent: true }); return; }
    tabScreens.delete(id);
    element.remove();
    pufu.window.close();
}

async function adoptTab(info) {
    const id = createTab(info.url, { adopt: info, slot: info.slot, pinned: info.pinned, title: info.title, background: true });
    const { element, webview } = tabEntry(id);
    const state = Object.assign(webview.pufuState, { made: true, committed: info.committed, muted: info.muted, playing: info.playing });
    webview.dataset.webContentsId = String(webview.getWebContentsId());
    webview.dataset.loading = element.dataset.loading = 'false';
    webview.dataset.zoomFactor = info.zoom;
    element.title = info.tooltip || '';
    element.querySelector('.favicon').src = info.favicon;
    paintTabAudio(id);
    // Selama pindah, halaman bisa berganti alamat atau judul.
    const now = await webview.readState();
    if (now?.url) Object.assign(state, { url: now.url, back: now.back, forward: now.forward });
    if (info.screen) setTabScreen(id, info.screen);
    else if (now?.title && !isHome(now.url)) element.querySelector('span').textContent = element.title = now.title;
    switchTab(id);
}

document.addEventListener('DOMContentLoaded', () => {
    dragDivider($('split-divider'), (x) => {
        const [from, to] = [$('pane-1').getBoundingClientRect()[RTL ? 'right' : 'left'], $('pane-2').getBoundingClientRect()[RTL ? 'left' : 'right']];
        split.ratio = clamp((x - from) / (to - from), .2, .8);
        syncPanes();
    }, () => { split.ratio = .5; syncPanes(); });
    const widen = debounce((width) => setSetting('sidePanelWidth', width), 400);
    dragDivider($('side-divider'), (x) => {
        const width = Math.round(clamp(RTL ? x - $('side-pane').getBoundingClientRect().left : $('side-pane').getBoundingClientRect().right - x, 280, innerWidth * .6));
        $('side-pane').style.width = `${width}px`;
        widen(width);
    }, () => { $('side-pane').style.width = '380px'; widen(380); });
    $('side-close').addEventListener('click', closeSide);
    pufu.on.sideOpen(openSide);
    pufu.on.tabAdopted(adoptTab);
    pufu.on.extensionsChanged(async () => {
        if (side && !(await pufu.extensions.list()).some((item) => item.id === side?.id && item.enabled)) closeSide();
    });
});
