/* Flow Browser - panel & dialog: unduhan, temukan di halaman, izin, menu */

if (!App.downloadCache) App.downloadCache = [];

/* ------------------------------------------------------------------ */
/* Utilitas bersama                                                    */
/* ------------------------------------------------------------------ */

const ICON_PATHS = {
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>',
    external: '<path d="M14 3h7v7"></path><path d="M21 3l-9 9"></path><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"></path>',
    trash: '<path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M6 6v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6"></path>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect>',
    play: '<polygon points="6 4 20 12 6 20 6 4"></polygon>',
    close: '<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>',
    search: '<circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>',
    star: '<polygon points="12 3 15 9 21 10 17 14.5 18 21 12 17.6 6 21 7 14.5 3 10 9 9"></polygon>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7"></path><polyline points="3 4 3 9 8 9"></polyline><path d="M12 8v4l3 2"></path>',
    globe: '<circle cx="12" cy="12" r="9"></circle><path d="M3 12h18"></path><path d="M12 3a15 15 0 0 1 0 18"></path><path d="M12 3a15 15 0 0 0 0 18"></path>',
    shield: '<path d="M12 3l7 3v6c0 5-3.5 7.5-7 9-3.5-1.5-7-4-7-9V6z"></path>'
};

function svgIcon(name, size = 18) {
    const path = ICON_PATHS[name] || ICON_PATHS.globe;
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
    const size = value / Math.pow(1024, index);
    return `${index === 0 || size >= 100 ? Math.round(size) : size.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${units[index]}`;
}

function formatDateTime(timestamp) {
    try {
        return new Date(timestamp).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch (error) {
        return '';
    }
}

/* ------------------------------------------------------------------ */
/* Panel unduhan                                                       */
/* ------------------------------------------------------------------ */

/** Kecepatan tiap unduhan, dihitung dari selisih kabar terakhir dan dihaluskan supaya angkanya tidak melompat. */
const downloadPace = new Map();
function trackPace(list) {
    const now = performance.now();
    list.forEach(({ id, state, paused, received }) => {
        const last = downloadPace.get(id);
        if (state !== 'progressing' || paused || !last || received < last.received) { downloadPace.set(id, { at: now, received, speed: 0 }); return; }
        if (now - last.at < 700) return;
        const fresh = (received - last.received) / (now - last.at) * 1000;
        downloadPace.set(id, { at: now, received, speed: last.speed ? last.speed * .6 + fresh * .4 : fresh });
    });
}

function timeLeft(seconds) {
    return seconds < 60 ? `${Math.ceil(seconds)} detik lagi` : seconds < 3600 ? `${Math.ceil(seconds / 60)} menit lagi` : `${Math.floor(seconds / 3600)} jam ${Math.round(seconds % 3600 / 60)} menit lagi`;
}

function downloadStatusText(entry) {
    if (entry.state === 'completed') return entry.clip ? 'Selesai' : `Selesai • ${formatBytes(entry.total || entry.received)}`;
    if (entry.state === 'cancelled') return 'Dibatalkan';
    if (entry.state === 'interrupted') return entry.note || 'Terganggu';
    if (entry.clip) return entry.note || `${entry.percent}%`;
    if (entry.paused) return `Dijeda • ${entry.percent}%`;
    const speed = downloadPace.get(entry.id)?.speed || 0;
    const pace = speed ? `, ${formatBytes(speed)}/dtk${entry.lanes > 1 ? ` lewat ${entry.lanes} jalur` : ''}` : '';
    if (entry.total > 0) return `${formatBytes(entry.received)} dari ${formatBytes(entry.total)}${pace}${speed ? `, ${timeLeft((entry.total - entry.received) / speed)}` : ''}`;
    return `${formatBytes(entry.received)} diunduh`;
}

function buildDownloadButton(label, action, entry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        pufu.downloads.action(entry.id, action);
    });
    return button;
}

