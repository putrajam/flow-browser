/* Flow Browser - jembatan UI ke Rust: window.pufu, elemen <webview>, dan posisi halaman web. */

/** Tata letak dari kanan (Arab). */
const RTL = document.documentElement.dir === 'rtl';

(() => {
    const config = window.PUFU_CONFIG;
    const waiting = new Map();
    const listeners = {};
    let sequence = 0;

    const call = (method, ...args) => new Promise((resolve) => {
        waiting.set(++sequence, resolve);
        window.ipc.postMessage(JSON.stringify({ id: sequence, m: method, a: args }));
    });
    window.pufuReply = (id, value) => {
        waiting.get(id)?.(value);
        waiting.delete(id);
    };
    window.pufuEmit = (channel, payload) => {
        if (channel === 'tab-event') tabEvent(payload);
        else (listeners[channel] || []).forEach((callback) => callback(payload));
    };
    const on = (channel) => (callback) => { (listeners[channel] ||= []).push(callback); };
    const group = (name, methods) => Object.fromEntries(methods.map((method) => [method, (...args) => call(`${name}.${method}`, ...args)]));
    const respond = (payload) => call('respond', payload);
    const tabId = (number) => `tab-${number}`;

    window.pufu = {
        config: { ...config, name: 'Flow Browser', files: { home: 'http://pufu.localhost/home.html' } },
        window: { ...group('window', ['minimize', 'toggleMaximize', 'toggleFullscreen', 'getState', 'createNew', 'resize', 'moveTab', 'others', 'dragStart', 'welcomed', 'takeLinks']), close: () => { saveTabs(); return call('window.close'); } },
        browser: group('browser', ['isDefault', 'askDefault']),
        theme: group('theme', ['set']),
        settings: group('settings', ['get', 'set', 'pickFolder', 'pickBackground']),
        update: group('update', ['check', 'state', 'restart']),
        bookmarks: group('bookmarks', ['list', 'add', 'remove', 'removeByUrl', 'update', 'order', 'import', 'export', 'renameFolder']),
        sync: group('sync', ['status', 'login', 'logout', 'now']),
        history: group('history', ['list', 'add', 'remove', 'removeUrl', 'clear', 'suggest', 'suggestWeb']),
        session: group('session', ['save', 'load']),
        profiles: group('profiles', ['list', 'open', 'create', 'update', 'remove', 'setPicker', 'icon']),
        downloads: group('downloads', ['list', 'openFolder', 'action']),
        vault: group('vault', ['status', 'setup', 'unlock', 'lock', 'list', 'reveal', 'add', 'update', 'remove', 'changeMaster', 'saveConfirm', 'saveDismiss']),
        extensions: group('extensions', ['list', 'installFolder', 'installCrx', 'installStore', 'remove', 'setEnabled', 'restart', 'popup', 'setPinned', 'setSites']),
        lock: group('lock', ['status', 'gate', 'now', 'idle', 'setup', 'change', 'unlock', 'site', 'configure', 'focus', 'stopFocus']),
        scripts: group('scripts', ['list', 'code', 'fetch', 'put', 'remove', 'setEnabled', 'forget']),
        site: group('site', ['cookies', 'clear', 'permissions', 'permit']),
        tools: group('tools', ['qr', 'dnsTest', 'translate', 'language', 'clipboard']),
        agent: group('agent', ['reply', 'snapshot']),
        clip: group('clip', ['start', 'ready']),
        data: group('data', ['clear', 'adblockStats', 'tabMemory']),
        permissions: { respond },
        jsDialog: { respond },
        certificates: group('certificates', ['allow']),
        page: {
            contextMenu: shellMenu,
            savePage: ({ webContentsId }) => call('page.savePage', tabId(webContentsId)),
            capture: (id) => call('page.capture', tabId(id), new Date().toLocaleString('sv').replace(/:/g, '.')),
            copyText: (text) => navigator.clipboard.writeText(text),
            openExternal: (url) => call('page.openExternal', url)
        },
        on: {
            downloadsChanged: on('downloads-changed'), jsDialog: on('js-dialog'), httpError: on('http-error'),
            permissionRequest: on('permission-request'), contextMenuCommand: on('context-menu-command'),
            browserShortcut: on('browser-shortcut'), openUrlInNewTab: on('open-url-in-new-tab'), popupHeld: on('popup-held'),
            windowStateChanged: on('window-state-changed'), adblockStats: on('adblock-stats'),
            vaultChanged: on('vault-changed'), vaultSaveOffer: on('vault-save-offer'),
            settingsChanged: on('settings-changed'), updateState: on('update-state'), extensionsChanged: on('extensions-changed'), extensionLive: on('extension-live'),
            homeCommand: on('home-command'), agent: on('agent'), lockChanged: on('lock-changed'), sideOpen: on('side-open'), tabAdopted: on('tab-adopted'), certsChanged: on('certs-changed'), scriptOffer: on('script-offer'), synced: on('synced'), syncState: on('sync-state'), scriptToast: on('script-toast'), linksWaiting: on('links-waiting')
        }
    };

    /* ---------------- Elemen <webview>: kotak kosong, isinya jendela WebView2 milik Rust ---------------- */

    window.createWebview = (id, url, lazy, extra) => {
        const element = document.createElement('webview');
        const state = { url, back: false, forward: false, muted: false };
        const act = (action, data = {}) => call(`tab:${action}`, id, data);
        const remove = element.remove.bind(element);
        element.id = id;
        element.pufuState = state;
        Object.assign(element, {
            getURL: () => (element.page ? pageAddress(element.page) : state.url),
            // Tab yang dipulihkan baru dimuat saat dibuka, jadi puluhan tab lama tidak memakan memori.
            wake() {
                if (state.made) return;
                state.made = true;
                setTimeout(queue, WAIT_MS + 50);
                state.since = Date.now();
                act('create', { url: state.url, ...extra }).then((result) => { if (result?.error) toast(`Tab gagal dibuka: ${result.error}`); });
            },
            loadURL: (next) => {
                if (state.made) return act('load', { url: next });
                state.url = next;
                element.wake();
                return Promise.resolve();
            },
            canGoBack: () => state.back,
            canGoForward: () => state.forward,
            goBack: () => act('back'),
            goForward: () => act('forward'),
            reload: () => act('reload'),
            reloadIgnoringCache: () => act('hard-reload'),
            stop: () => act('stop'),
            suspend: () => act('suspend'),
            // Lepas halamannya dari memori. Tabnya tetap ada dan dimuat lagi saat dibuka.
            discard: () => { state.made = state.committed = state.back = state.forward = state.playing = false; return act('close'); },
            readState: () => act('state'),
            isAudioMuted: () => state.muted,
            setAudioMuted: (muted) => { state.muted = muted; act('mute', { muted }); },
            setZoomFactor: (factor) => act('zoom', { factor }),
            getWebContentsId: () => Number(id.slice(4)),
            executeJavaScript: async (code) => {
                const result = await call('tab.eval-async', id, code);
                if (result?.error) throw new Error(result.error);
                return result;
            },
            isDevToolsOpened: () => false,
            openDevTools: () => act('devtools'),
            print: () => act('print'),
            findInPage: (text, options) => call('find', id, { text, next: options.findNext, forward: options.forward }),
            stopFindInPage: () => call('find', id, { text: '' }),
            send: (channel, data) => act(channel, data),
            remove: () => { act('close'); remove(); }
        });
        if (!lazy) element.wake();
        return element;
    };

    function tabEvent({ tab, name, data }) {
        const element = document.getElementById(tab);
        if (!element) return;
        const state = element.pufuState;
        // Posisi dikirim sekarang juga: fokus ke halaman yang belum tampil akan ditolak.
        if (name === 'did-navigate' && !state.committed) { state.committed = true; sendLayout(); }
        // Tab yang dibuka hanya untuk mengunduh tidak punya halaman, jadi ditutup seperti di Chrome.
        if (name === 'download-started' && !state.committed && allTabIds().length > 1) { closeTab(tab); App.closedTabs.pop(); return; }
        if (name === 'did-navigate' || name === 'did-navigate-in-page') state.url = data.url;
        if (name === 'nav-state') { Object.assign(state, data); updateNavButtons(); return; }
        if (name === 'http-error') {
            // Halaman error buatan situs tetap ditampilkan; layar Flow hanya untuk jawaban kosong.
            pufuEmit('http-error', { webContentsId: Number(tab.slice(4)), ...data });
            return;
        }
        // Klik di halaman sebelah pada layar terbagi menjadikannya tab aktif.
        if (name === 'focus') { if (tab !== App.activeId && tab !== 'sisi' && tabShown(tab)) switchTab(tab); return; }
        if (name === 'password-field') { element.dataset.password = 'true'; if (tab === App.activeId) updateSecurityIndicator(state.url); return; }
        if (name === 'gate') { gateTab(tab, data); return; }
        element.dispatchEvent(Object.assign(new Event(name), data));
    }

    /* ---------------- Menu klik kanan untuk tab dan bookmark ---------------- */

    async function shellMenu({ kind, tab, bookmark, entries: given }) {
        const others = kind === 'tab' && await window.pufu.window.others();
        const paired = kind === 'tab' && split?.ids.includes(tab.id);
        const entries = given || (kind === 'tab' ? [
            ['Tab baru di sebelahnya', { command: 'tab-new-beside' }], ['Muat ulang', { command: 'tab-reload' }], ['Duplikat', { command: 'tab-duplicate' }],
            ...(canSwitchLogin(document.getElementById(tab.id)) ? LOGINS.filter((slot) => slot !== document.getElementById(tab.id).login).map((slot) => [loginName(slot), { command: 'tab-login', slot }]) : []),
            [tab.pinned ? 'Lepas sematan' : 'Sematkan tab', { command: 'tab-toggle-pin' }],
            [tab.muted ? 'Bunyikan tab' : 'Bisukan tab', { command: 'tab-toggle-mute' }], null,
            ['Masukkan ke grup baru', { command: 'tab-group-new' }],
            ...[...tabGroups.values()].filter((group) => group.id !== tabElement(tab.id).dataset.group).map((group) => [`Masukkan ke ${group.name || 'grup tanpa nama'}`, { command: 'tab-group-join', group: group.id }]),
            ...(tabElement(tab.id).dataset.group ? [['Keluarkan dari grup', { command: 'tab-group-join', group: '' }]] : []), null,
            ...(paired ? [['Tukar sisi', { command: 'split-swap' }], ['Akhiri layar terbagi', { command: 'split-close' }]] : [[tab.id === App.activeId ? 'Layar terbagi dengan tab baru' : 'Layar terbagi dengan tab ini', { command: 'split-with' }]]),
            ...(allTabIds().length > 1 ? [['Lepas ke jendela baru', { command: 'tab-detach' }]] : []),
            ...(others ? [['Kembalikan ke jendela utama', { command: 'tab-return' }]] : []), null,
            ['Tutup tab', { command: 'tab-close' }], ['Tutup tab lain', { command: 'tab-close-others' }],
            ['Tutup tab di sebelah kiri', { command: 'tab-close-left' }],
            ['Tutup tab di sebelah kanan', { command: 'tab-close-right' }],
            ...(App.closedTabs.length ? [['Buka lagi tab yang ditutup', { command: 'tab-reopen' }]] : [])
        ].map((entry) => entry && [entry[0], { ...entry[1], id: tab.id }]) : [
            ['Buka di tab baru', { command: 'open-bookmark', url: bookmark.url }],
            ['Buka di latar belakang', { command: 'open-bookmark', url: bookmark.url, active: false }], null,
            ['Ubah', { command: 'edit-bookmark', bookmark }], ['Hapus', { command: 'remove-bookmark', id: bookmark.id }]
        ]);
        const menu = document.getElementById('shell-menu');
        menu.replaceChildren(...entries.map((entry) => {
            const item = document.createElement(entry ? 'button' : 'div');
            item.className = entry ? 'menu-item' : 'menu-separator';
            if (entry) {
                item.textContent = entry[0];
                item.onclick = () => { closeMenu(); if (typeof entry[1] === 'function') entry[1](); else pufuEmit('context-menu-command', entry[1]); };
            }
            return item;
        }));
        menu.classList.remove('hidden');
        menu.style.left = `${Math.min(pointer.x, innerWidth - menu.offsetWidth - 8)}px`;
        menu.style.top = `${Math.min(pointer.y, innerHeight - menu.offsetHeight - 8)}px`;
    }
    const closeMenu = () => document.getElementById('shell-menu').classList.add('hidden');
    const pointer = { x: 0, y: 0 };
    addEventListener('contextmenu', (event) => { pointer.x = event.clientX; pointer.y = event.clientY; }, true);
    addEventListener('mousedown', (event) => { if (!event.target.closest('#shell-menu')) closeMenu(); }, true);

    /* ---------------- Posisi halaman web, dan lubang untuk menu yang tampil di atasnya ---------------- */

    const FLOATING = '#toolbar-menu-panel.show, #profile-panel:not(.hidden), #ext-panel:not(.hidden), #clip-panel:not(.hidden), #tools-panel:not(.hidden), #site-panel:not(.hidden), #tabs-panel:not(.hidden), #bookmark-panel:not(.hidden), #shell-menu:not(.hidden), #dl-panel.show, #omnibox-popup.show, #find-bar.show, #status-pill:not(.hidden), .side-auto #tabs-container, .toast, .permission-overlay.show .permission-modal, .dialog-overlay.show .dialog-modal, .palette:not(.hidden) .palette-box';
    const COVERING = '#onboarding, #lock-screen';
    const MODAL = '.permission-overlay.show, .dialog-overlay.show';
    /* Selama tab belum punya halaman, kerangkanya yang tampil. Dibatasi, supaya dialog masuk milik server tidak tertahan di baliknya. */
    const WAIT_MS = 4000;
    const stillWaiting = (id) => { const { made, committed, since } = document.getElementById(id)?.pufuState || {}; return Boolean(made && !committed && Date.now() - since < WAIT_MS); };
    let lastLayout = '';
    let queued = false;

    function sendLayout() {
        queued = false;
        const scale = devicePixelRatio;
        const px = (value) => Math.round(value * scale);
        const holes = [...document.querySelectorAll(FLOATING)].map((element) => {
            const box = element.getBoundingClientRect();
            const radius = Math.min(parseFloat(getComputedStyle(element).borderRadius) || 0, box.height / 2);
            return [px(box.left), px(box.top), px(box.width), px(box.height), px(radius)];
        }).filter(([, , w, h]) => w > 0 && h > 0);
        // Tab yang sedang menampilkan halaman atau layar Flow (setelan, error, terkunci) tidak digambar.
        document.querySelectorAll('.pane').forEach((pane) => {
            const wait = stillWaiting(pane.dataset.tab);
            pane.classList.toggle('memuat', wait);
            pane.classList.toggle('memuat-beranda', wait && isHome(document.getElementById(pane.dataset.tab).pufuState.url));
        });
        const views = [...document.querySelectorAll('.pane')].filter((pane) => pane.dataset.tab && pane.clientWidth && !tabScreens.has(pane.dataset.tab) && !document.getElementById(pane.dataset.tab)?.page && !pane.classList.contains('memuat')).map((pane) => {
            const box = pane.getBoundingClientRect();
            return { id: pane.dataset.tab, x: px(box.left + pane.clientLeft), y: px(box.top + pane.clientTop), w: px(pane.clientWidth), h: px(pane.clientHeight) };
        });
        const layout = {
            views, holes, hidden: Boolean(document.querySelector(COVERING)), modal: Boolean(document.querySelector(MODAL)),
            wait: Boolean(document.querySelector('.pane.memuat'))
        };
        const text = JSON.stringify(layout);
        if (text !== lastLayout) {
            lastLayout = text;
            call('layout', layout);
        }
        // Tab samping sedang melebar atau menutup: lubangnya ikut tiap bingkai.
        if (document.getElementById('tabs-container').getAnimations().length) queue();
    }
    const queue = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(sendLayout);
    };

    /* ---------------- Tepi jendela tanpa bingkai ---------------- */

    let maximized = false;
    // Jendela yang menempel di atas layar: tepi atasnya milik tab dan tombol jendela, bukan untuk mengubah ukuran.
    const edgeAt = ({ clientX: x, clientY: y }) => maximized ? '' :
        `${y < 5 && screenY > screen.availTop ? 'n' : y > innerHeight - 6 ? 's' : ''}${x < 5 ? 'w' : x > innerWidth - 6 ? 'e' : ''}`;
    addEventListener('mousemove', (event) => { document.documentElement.dataset.edge = edgeAt(event); });
    addEventListener('mousedown', (event) => {
        const edge = event.button === 0 && edgeAt(event);
        if (!edge) return;
        event.preventDefault();
        event.stopPropagation();
        call('window.resize', edge);
    }, true);

    on('window-state-changed')((state) => {
        maximized = state.maximized || state.fullscreen;
        document.body.classList.toggle('no-frame', maximized);
        queue();
    });
    on('html-fullscreen')((enter) => { windowToggleFullscreen(enter); queue(); });
    on('close-requested')(() => window.pufu.window.close());

    // Tulang tab baru: susunannya sama dengan home.html.
    const BONES = `<div class="tulang"><div class="t-pita"><u class="t-jam"></u><u class="t-sapa"></u></div><u class="t-cari"></u><div class="t-situs">${'<div><u></u><u></u></div>'.repeat(7)}</div><div class="t-panel"><div class="t-sering">${'<u></u>'.repeat(5)}</div><div class="t-catatan"><u></u><u></u></div></div><u class="t-pojok"></u></div>`;

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('.kerangka').forEach((box) => box.insertAdjacentHTML('beforeend', BONES));
        new MutationObserver(queue).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'data-tab'] });
        new ResizeObserver(queue).observe(document.getElementById('webview-container'));
        ['resize', 'animationend', 'transitionend'].forEach((name) => addEventListener(name, queue));
        // Klik di halaman web hanya terlihat di sini sebagai hilangnya fokus.
        addEventListener('blur', () => {
            closeMenu();
            closeToolbarMenu();
            toggleDownloadPanel(false);
            closeExtensionPanels();
            document.getElementById('omnibox-popup').classList.remove('show');
        });
    });
})();