function buildDownloadActions(entry) {
    const actions = document.createElement('div');
    actions.className = 'dl-actions';

    if (entry.state === 'progressing' && !entry.paused) {
        if (!entry.clip) actions.appendChild(buildDownloadButton('Jeda', 'pause', entry));
        actions.appendChild(buildDownloadButton('Batal', 'cancel', entry));
    } else if (entry.state === 'progressing' && entry.paused) {
        actions.appendChild(buildDownloadButton('Lanjutkan', 'resume', entry));
        actions.appendChild(buildDownloadButton('Batal', 'cancel', entry));
    } else if (entry.state === 'completed') {
        actions.appendChild(buildDownloadButton('Buka', 'open', entry));
        actions.appendChild(buildDownloadButton('Tampilkan', 'show', entry));
        actions.appendChild(buildDownloadButton('Hapus', 'remove', entry));
    } else {
        actions.appendChild(buildDownloadButton('Hapus', 'remove', entry));
    }

    return actions;
}

function buildDownloadItem(entry) {
    const item = document.createElement('div');
    item.className = 'dl-item';

    const top = document.createElement('div');
    top.className = 'dl-item-top';

    const icon = document.createElement('div');
    icon.className = 'dl-icon';
    const kind = /\.(\w{1,4})$/.exec(entry.name || '')?.[1];
    if (kind) icon.textContent = kind.toUpperCase(); else icon.innerHTML = svgIcon('download', 18);

    const info = document.createElement('div');
    info.className = 'dl-info';

    const name = document.createElement('span');
    name.className = 'dl-name';
    name.textContent = entry.name || 'Berkas tanpa nama';
    name.title = entry.name || '';

    const meta = document.createElement('div');
    meta.className = 'dl-meta';
    meta.textContent = downloadStatusText(entry);

    info.appendChild(name);
    info.appendChild(meta);
    top.appendChild(icon);
    top.appendChild(info);
    item.appendChild(top);

    if (entry.state === 'progressing') {
        const progressBg = document.createElement('div');
        progressBg.className = 'progress-bg';
        const progressFill = document.createElement('div');
        progressFill.className = 'progress-fill';
        progressFill.style.width = `${entry.percent || 0}%`;
        progressBg.appendChild(progressFill);
        item.appendChild(progressBg);
    }

    item.appendChild(buildDownloadActions(entry));
    return item;
}

function renderDownloadsList(list) {
    App.downloadCache = Array.isArray(list) ? list : [];
    trackPace(App.downloadCache);

    const badge = $('dl-badge');
    if (badge) {
        const active = App.downloadCache.filter((entry) => entry.state === 'progressing').length;
        badge.textContent = String(active);
        badge.classList.toggle('hidden', active === 0);
    }

    const container = $('dl-list-container');
    if (container) {
        container.innerHTML = '';
        if (App.downloadCache.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'empty-download';
            empty.innerHTML = `<i>${svgIcon('download', 24)}</i><strong>Belum ada unduhan</strong><span>Berkas dan video yang kamu unduh muncul di sini.</span>`;
            container.appendChild(empty);
        } else {
            App.downloadCache.forEach((entry) => container.appendChild(buildDownloadItem(entry)));
        }
    }

    refreshActivePageView();
}

function toggleDownloadPanel(force) {
    const panel = $('dl-panel');
    if (!panel) return;
    const show = typeof force === 'boolean' ? force : !panel.classList.contains('show');
    panel.classList.toggle('show', show);
    if (show) { closeToolbarMenu(); closeFindBar(); }
}

function initDownloadsPanel() {
    const badge = $('dl-badge');
    if (badge) badge.classList.add('hidden');
}

/* ------------------------------------------------------------------ */
/* Menu aplikasi (toolbar)                                             */
/* ------------------------------------------------------------------ */

function toggleToolbarMenu() {
    const panel = $('toolbar-menu-panel');
    if (!panel) return;
    const show = !panel.classList.contains('show');
    if (show) {
        closeFindBar();
        showMenuAccounts(false);
        setTimeout(paintMemory);
        const url = currentUrl(), site = isHttp(url);
        $('menu-split').textContent = splitShown() ? 'Akhiri layar terbagi' : 'Layar terbagi';
        $('menu-host').textContent = site ? hostOf(url).replace(/^www\./, '') : '';
        $('menu-page-tools').querySelectorAll('button:not([data-command="clip"])').forEach((button) => { button.disabled = !site; });
        if (!App.isPrivate && !App.isGuest && App.settings.askDefault) pufu.browser.isDefault().then((ours) => $('menu-default-btn').classList.toggle('hidden', ours));
    }
    panel.classList.toggle('show', show);
    panel.setAttribute('aria-hidden', show ? 'false' : 'true');
    if (show) toggleDownloadPanel(false);
}

/** Isi menu berganti menjadi daftar akun, lalu kembali lagi. */
async function showMenuAccounts(open) {
    const profile = App.isPrivate ? PRIVATE_PROFILE : activeProfile;
    if (!open && profile) paintAccount($('menu-profile-btn'), profile, 'Ganti akun').insertAdjacentHTML('beforeend', icon(ICONS.next, 16));
    if (open) {
        const back = Object.assign(settingButton('Ganti akun', () => showMenuAccounts(false)), { className: 'menu-item menu-back' });
        back.insertAdjacentHTML('afterbegin', icon(ICONS.back, 16));
        $('menu-accounts').replaceChildren(back, ...await accountNodes());
    }
    $('menu-main').hidden = open;
    $('menu-accounts').hidden = !open;
    if (open) { moveIn($('menu-accounts')); $('menu-accounts').querySelector('button').focus(); }
}

function closeToolbarMenu() {
    const panel = $('toolbar-menu-panel');
    if (!panel) return;
    panel.classList.remove('show');
    panel.setAttribute('aria-hidden', 'true');
}

/* ------------------------------------------------------------------ */
/* Temukan di halaman                                                  */
/* ------------------------------------------------------------------ */

let findQuery = '';

function runFind(text, options = {}) {
    const webview = activeWebview();
    if (!webview) return;

    const query = String(text || '');
    const count = $('find-count');

    if (!query) {
        findQuery = '';
        if (count) count.textContent = '0/0';
        try {
            webview.stopFindInPage('clearSelection');
        } catch (error) { }
        return;
    }

    findQuery = query;
    try {
        webview.findInPage(query, { forward: options.forward !== false, findNext: options.next === true });
    } catch (error) { }
}

function openFindBar() {
    const bar = $('find-bar');
    if (!bar) return;
    // Bilah cari dan panel menempati pojok yang sama, jadi hanya satu yang terbuka.
    closeExtensionPanels();
    closeProfilePanel();
    toggleDownloadPanel(false);
    closeToolbarMenu();
    bar.classList.add('show');
    const input = $('find-input');
    input.focus();
    input.select();
    if (input.value.trim()) runFind(input.value, { forward: true, next: findQuery === input.value.trim() });
}

function closeFindBar() {
    const bar = $('find-bar');
    if (bar) bar.classList.remove('show');
    const webview = activeWebview();
    if (webview) {
        try {
            webview.stopFindInPage('clearSelection');
        } catch (error) { }
    }
    const count = $('find-count');
    if (count) count.textContent = '0/0';
    findQuery = '';
}

function findNext() {
    const bar = $('find-bar');
    if (!bar || !bar.classList.contains('show')) {
        openFindBar();
        return;
    }
    runFind($('find-input').value, { forward: true, next: true });
}

function findPrevious() {
    const bar = $('find-bar');
    if (!bar || !bar.classList.contains('show')) {
        openFindBar();
        return;
    }
    runFind($('find-input').value, { forward: false, next: true });
}

function onFindResult(result = {}) {
    const count = $('find-count');
    if (!count) return;
    const active = result.activeMatchOrdinal || 0;
    const total = result.matches || 0;
    count.textContent = `${active}/${total}`;
}

function initFindBar() {
    const input = $('find-input');
    if (!input) return;

    input.addEventListener('input', () => runFind(input.value, { forward: true }));
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            runFind(input.value, { forward: !event.shiftKey, next: true });
        } else if (event.key === 'Escape') {
            event.preventDefault();
            closeFindBar();
        }
    });

    $('find-next').addEventListener('click', () => runFind(input.value, { forward: true, next: true }));
    $('find-prev').addEventListener('click', () => runFind(input.value, { forward: false, next: true }));
    $('find-close').addEventListener('click', closeFindBar);
}

/* ------------------------------------------------------------------ */
/* Dialog umum                                                         */
/* ------------------------------------------------------------------ */

let activeDialog = null;
const DIALOG_BLOCKED = -1;

function openDialog(options = {}) {
    closeDialog(null);

    return new Promise((resolve) => {
        const overlay = $('dialog-overlay');
        if (!overlay) {
            resolve(null);
            return;
        }

        $('dialog-title').textContent = options.title || 'Konfirmasi';

        const messageEl = $('dialog-message');
        messageEl.textContent = options.message || '';

        let inputEl = overlay.querySelector('#dialog-input');
        if (options.input) {
            if (!inputEl) {
                inputEl = document.createElement('input');
                inputEl.type = 'text';
                inputEl.id = 'dialog-input';
                inputEl.className = 'text-input';
                messageEl.insertAdjacentElement('afterend', inputEl);
            }
            inputEl.style.display = '';
            inputEl.type = options.password ? 'password' : 'text';
            inputEl.value = options.defaultValue || '';
            inputEl.placeholder = options.placeholder || '';
        } else if (inputEl) {
            inputEl.style.display = 'none';
        }

        const okBtn = $('dialog-ok');
        const cancelBtn = $('dialog-cancel');
        okBtn.textContent = options.okText || 'Lanjutkan';
        cancelBtn.textContent = options.cancelText || 'Batal';
        cancelBtn.classList.toggle('hidden', Boolean(options.hideCancel));
        $('dialog-block').classList.toggle('hidden', !options.canBlock);
        okBtn.classList.toggle('danger', Boolean(options.danger));

        activeDialog = { resolve, hasInput: Boolean(options.input) };
        overlay.classList.add('show');
        overlay.setAttribute('aria-hidden', 'false');

        if (options.input && inputEl) {
            inputEl.focus();
            inputEl.select();
        } else {
            okBtn.focus();
        }
    });
}

function closeDialog(result) {
    const overlay = $('dialog-overlay');
    if (overlay) {
        overlay.classList.remove('show');
        overlay.setAttribute('aria-hidden', 'true');
    }
    if (activeDialog) {
        const pending = activeDialog;
        activeDialog = null;
        if (pending.hasInput && result === true) {
            const inputEl = overlay ? overlay.querySelector('#dialog-input') : null;
            pending.resolve(inputEl ? inputEl.value : '');
        } else {
            pending.resolve(result);
        }
    }
}

function isDialogOpen() {
    const overlay = $('dialog-overlay');
    return Boolean(activeDialog) || Boolean(overlay && overlay.classList.contains('show'));
}

function initDialog() {
    const overlay = $('dialog-overlay');
    if (!overlay) return;

    // Dialog halaman web antre satu per satu, juga kalau datang dari beberapa tab.
    let queue = Promise.resolve();
    pufu.on.jsDialog((payload) => {
        queue = queue.then(async () => {
            const result = await openDialog({
                title: payload.title,
                message: payload.message,
                input: payload.type === 'prompt',
                defaultValue: payload.defaultValue,
                okText: payload.type === 'confirm' ? 'Ya' : 'Oke',
                cancelText: payload.type === 'confirm' ? 'Tidak' : 'Batal',
                hideCancel: payload.type === 'alert',
                canBlock: payload.canBlock
            });
            pufu.jsDialog.respond({ id: payload.id, value: result, block: result === DIALOG_BLOCKED });
        });
    });
    $('dialog-block').addEventListener('click', () => closeDialog(DIALOG_BLOCKED));
    $('dialog-ok').addEventListener('click', () => closeDialog(true));
    $('dialog-cancel').addEventListener('click', () => closeDialog(null));

    overlay.addEventListener('mousedown', (event) => {
        if (event.target === overlay) closeDialog(null);
    });

    overlay.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeDialog(null);
        } else if (event.key === 'Enter' && event.target && event.target.id === 'dialog-input') {
            event.preventDefault();
            closeDialog(true);
        }
    });
}

/* ------------------------------------------------------------------ */
/* Popup izin                                                          */
/* ------------------------------------------------------------------ */

const PERMISSION_LABELS = {
    'script-connect': { title: 'Izinkan skrip menghubungi situs ini?', description: 'Sebuah skrip pengguna ingin mengambil atau mengirim data ke situs yang tidak ada di daftarnya.' },
    camera: { title: 'Izinkan akses kamera?', description: 'Situs ini ingin menggunakan kamera kamu untuk mengambil gambar atau video.' },
    microphone: { title: 'Izinkan akses mikrofon?', description: 'Situs ini ingin menggunakan mikrofon kamu untuk merekam suara.' },
    'camera-microphone': { title: 'Izinkan kamera & mikrofon?', description: 'Situs ini ingin menggunakan kamera dan mikrofon kamu.' },
    geolocation: { title: 'Izinkan lokasi kamu?', description: 'Situs ini ingin mengetahui lokasi kamu saat ini.' },
    notifications: { title: 'Izinkan notifikasi?', description: 'Situs ini ingin mengirim notifikasi ke perangkat kamu.' },
    'clipboard-read': { title: 'Izinkan membaca papan klip?', description: 'Situs ini ingin membaca isi papan klip kamu.' },
    midi: { title: 'Izinkan perangkat MIDI?', description: 'Situs ini ingin mengakses perangkat MIDI.' },
    fullscreen: { title: 'Izinkan mode layar penuh?', description: 'Situs ini ingin ditampilkan dalam mode layar penuh.' },
    'pointer-lock': { title: 'Izinkan kunci penunjuk?', description: 'Situs ini ingin mengunci penunjuk tetikus kamu.' },
    'screen-share': { title: 'Izinkan berbagi layar?', description: 'Situs ini ingin menampilkan atau merekam layar kamu.' },
    'open-external': { title: 'Izinkan membuka aplikasi?', description: 'Situs ini ingin membuka aplikasi eksternal.' }
};

let activePermission = null;
const permissionQueue = [];

function showPermissionRequest(payload = {}) {
    const overlay = $('permission-overlay');
    if (!overlay) return;

    if (activePermission) {
        permissionQueue.push(payload);
        return;
    }

    const info = PERMISSION_LABELS[payload.permission] || {
        title: 'Izinkan akses?',
        description: `Situs ini meminta izin "${payload.permission}".`
    };

    $('permission-title').textContent = info.title;
    $('permission-description').textContent = info.description;
    $('permission-origin').textContent = payload.permission === 'script-connect' ? `Skrip ${payload.originKey} ke ${payload.origin}` : payload.origin ? `Permintaan dari: ${payload.origin}` : 'Permintaan dari situs ini';

    activePermission = payload;
    overlay.classList.add('show');
    overlay.setAttribute('aria-hidden', 'false');
    $('permission-deny-btn').focus();
}

function resolvePermission(action) {
    const overlay = $('permission-overlay');
    if (overlay) {
        overlay.classList.remove('show');
        overlay.setAttribute('aria-hidden', 'true');
    }

    const request = activePermission;
    activePermission = null;
    if (!request) return;

    pufu.permissions.respond({
        id: request.id,
        action,
        permission: request.permission,
        originKey: request.originKey
    });

    if (permissionQueue.length > 0) showPermissionRequest(permissionQueue.shift());
}

function initPermissionOverlay() {
    const overlay = $('permission-overlay');
    if (!overlay) return;

    $('permission-deny-btn').addEventListener('click', () => resolvePermission('deny'));
    $('permission-allow-once-btn').addEventListener('click', () => resolvePermission('allow-once'));
    $('permission-allow-btn').addEventListener('click', () => resolvePermission('allow-always'));

    pufu.on.permissionRequest((payload) => showPermissionRequest(payload));
}

/* ------------------------------------------------------------------ */
/* Fullscreen dari halaman web (HTML5)                                 */
/* ------------------------------------------------------------------ */

function windowToggleFullscreen(enter) {
    document.body.classList.toggle('html-fullscreen', Boolean(enter));
}

/* ------------------------------------------------------------------ */
/* Perintah dari menu konteks native                                   */
/* ------------------------------------------------------------------ */

async function removeBookmarkById(id) {
    if (!id) return;
    await pufu.bookmarks.remove(id);
    await refreshBookmarks();
    refreshActivePageView();
    toast('Bookmark dihapus.');
}

async function removeHistoryById(id) {
    if (!id) return;
    await pufu.history.remove(id);
    refreshActivePageView();
    toast('Riwayat dihapus.');
}

function handleContextMenuCommand(payload = {}) {
    switch (payload.command) {
        case 'tab-reload': {
            const tab = tabEntry(payload.id);
            if (tab && isCrashed(tab.webview)) replaceTab(payload.id, tabScreens.get(payload.id).url);
            else if (tab?.webview.page) { if (payload.id === App.activeId) showPage(); } else if (tab) tab.webview.reload();
            return;
        }
        case 'tab-duplicate': duplicateTab(payload.id); return;
        case 'tab-login': openLogin(payload.id, payload.slot); return;
        case 'tab-toggle-pin': togglePinTab(payload.id); return;
        case 'tab-toggle-mute': toggleMuteTab(payload.id); return;
        case 'tab-new-beside': createTab(HOME_PAGE, { opener: payload.id }); return;
        case 'tab-group-new': editGroup(newGroup([payload.id]).id); return;
        case 'tab-group-join': joinGroup([payload.id], payload.group); return;
        case 'tab-reopen': reopenClosedTab(); return;
        case 'split-with': openSplit(payload.id); return;
        case 'split-close': closeSplit(); return;
        case 'split-swap': swapSplit(); return;
        case 'tab-detach': detachTab(payload.id, 'baru'); return;
        case 'tab-return': detachTab(payload.id, 'utama'); return;
        case 'tab-close': closeTab(payload.id); return;
        case 'tab-close-others': closeOtherTabs(payload.id); return;
        case 'tab-close-left': closeTabsToLeft(payload.id); return;
        case 'tab-close-right': closeTabsToRight(payload.id); return;

        case 'open-url': openUrl(payload.url, { active: payload.active !== false, private: Boolean(payload.private) }); return;
        case 'search-text': navigateActive(payload.text); return;
        case 'open-bookmark': openUrl(payload.url, { active: payload.active !== false }); return;
        case 'edit-bookmark': editBookmark(payload.bookmark); return;
        case 'remove-bookmark': removeBookmarkById(payload.id); return;
        case 'open-history': openUrl(payload.url, { active: true }); return;
        case 'remove-history': removeHistoryById(payload.id); return;
        case 'save-page': savePage(); return;
        case 'print': printPage(); return;
        case 'view-source': viewSource(); return;
        case 'translate': translatePage(); return;
        default: return;
    }
}

/* ---------------- Klik kanan di toolbar ---------------- */

const TOOLBAR_SWITCHES = {
    'forward-btn': 'showForward', 'reload-btn': 'showReload', 'home-btn': 'showHome', 'clip-btn': 'showVideo', 'bookmark-star-btn': 'showStar', 'translate-btn': 'showTranslate',
    'split-btn': 'showSplit', 'tools-btn': 'showTools', 'dl-toggle-btn': 'showDownloads', 'memory-btn': 'showMemory', 'profile-btn': 'showProfile', 'tab-list-btn': 'showTabList'
};

function toolbarEntries(id) {
    const run = (label, command) => [label, () => handleCommand(command)];
    const own = {
        'reload-btn': [run('Muat ulang', 'reload'), run('Muat ulang tanpa cache', 'hard-reload')],
        'dl-toggle-btn': [run('Buka', 'downloads'), ['Buka folder', () => pufu.downloads.openFolder()], run('Unduh video', 'clip')],
        'split-btn': splitShown() ? [['Tukar sisi', swapSplit], ['Akhiri layar terbagi', closeSplit]] : [['Layar terbagi dengan tab baru', toggleSplit]],
        'memory-btn': [run('Lepas tab yang tidak dilihat', 'free-memory'), run('Pengelola tab', 'tasks')],
        'profile-btn': [run('Buka', 'profiles'), run('Kelola akun', 'manage-profiles')],
        'toolbar-menu-btn': [run('Tab baru', 'new-tab'), run('Jendela baru', 'new-window'), run('Jendela privat', 'new-private-window')]
    }[id] || (id && id !== 'site-info-btn' ? [['Buka', () => $(id).click()]] : [run('Tab baru', 'new-tab'), run('Muat ulang', 'reload'), run('Buka lagi tab yang ditutup', 'reopen-tab')]);
    const hide = TOOLBAR_SWITCHES[id];
    return [...own, null,
        ...(hide ? [['Sembunyikan tombol ini', () => { setSetting(hide, false); if (id === 'profile-btn') setSetting('showLogins', false); toast('Tombol disembunyikan. Munculkan lagi di Pengaturan, Tombol dan alamat.', 5000); }]] : []),
        ['Atur tombol toolbar', () => openSettingsAt('tombol')], null,
        ['Buka ulang Flow', restartForUpdate], run('Tutup jendela ini', 'exit')];
}

document.addEventListener('DOMContentLoaded', () => ['toolbar', 'tab-list-btn'].forEach((id) => $(id).addEventListener('contextmenu', (event) => {
    // Kotak alamat punya menu salin dan tempel sendiri (script.js).
    if (event.target.closest('.url-box, .toolbar-menu-panel')) return;
    event.preventDefault();
    closeToolbarMenu();
    pufu.page.contextMenu({ entries: toolbarEntries(event.target.closest('button')?.id) });
})));

App.renderDownloads = renderDownloadsList;
App.handleContextMenuCommand = handleContextMenuCommand;
