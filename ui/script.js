/* Flow Browser - shell renderer (inti) */

const HOME_PAGE = pufu.config.files.home;

const SEARCH_ENGINES = {
    google: { name: 'Google', template: 'https://www.google.com/search?q=%s' },
    bing: { name: 'Bing', template: 'https://www.bing.com/search?q=%s' },
    duckduckgo: { name: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s' },
    brave: { name: 'Brave', template: 'https://search.brave.com/search?q=%s' },
    ecosia: { name: 'Ecosia', template: 'https://www.ecosia.org/search?q=%s' },
    yahoo: { name: 'Yahoo', template: 'https://search.yahoo.com/search?p=%s' }
};

const MIN_ZOOM_FACTOR = 0.5;
const MAX_ZOOM_FACTOR = 2.5;
const ZOOM_STEP = 0.1;

const INTERNAL_PAGES = {
    'flow://settings': 'settings',
    'flow://pengaturan': 'settings',
    'about:settings': 'settings',
    'flow://history': 'history',
    'flow://riwayat': 'history',
    'about:history': 'history',
    'flow://bookmarks': 'bookmarks',
    'flow://bookmark': 'bookmarks',
    'about:bookmarks': 'bookmarks',
    'flow://downloads': 'downloads',
    'about:downloads': 'downloads',
    'flow://newtab': 'newtab',
    'flow://about': 'about',
    'about:flow': 'about',
    'flow://tentang': 'about',
    'flow://shortcuts': 'shortcuts',
    'flow://pintasan': 'shortcuts',
    'flow://tasks': 'tasks',
    'flow://tugas': 'tasks',
    'flow://profiles': 'profiles',
    'flow://profil': 'profiles',
    'flow://passwords': 'passwords',
    'flow://sandi': 'passwords',
    'flow://extensions': 'extensions',
    'flow://ekstensi': 'extensions',
    'flow://game': 'game',
    'flow://guard': 'guard',
    'flow://kunci': 'guard',
    'flow://setelan': 'settings',
    'flow://unduhan': 'downloads',
    'flow://welcome': 'welcome',
    'flow://sambutan': 'welcome',
    'flow://skrip': 'extensions'
};

const App = {
    config: pufu.config,
    settings: null,
    // Nomor tab tidak boleh sama antar jendela, karena tab bisa pindah.
    tabSeq: pufu.config.win * 100000,
    activeId: null,
    closedTabs: [],
    theme: 'dark',
    adblockCount: 0,
    bookmarkCache: [],
    isPrivate: Boolean(pufu.config.isPrivate),
    isGuest: Boolean(pufu.config.isGuest)
};

// --------------------------------------------------------------------------
// Utilitas
// --------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function isHttp(url) {
    return typeof url === 'string' && /^https?:/i.test(url) && !isHome(url);
}

function isLocalPage(url) {
    return typeof url === 'string' && isHome(url);
}

function isHome(url) {
    return typeof url === 'string' && url.startsWith(HOME_PAGE);
}

function hostOf(url) {
    try {
        return new URL(url).host;
    } catch (error) {
        return '';
    }
}

function originOf(url) {
    try {
        return new URL(url).origin;
    } catch (error) {
        return '';
    }
}

function prettyUrl(url) {
    try {
        const parsed = new URL(url);
        const path = `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}`;
        return `${parsed.host}${path}`;
    } catch (error) {
        return url;
    }
}

function faviconUrlFor(url) {
    const host = hostOf(url);
    if (!host) return '';
    return siteIcon(url);
}

function debounce(fn, wait) {
    let timer = null;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
    };
}

function toast(message, timeout = 3200) {
    const container = $('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), timeout);
}

function resolveInput(value) {
    const text = String(value || '').trim();
    if (!text) return { type: 'none' };

    const lower = text.replace(/^pufutara:\/\//i, 'flow://').toLowerCase().replace(/(?<=\w)\/$/, '');
    if (INTERNAL_PAGES[lower]) return { type: 'internal', page: INTERNAL_PAGES[lower] };
    if (lower.startsWith('flow://')) return { type: 'internal', page: lower };

    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return { type: 'url', url: text };
    if (/^view-source:/i.test(text)) return { type: 'url', url: text };
    if (lower === 'about:blank') return { type: 'url', url: lower };
    const bang = resolveBang(text, App.settings);
    if (bang) return bang.clip !== undefined ? { type: 'clip', url: bang.clip } : { type: 'url', url: bang.url };
    const address = toAddress(text);
    if (address) return { type: 'url', url: address };

    return { type: 'search', query: text };
}

function currentEngine() {
    const own = App.settings?.customBangs?.find(({ key }) => `bang:${key}` === App.settings.searchEngine);
    if (own) return { name: own.name, template: own.url };
    return SEARCH_ENGINES[App.settings?.searchEngine] || SEARCH_ENGINES.google;
}

function searchUrl(query) {
    const engine = currentEngine();
    return engine.template.replace('%s', encodeURIComponent(query));
}

// --------------------------------------------------------------------------
// Tab
// --------------------------------------------------------------------------

function tabElement(id) {
    return $(`btn-${id}`);
}

function tabEntry(id) {
    const element = tabElement(id);
    const webview = $(id);
    if (!element || !webview) return null;
    return { id, element, webview };
}

function allTabIds() {
    return Array.from($('tabs-container').querySelectorAll('.tab')).map((tab) => tab.dataset.tabId);
}

function activeTab() {
    return App.activeId ? tabEntry(App.activeId) : null;
}

function activeWebview() {
    const tab = activeTab();
    return tab ? tab.webview : null;
}

function safeUrl(webview) {
    if (!webview) return '';
    try {
        return webview.getURL() || '';
    } catch (error) {
        return '';
    }
}

function canGoBack(webview) {
    try {
        return Boolean(webview && !isCrashed(webview) && canStep(webview, -1));
    } catch (error) {
        return false;
    }
}

function canGoForward(webview) {
    try {
        return Boolean(webview && !isCrashed(webview) && canStep(webview, 1));
    } catch (error) {
        return false;
    }
}

// Beranda berjalan di webview, jadi mesin pencari dan mode privat dikirim lewat alamat.
function homeUrl(wind) {
    if (App.settings?.homepage && !wind) return App.settings.homepage;
    const engine = currentEngine();
    return `${HOME_PAGE}?${new URLSearchParams({ s: engine.template, p: wind ? '2' : App.isPrivate ? '1' : '0' })}`;
}

function isCrashed(webview) {
    return tabScreens.get(webview?.id)?.kind === 'crash';
}

function loadInto(webview, url) {
    if (!webview) return;
    leavePage(webview);
    if (isCrashed(webview)) {
        replaceTab(webview.id, url);
        return;
    }
    // Kegagalan muat sudah ditangani did-fail-load, jadi penolakan di sini diabaikan.
    webview.loadURL(url === HOME_PAGE ? homeUrl() : url).catch(() => { });
}

function createTab(url = HOME_PAGE, options = {}) {
    const page = options.page || pageOf(url);
    if (page) url = HOME_PAGE;
    const id = options.adopt?.id || `tab-${++App.tabSeq}`;
    const background = Boolean(options.background);
    // Tab yang dibuka dari Tab Angin ikut privat; mesin web juga mewajibkannya untuk jendela yang terhubung.
    const wind = !App.isPrivate && !page && Boolean(options.wind || $(options.opener)?.wind);
    // Login terpisah menurun ke tab yang dibuka dari situ; mesin web juga mewajibkannya.
    const slot = App.isPrivate || wind || page ? 0 : options.slot ?? $(options.opener)?.login ?? 0;
    const pinned = Boolean(options.pinned);

    const element = document.createElement('div');
    element.className = `tab${pinned ? ' pinned' : ''}`;
    element.id = `btn-${id}`;
    element.dataset.tabId = id;
    element.dataset.zoomFactor = '1';
    element.innerHTML = `
        <div class="tab-spinner hidden"></div>
        <img class="favicon" src="assets/logo.svg" alt="">
        <span>Tab baru</span>
        <button type="button" class="tab-audio hidden" draggable="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path class="on" d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"></path><path class="off" d="M23 9l-6 6M17 9l6 6"></path></svg></button>
        <button class="close-tab" draggable="false" title="Tutup tab">&#215;</button>
    `;

    const webview = createWebview(id, url === HOME_PAGE ? homeUrl(wind) : url, options.lazy || Boolean(options.adopt || page), { opened: options.opened, private: wind, slot });
    webview.login = slot;
    if (options.title) element.querySelector('span').textContent = element.title = options.title;
    if (options.lazy && isHttp(url)) element.querySelector('.favicon').src = faviconUrlFor(url);
    if (options.group) element.dataset.group = options.group;
    webview.className = 'webview';
    webview.dataset.zoomFactor = '1';

    // Interaksi tab
    element.addEventListener('click', (event) => {
        if (event.target.closest('.close-tab')) return;
        // Membisukan tab lain tidak perlu berpindah ke tab itu.
        if (event.target.closest('.tab-audio')) { toggleMuteTab(id); return; }
        switchTab(id);
    });
    element.addEventListener('auxclick', (event) => {
        if (event.button === 1) {
            event.preventDefault();
            closeTab(id);
        }
    });
    element.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        const entry = tabEntry(id);
        if (!entry) return;
        pufu.page.contextMenu({
            kind: 'tab',
            tab: {
                id,
                pinned: entry.element.classList.contains('pinned'),
                muted: Boolean(entry.webview.isAudioMuted && entry.webview.isAudioMuted())
            }
        });
    });
    element.querySelector('.close-tab').addEventListener('click', (event) => {
        event.stopPropagation();
        closeTab(id);
    });

    attachTabDragHandlers(element);

    const current = tabElement(App.activeId);
    if (options.opener && tabElement(options.opener)) placeBeside(element, options.opener);
    else if (App.settings?.newTabPlace === 'sebelah' && current && !options.lazy && !current.classList.contains('pinned')) current.after(element);
    else $('tabs-container').appendChild(element);
    $('webview-container').appendChild(webview);

    attachWebviewEvents(id, webview, element);
    if (wind) startWind(id, webview, element);
    if (slot) element.querySelector('.close-tab').before(Object.assign(document.createElement('b'), { className: 'login-ke', ariaLabel: loginNote(slot), textContent: loginMark(slot), title: loginNote(slot), style: `background: var(--login-${slot}, #404040)` }));
    // Tab yang dibuka dari tab agen tetap milik agen.
    webview.agent = Boolean(options.agent || $(options.opener)?.agent);
    if (page) { webview.trail = { pages: [page], at: 0, own: true }; setPage(webview, page); }

    if (!options.lazy) { arrangeTabs(); moveIn(element); }
    if (!background) switchTab(id);
    else scheduleSessionSave();

    return id;
}

function attachWebviewEvents(id, webview, element) {
    const titleEl = element.querySelector('span');
    const faviconEl = element.querySelector('.favicon');
    const spinnerEl = element.querySelector('.tab-spinner');

    faviconEl.addEventListener('error', () => {
        if (!faviconEl.src.endsWith('assets/logo.svg')) faviconEl.src = 'assets/logo.svg';
    });

    const setLoading = (loading) => {
        spinnerEl.classList.toggle('hidden', !loading);
        faviconEl.classList.toggle('hidden', loading);
    };

    webview.addEventListener('ipc-message', (event) => {
        if (event.channel === 'open-profiles' && webview.getURL().startsWith(HOME_PAGE)) toggleProfilePanel();
    });

    webview.addEventListener('dom-ready', () => {
        sendProfileToHome(webview);
        if (id === App.activeId && isHome(safeUrl(webview))) focusHome(webview);
        try {
            webview.dataset.webContentsId = String(webview.getWebContentsId());
        } catch (error) { }
        applySavedZoom(webview);
        resumeTranslating(webview);
    });

    // Ctrl+gulir dan cubitan touchpad: mesin web sudah mengubah ukurannya, di sini tinggal diingat untuk situs itu.
    webview.addEventListener('zoom', ({ factor }) => {
        if (id === App.activeId && !webview.page && Math.abs(factor - currentZoom()) > 0.006) applyZoom(factor);
    });

    webview.addEventListener('did-start-loading', () => {
        delete webview.dataset.gated;
        setLoading(true);
        webview.dataset.loading = 'true';
        if (id === App.activeId) startLoadingBar();
        element.dataset.loading = 'true';
    });

    webview.addEventListener('did-stop-loading', () => {
        setLoading(false);
        webview.dataset.loading = 'false';
        element.dataset.loading = 'false';
        if (id === App.activeId) finishLoadingBar();
        updateChrome();
    });

    webview.addEventListener('page-title-updated', (event) => {
        const url = safeUrl(webview);
        const label = isHome(url) ? 'Beranda' : event.title;
        if (webview.page) { webview.web.title = label || 'Tanpa judul'; return; }
        titleEl.textContent = label || 'Tanpa judul';
        element.title = isHttp(url) ? `${label}\n${prettyUrl(url)}` : label || '';
        const tab = tabEntry(id);
        if (tab) tab.title = label;
        scheduleSessionSave();
    });

    webview.addEventListener('page-favicon-updated', (event) => {
        if (webview.page) { if (event.favicons?.length) webview.web.icon = event.favicons[0]; return; }
        if (event.favicons && event.favicons.length > 0) {
            faviconEl.src = event.favicons[0];
            faviconEl.classList.remove('hidden');
        }
    });

    webview.addEventListener('did-navigate', (event) => {
        delete webview.dataset.password;
        // Webnya pindah sendiri: halaman yang tadi ditinggal ke belakang tidak lagi ada di depannya.
        if (!webview.page && webview.trail && !webview.trail.own) webview.trail.pages = [];
        clearTabScreen(id);
        onNavigated(id, event.url, webview);
    });

    webview.addEventListener('did-navigate-in-page', (event) => {
        if (!event.isMainFrame) return;
        onNavigated(id, event.url, webview);
    });

    webview.addEventListener('did-finish-load', () => {
        const url = safeUrl(webview);
        if (id === App.activeId) updateOmnibox(url);
        updateNavButtons();
        if (!webview.wind) recordVisit(url, element.querySelector('span').textContent);
        applySavedZoom(webview);
        if (id === App.activeId) updateSecurityIndicator(url);
    });

    webview.addEventListener('did-fail-load', (event) => {
        const { errorCode, validatedURL, isMainFrame } = event;
        // -3 berarti navigasi dibatalkan, misalnya karena pengguna menekan stop.
        if (!isMainFrame || errorCode === -3 || webview.dataset.gated) return;
        if (typeof validatedURL !== 'string' || validatedURL.startsWith('file://')) return;
        setTabScreen(id, {
            kind: screenKindFor(errorCode),
            url: validatedURL,
            detail: `${event.errorDescription || 'Error'} (${errorCode})`
        });
    });

    webview.addEventListener('context-menu', (event) => {
        const params = event.params || {};
        pufu.page.contextMenu({
            kind: 'page',
            webContentsId: Number(webview.dataset.webContentsId || 0),
            params: {
                linkURL: params.linkURL || '',
                linkText: params.linkText || '',
                srcURL: params.srcURL || '',
                mediaType: params.mediaType || '',
                selectionText: params.selectionText || '',
                isEditable: Boolean(params.isEditable),
                editFlags: params.editFlags || {},
                pageURL: params.pageURL || '',
                x: params.x || 0,
                y: params.y || 0,
                canGoBack: canGoBack(webview),
                canGoForward: canGoForward(webview)
            }
        });
    });

    webview.addEventListener('update-target-url', (event) => {
        const pill = $('status-pill');
        if (event.url && id === App.activeId) {
            pill.textContent = event.url;
            pill.classList.remove('hidden');
        } else {
            pill.classList.add('hidden');
        }
    });

    webview.addEventListener('found-in-page', (event) => {
        if (id !== App.activeId) return;
        onFindResult(event.result);
    });

    webview.addEventListener('enter-html-full-screen', () => {
        if (id === App.activeId) windowToggleFullscreen(true);
    });
    webview.addEventListener('leave-html-full-screen', () => {
        if (id === App.activeId) windowToggleFullscreen(false);
    });

    webview.addEventListener('audio', ({ playing }) => {
        webview.pufuState.playing = playing;
        paintTabAudio(id);
    });

    webview.addEventListener('render-process-gone', () => {
        setTabScreen(id, { kind: 'crash', url: safeUrl(webview), detail: '' });
    });

    webview.addEventListener('window-close', () => closeTab(id, { silent: true }));
}

/** Beri fokus ke kotak pencarian beranda, kecuali pengguna sedang mengetik di tempat lain. */
function focusHome(webview) {
    if (document.activeElement.closest('input, textarea, select') || activePage || isDialogOpen() || $('onboarding')) return;
    webview.send('focus');
}

function onNavigated(id, url, webview) {
    const element = tabElement(id);
    if (!element) return;

    const image = isHome(url) ? 'assets/logo.svg' : (faviconUrlFor(url) || 'assets/logo.svg');
    if (webview.page) { webview.web = { title: isHome(url) ? 'Beranda' : webview.web.title, icon: image }; return; }
    element.querySelector('.favicon').src = image;

    if (id === App.activeId) {
        updateOmnibox(url);
        updateSecurityIndicator(url);
        updateBookmarkStar(url);
        updateClipButton(url);
        updateTranslateButton();
        tellSide();
    }

    updateNavButtons();
    scheduleSessionSave();

    if (isHome(url)) element.querySelector('span').textContent = 'Beranda';
}

function switchTab(id) {
    const target = tabEntry(id);
    if (!target) return;

    // Kembali ke halaman asal hanya kalau tabnya langsung ditutup, bukan setelah berpindah-pindah.
    if (id !== App.activeId) delete tabElement(App.activeId)?.dataset.opener;
    keepScroll();
    document.querySelectorAll('.tab, webview').forEach((el) => el.classList.remove('active'));
    target.element.classList.add('active');
    target.webview.classList.add('active');
    App.activeId = id;
    if (!target.webview.page) target.webview.wake();
    const group = tabGroups.get(target.element.dataset.group);
    if (group?.folded) { group.folded = false; arrangeTabs(); }
    target.element.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    closeToolbarMenu();
    toggleDownloadPanel(false);
    closeFindBar();

    syncPanes();
    renderTabScreen();
    showPage();
    refreshBar();
    if (isHome(currentUrl()) && target.webview.dataset.loading === 'false') focusHome(target.webview);

    const loading = target.element.dataset.loading === 'true';
    if (loading) startLoadingBar();
    else finishLoadingBar();

    scheduleSessionSave();
}

/** Alamat dan tombol di bilah atas mengikuti yang tampil di tab aktif. */
function refreshBar() {
    const url = currentUrl();
    updateOmnibox(url);
    updateSecurityIndicator(url);
    updateBookmarkStar(url);
    updateClipButton(url);
    updateTranslateButton();
    updateNavButtons();
    updateZoomLabel();
    paintLogins();
    tellSide();
}

function closeTab(id, options = {}) {
    const target = tabEntry(id);
    if (!target) return;

    if (!options.silent && !target.webview.wind) {
        const url = safeUrl(target.webview);
        if (isHttp(url) || INTERNAL_PAGES[url]) {
            App.closedTabs.push({ url, title: target.element.querySelector('span').textContent, index: allTabIds().indexOf(id), pinned: target.element.classList.contains('pinned'), group: target.element.dataset.group, slot: target.webview.login });
            if (App.closedTabs.length > 50) App.closedTabs.shift();
        }
    }

    const ids = allTabIds();
    const index = ids.indexOf(id);
    const wasActive = id === App.activeId;

    const partner = leaveSplit(id);
    tabScreens.delete(id);
    const { opener } = target.element.dataset;
    target.element.remove();
    target.webview.remove();
    arrangeTabs();

    if (wasActive) {
        const remaining = allTabIds();
        if (remaining.length === 0) {
            createTab();
            return;
        }
        // Seperti browser lain: saudara di sebelahnya dulu, lalu halaman asalnya, lalu tetangga terdekat yang tampil.
        const sibling = opener && tabElement(remaining[index])?.dataset.opener === opener;
        const shown = visibleTabIds();
        const near = remaining.slice(index).find((other) => shown.includes(other)) || shown.at(-1) || remaining[Math.min(index, remaining.length - 1)];
        switchTab(partner || (!sibling && tabElement(opener) ? opener : near));
    } else {
        syncPanes();
        updateNavButtons();
    }

    scheduleSessionSave();
}

function reopenClosedTab(at = App.closedTabs.length - 1) {
    const [entry] = App.closedTabs.splice(at, 1);
    if (!entry) {
        toast('Tidak ada tab yang bisa dibuka kembali.');
        return;
    }
    const next = tabElement(allTabIds()[entry.index]);
    const id = createTab(entry.url, { background: true, pinned: entry.pinned, group: entry.group, title: entry.title, slot: entry.slot });
    if (next) next.before(tabElement(id));
    arrangeTabs();
    switchTab(id);
}

function duplicateTab(id) {
    const target = tabEntry(id);
    if (!target) return;
    createTab(safeUrl(target.webview) || HOME_PAGE, { opener: id });
}

/** Login terpisah dalam satu profil: tiap nomor punya cookie sendiri. 0 = login utama. */
const LOGINS = [0, 2, 3];
/** Akun (profil) lain yang loginnya bisa dipakai di tab ini: nomor loginnya adalah id akunnya. Diisi refreshProfileButton. */
let accounts = [];
const isAccount = (slot) => typeof slot === 'string' && /^(default|[0-9a-f]{12})$/.test(slot);
const accountOf = (slot) => accounts.find((item) => item.id === slot) || { name: 'Akun lain', color: 0 };
const allLogins = () => [...LOGINS, ...accounts.map((item) => item.id)];
const otherLogins = (webview) => (canSwitchLogin(webview) ? allLogins().filter((slot) => slot !== webview.login) : []);
const loginName = (slot) => (isAccount(slot) ? `Buka dengan akun ${accountOf(slot).name}` : slot ? `Buka dengan login ke-${slot}` : 'Buka dengan login utama');
const loginNote = (slot) => (isAccount(slot) ? `Memakai login akun ${accountOf(slot).name}` : `Login ke-${slot}, terpisah dari tab lain`);
const loginMark = (slot) => (isAccount(slot) ? Array.from(accountOf(slot).name)[0].toUpperCase() : slot);
const canSwitchLogin = (webview) => Boolean(webview && !App.isPrivate && !webview.wind && !webview.page);

function openLogin(id, slot) {
    const webview = $(id);
    if (!canSwitchLogin(webview)) { toast('Buka dulu situsnya di tab biasa.'); return; }
    createTab(tabScreens.get(id)?.url || safeUrl(webview) || HOME_PAGE, { opener: id, slot });
}

function togglePinTab(id) {
    const target = tabEntry(id);
    if (!target) return;
    target.element.classList.toggle('pinned');
    arrangeTabs();
    syncWebviewOrder();
    scheduleSessionSave();
    closeToolbarMenu();
}

/** Ikon suara: tampil saat tab bersuara atau dibisukan. */
function paintTabAudio(id) {
    const { element, webview } = tabEntry(id) || {};
    if (!element) return;
    const { muted, playing } = webview.pufuState;
    const button = element.querySelector('.tab-audio');
    button.classList.toggle('hidden', !muted && !playing);
    button.classList.toggle('muted', muted);
    button.title = muted ? 'Bunyikan tab' : 'Bisukan tab';
    button.setAttribute('aria-label', button.title);
}

function toggleMuteTab(id) {
    const target = tabEntry(id);
    if (!target) return;
    try {
        const next = !target.webview.isAudioMuted();
        target.webview.setAudioMuted(next);
        paintTabAudio(id);
        toast(next ? 'Tab dibisukan.' : 'Suara tab diaktifkan.');
    } catch (error) { }
}

function closeOtherTabs(id) {
    closeTabs(allTabIds().filter((other) => other !== id && !isPinned(tabElement(other))), id);
}

function closeTabsToLeft(id) {
    const ids = allTabIds();
    closeTabs(ids.slice(0, ids.indexOf(id)).filter((other) => !isPinned(tabElement(other))), id);
}

function closeTabsToRight(id) {
    const ids = allTabIds();
    const index = ids.indexOf(id);
    closeTabs(ids.slice(index + 1).filter((other) => !isPinned(tabElement(other))), id);
}

function cycleTab(direction) {
    const ids = visibleTabIds();
    if (ids.length < 2) return;
    const index = ids.indexOf(App.activeId);
    const next = (index + direction + ids.length) % ids.length;
    switchTab(ids[next]);
}

function selectTabByIndex(index) {
    const ids = visibleTabIds();
    if (index >= ids.length) {
        switchTab(ids[ids.length - 1]);
        return;
    }
    if (ids[index]) switchTab(ids[index]);
}

// --------------------------------------------------------------------------
// Drag & drop tab
// --------------------------------------------------------------------------

function syncWebviewOrder() {
    const container = $('webview-container');
    allTabIds().forEach((id) => {
        const webview = $(id);
        if (webview) container.appendChild(webview);
    });
}

function dragAfterElement(container, { clientX, clientY }) {
    const side = document.body.classList.contains('side-tabs');
    const tabs = [...container.querySelectorAll('.tab:not(.dragging, .folded), .tab-group')];
    return tabs.reduce((closest, tab) => {
        const box = tab.getBoundingClientRect();
        const offset = side ? clientY - box.top - box.height / 2 : (clientX - box.left - box.width / 2) * (RTL ? -1 : 1);
        if (offset < 0 && offset > closest.offset) return { offset, element: tab };
        return closest;
    }, { offset: Number.NEGATIVE_INFINITY, element: null }).element;
}

function attachTabDragHandlers(tab) {
    tab.draggable = true;

    tab.addEventListener('dragstart', (event) => {
        if (event.target.closest('.close-tab')) {
            event.preventDefault();
            return;
        }
        tab.classList.add('dragging');
        pufu.window.dragStart();
        setTimeout(() => tab.classList.add('dragging-ghost'), 0);
    });

    tab.addEventListener('dragend', (event) => {
        tab.classList.remove('dragging', 'dragging-ghost');
        settleTab(tab);
        syncWebviewOrder();
        scheduleSessionSave();
        const box = $(document.body.classList.contains('side-tabs') ? 'tabs-container' : 'title-bar').getBoundingClientRect();
        const near = event.clientX > box.left - 40 && event.clientX < box.right + 40 && event.clientY > box.top - 40 && event.clientY < box.bottom + 40;
        if (!near) detachTab(tab.dataset.tabId, 'lepas');
    });
}

function initTabDragContainer() {
    const container = $('tabs-container');
    container.addEventListener('dragover', (event) => {
        event.preventDefault();
        const dragging = container.querySelector('.tab.dragging');
        if (!dragging) return;
        if (dragging.classList.contains('pinned')) return;
        const after = dragAfterElement(container, event);
        if (!after) container.appendChild(dragging);
        else container.insertBefore(dragging, after);
    });
}

// --------------------------------------------------------------------------
// Navigasi
// --------------------------------------------------------------------------

function navigateWebview(webview, input, options = {}) {
    if (!webview) return;

    const resolved = resolveInput(input);
    if (resolved.type === 'internal') {
        openPageView(resolved.page, true);
        return;
    }
    if (resolved.type === 'clip') {
        openClipPanel(resolved.url || safeUrl(webview));
        return;
    }
    if (resolved.type === 'url') {
        loadInto(webview, resolved.url);
        return;
    }
    if (resolved.type === 'search') {
        loadInto(webview, searchUrl(resolved.query));
        return;
    }

    if (options.fallbackHome) loadInto(webview, HOME_PAGE);
}

function navigateActive(input) {
    const webview = activeWebview();
    if (!webview) return;
    navigateWebview(webview, input);
}

function goBack() {
    const webview = activeWebview();
    if (canGoBack(webview)) stepTab(webview, -1);
}

function goForward() {
    const webview = activeWebview();
    if (canGoForward(webview)) stepTab(webview, 1);
}

function reloadActive(hard = false) {
    const webview = activeWebview();
    if (!webview) return;
    if (webview.page) { showPage(); return; }
    if (isCrashed(webview)) {
        replaceTab(webview.id, tabScreens.get(webview.id).url);
        return;
    }
    try {
        if (hard) webview.reloadIgnoringCache();
        else webview.reload();
    } catch (error) { }
}

function stopLoading() {
    const webview = activeWebview();
    if (!webview) return;
    try {
        webview.stop();
    } catch (error) { }
    finishLoadingBar();
}

function goHome() {
    const webview = activeWebview();
    if (!webview) return;
    loadInto(webview, HOME_PAGE);
}

function openUrl(url, options = {}) {
    if (options.private) {
        pufu.window.createNew({ private: true, url });
        return;
    }
    if (options.active === false) {
        createTab(url, { background: true, opener: App.activeId });
        return;
    }
    const webview = activeWebview();
    const current = safeUrl(webview);
    if (webview && (isLocalPage(current) || !current)) {
        loadInto(webview, url);
        return;
    }
    createTab(url);
}

// --------------------------------------------------------------------------
// Omnibox
// --------------------------------------------------------------------------

let omniItems = [];
let omniIndex = -1;
let omniTyped = ''; // yang benar-benar diketik, sebelum dilengkapi atau diganti saran
let omniFill = null; // { host, url } yang dilengkapi otomatis
let omniGrowing = false;

function updateOmnibox(url) {
    const input = $('url-input');
    if (document.activeElement === input) return;
    input.value = isLocalPage(url) || !url ? '' : url;
    renderAddress();
}

let omniFound = {};
let omniTimer = 0;

function renderOmniboxSuggestions() {
    const text = omniTyped.trim();
    clearTimeout(omniTimer);
    completeOmnibox();
    showOmnibox();
    if (!text || text.includes('!')) return;
    pufu.history.suggest(text).then((local) => updateOmniFound(text, { local }));
    if (App.isPrivate || App.settings.searchSuggest === false || toAddress(text)) { omniFound.web = []; return; }
    // Saran internet menunggu ketikan berhenti sebentar, supaya tidak satu permintaan per huruf.
    omniTimer = setTimeout(() => pufu.history.suggestWeb(text).then((web) => updateOmniFound(text, { web })), 90);
}

function updateOmniFound(text, part) {
    if (omniTyped.trim() !== text || document.activeElement !== $('url-input')) return;
    Object.assign(omniFound, part);
    // Sedang memilih dengan panah: daftarnya tidak boleh bergeser di bawah pilihan.
    if (omniIndex >= 0) return;
    if (part.local) completeOmnibox();
    showOmnibox();
}

/** Lengkapi nama situs di tempatnya. Bagian tambahannya terblok, jadi ketikan berikutnya atau Backspace menghapusnya. */
function completeOmnibox() {
    const input = $('url-input');
    if (omniFill || !omniGrowing || App.settings.autofill === false || input.value !== omniTyped || input.selectionEnd !== omniTyped.length) return;
    omniFill = completeHost(omniTyped, omniFound.local);
    if (!omniFill) return;
    input.value = omniTyped + omniFill.host.slice(omniTyped.length);
    input.setSelectionRange(omniTyped.length, input.value.length);
}

function showOmnibox() {
    const popup = $('omnibox-popup');
    const tabs = App.settings.suggestTabs === false ? [] : allTabIds().filter((id) => id !== App.activeId).map((id) => ({ id, url: safeUrl($(id)), title: tabElement(id).querySelector('span').textContent })).filter((tab) => isHttp(tab.url));
    omniItems = buildSuggestions(omniTyped, { ...omniFound, tabs, fill: omniFill }, { settings: App.settings, engine: currentEngine().name, resolve: resolveInput });
    omniIndex = Math.min(omniIndex, omniItems.length - 1);
    popup.classList.toggle('show', omniItems.length > 0);
    const box = document.querySelector('.search-wrapper').getBoundingClientRect();
    Object.assign(popup.style, { left: `${box.left}px`, width: `${box.width}px`, top: `${box.bottom + 5}px` });
    renderSuggestions(popup, omniItems, omniIndex, selectOmniItem, { edit: editOmniItem, remove: forgetOmniItem });
}

/** Taruh saran di kotak alamat supaya bisa diubah dulu sebelum dibuka. */
function editOmniItem(item) {
    const input = $('url-input');
    input.value = omniTyped = suggestionText(item);
    omniIndex = -1;
    omniFill = null;
    omniGrowing = false;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    renderOmniboxSuggestions();
}

function forgetOmniItem(item) {
    pufu.history.removeUrl(item.url);
    omniFound.local = omniFound.local.filter((site) => site.url !== item.url);
    omniIndex = -1;
    omniFill = null;
    omniGrowing = false;
    $('url-input').value = omniTyped;
    showOmnibox();
}

function selectOmniItem(item, newTab = false) {
    const input = $('url-input');
    if (item.kind === 'fill') { editOmniItem(item); return; }
    $('omnibox-popup').classList.remove('show');
    input.value = '';
    input.blur();
    if (newTab && item.kind !== 'tab') createTab();
    if (item.kind === 'tab') switchTab(item.id);
    else if (item.page) openPageView(item.page, true);
    else if (item.bang) navigateActive(item.bang.clip !== undefined ? `!unduh ${item.bang.clip}` : item.bang.url);
    else if (item.kind === 'search') loadInto(activeWebview(), searchUrl(item.title));
    else navigateActive(item.url);
}

function moveOmniSelection(direction) {
    if (!$('omnibox-popup').classList.contains('show') || omniItems.length === 0) return;
    // Satu langkah di luar daftar kembali ke ketikan semula.
    omniIndex = (omniIndex + 1 + direction + omniItems.length + 1) % (omniItems.length + 1) - 1;
    omniFill = null;
    $('url-input').value = omniIndex < 0 ? omniTyped : suggestionText(omniItems[omniIndex]) || omniTyped;
    renderSuggestions($('omnibox-popup'), omniItems, omniIndex, selectOmniItem, { edit: editOmniItem, remove: forgetOmniItem });
}

// --------------------------------------------------------------------------
// Toolbar state
// --------------------------------------------------------------------------

/** Isi papan klip langsung dibuka: alamat menuju situsnya, kata lain dicari. */
async function pasteAndGo() {
    const text = (await pufu.tools.clipboard()).replace(/\s+/g, ' ').trim();
    if (!text) return toast('Papan klip kosong.');
    $('omnibox-popup').classList.remove('show');
    $('url-input').blur();
    navigateActive(text);
}

function updateNavButtons() {
    const webview = activeWebview();
    $('back-btn').disabled = !canGoBack(webview);
    $('forward-btn').disabled = !canGoForward(webview);
}

function updateTranslateButton(webview = activeWebview()) {
    if (webview !== activeWebview()) return;
    const button = $('translate-btn');
    const on = Boolean(webview?.translated);
    button.classList.toggle('hidden', !isHttp(currentUrl()) || tabScreens.has(App.activeId));
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Tampilkan teks asli (Alt+T)' : 'Terjemahkan halaman ini (Alt+T)';
}

function updateChrome() {
    updateNavButtons();
    updateZoomLabel();
}

function setReloadIcon(loading) {
    $('reload-icon').classList.toggle('hidden', loading);
    $('stop-icon').classList.toggle('hidden', !loading);
}

let loadingTimer = null;

function startLoadingBar() {
    const bar = $('loading-bar');
    const webview = activeWebview();
    setReloadIcon(webview ? webview.dataset.loading === 'true' : true);
    bar.style.opacity = '1';
    bar.style.width = '12%';
    clearInterval(loadingTimer);
    let progress = 12;
    loadingTimer = setInterval(() => {
        progress += Math.max(1, (90 - progress) * 0.12);
        if (progress >= 90) progress = 90;
        bar.style.width = `${progress}%`;
    }, 220);
}

function finishLoadingBar() {
    const bar = $('loading-bar');
    clearInterval(loadingTimer);
    setReloadIcon(false);
    bar.style.width = '100%';
    setTimeout(() => {
        bar.style.opacity = '0';
        bar.style.width = '0';
    }, 250);
}

// --------------------------------------------------------------------------
// Zoom
// --------------------------------------------------------------------------

function currentZoom() {
    const tab = activeTab();
    if (tab?.webview.page) return App.settings.zoomLevels?.pufutara || 1;
    return tab ? Number(tab.webview.dataset.zoomFactor || '1') : 1;
}

function updateZoomLabel() {
    const label = $('zoom-reset-btn');
    if (label) label.textContent = `${Math.round(currentZoom() * 100)}%`;
}

function applyZoom(factor) {
    const tab = activeTab();
    if (!tab) return;
    const next = clamp(Number(factor.toFixed(2)), MIN_ZOOM_FACTOR, MAX_ZOOM_FACTOR);
    if (tab.webview.page) {
        App.settings.zoomLevels = { ...App.settings.zoomLevels, pufutara: next };
        $('page-view-body').style.zoom = next;
        saveSettings();
        updateZoomLabel();
        return;
    }
    tab.webview.dataset.zoomFactor = String(next);

    try {
        tab.webview.setZoomFactor(next);
    } catch (error) { }

    const origin = originOf(safeUrl(tab.webview));
    if (origin) {
        const levels = Object.assign({}, App.settings.zoomLevels || {});
        levels[origin] = next;
        App.settings.zoomLevels = levels;
        saveSettings();
    }

    updateZoomLabel();
}

function applySavedZoom(webview) {
    if (!App.settings) return;
    const origin = originOf(safeUrl(webview));
    const levels = App.settings.zoomLevels || {};
    const stored = (origin && levels[origin]) || levels['*'] || App.settings.defaultZoom || 1;
    webview.dataset.zoomFactor = String(stored);
    try {
        webview.setZoomFactor(Number(stored));
    } catch (error) { }
    if (webview.id === App.activeId) updateZoomLabel();
}

function zoomBy(delta) {
    applyZoom(currentZoom() + delta);
}

function zoomReset() {
    applyZoom(App.settings?.defaultZoom || 1);
}

// --------------------------------------------------------------------------
// Tema
// --------------------------------------------------------------------------

function applyTheme(theme, options = {}) {
    const isDark = App.isPrivate || (theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : theme !== 'light');
    App.theme = isDark ? 'dark' : 'light';
    document.body.classList.toggle('dark-theme', isDark);
    pufu.theme.set(theme);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    if (options.persist && App.settings) {
        App.settings.theme = theme;
        saveSettings();
    }
    applyLook();
    updateZoomLabel();
}

function toggleTheme() {
    applyTheme(App.theme === 'dark' ? 'light' : 'dark', { persist: true });
}

// --------------------------------------------------------------------------
// Bookmark
// --------------------------------------------------------------------------

async function refreshBookmarks() {
    App.bookmarkCache = await pufu.bookmarks.list();
    renderBookmarkBar();
    updateBookmarkStar(safeUrl(activeWebview()));
    return App.bookmarkCache;
}

function setBookmarkBarVisible(visible) {
    if (!App.settings) return;
    App.settings.bookmarkBarVisible = Boolean(visible);
    saveSettings();
    $('bookmark-bar').classList.toggle('show', App.settings.bookmarkBarVisible);
}

function updateBookmarkStar(url) {
    const star = $('bookmark-star-btn');
    const known = isHttp(url) && App.bookmarkCache.some((bookmark) => bookmark.url === url);
    star.classList.toggle('active', known);
    star.title = known ? 'Hapus bookmark (Ctrl+D)' : 'Bookmark halaman ini (Ctrl+D)';
}

async function toggleBookmark() {
    const webview = activeWebview();
    const url = safeUrl(webview);
    if (!isHttp(url)) {
        toast('Halaman ini tidak bisa di-bookmark.');
        return;
    }

    const tab = activeTab();
    const title = tab ? tab.element.querySelector('span').textContent : url;
    const already = App.bookmarkCache.some((bookmark) => bookmark.url === url);

    if (already) {
        await pufu.bookmarks.removeByUrl(url);
        toast('Bookmark dihapus.');
    } else {
        await pufu.bookmarks.add({ url, title });
        toast('Bookmark ditambahkan.');
    }

    await refreshBookmarks();
}

// --------------------------------------------------------------------------
// Riwayat & sesi
// --------------------------------------------------------------------------

function recordVisit(url, title) {
    if (App.isPrivate) return;
    if (!isHttp(url)) return;
    pufu.history.add({ url, title: title || url });
}

// Tab sesi lalu yang belum dijawab pengguna. Ikut disimpan supaya tidak hilang kalau jendela ditutup dulu.
let pendingTabs = [];

function saveTabs() {
    // Sebelum pengaturan siap (misalnya masih terkunci) belum ada tab, dan daftar lama tidak boleh tertimpa.
    if (App.isPrivate || !App.settings) return;
    const tabs = allTabIds()
        .map((id) => {
            const entry = tabEntry(id);
            if (!entry || entry.webview.wind) return null;
            // Halaman yang isinya bergantung pada situs di baliknya (mode baca) disimpan sebagai situs itu.
            const { page, web, pufuState } = entry.webview;
            const own = !page || INTERNAL_PAGES[pageAddress(page)];
            return {
                url: own ? safeUrl(entry.webview) : pufuState.url,
                title: own ? entry.element.querySelector('span').textContent : web.title,
                pinned: entry.element.classList.contains('pinned'),
                active: id === App.activeId,
                slot: entry.webview.login,
                agent: entry.webview.agent,
                group: tabGroups.get(entry.element.dataset.group)
            };
        })
        .filter(Boolean);
    pufu.session.save([...pendingTabs, ...tabs]);
}

const scheduleSessionSave = debounce(saveTabs, 700);

function offerRestore(tabs) {
    pendingTabs = tabs;
    const answered = (run) => () => { pendingTabs = []; run?.(); scheduleSessionSave(); offerDefaultBrowser(); };
    askCard(`Kembalikan ${tabs.length} tab sebelumnya?`, tabs.slice(0, 3).map((tab) => tab.title || tab.url).join(', ') + (tabs.length > 3 ? `, dan ${tabs.length - 3} lainnya` : ''), [
        ['Tidak', answered()],
        ['Kembalikan', answered(() => {
            const before = allTabIds();
            const onlyHome = before.length === 1 && isHome(safeUrl($(before[0])));
            const last = restoreTabs(tabs);
            switchTab(last);
            if (onlyHome) closeTab(before[0]);
        })]
    ]);
}

/** Kartu pertanyaan di pojok. `answers` = [[tulisan, tindakan]], yang terakhir ditonjolkan. */
function askCard(heading, text, answers) {
    const card = document.createElement('div');
    card.className = 'toast restore';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', heading);

    const title = document.createElement('strong');
    title.textContent = heading;
    const list = document.createElement('p');
    list.textContent = text;
    const actions = document.createElement('div');
    actions.append(...answers.map(([label, onClick], index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `permission-btn ${index === answers.length - 1 ? 'primary' : 'secondary'}`;
        button.textContent = label;
        button.addEventListener('click', () => {
            card.remove();
            onClick();
        });
        return button;
    }));
    card.append(title, list, actions);
    $('toast-container').prepend(card);
    return card;
}

async function saveSettings() {
    if (!App.settings) return;
    await pufu.settings.set(App.settings);
}

// --------------------------------------------------------------------------
// Perintah (dipakai toolbar, menu, dan shortcut)
// --------------------------------------------------------------------------

function handleCommand(command) {
    // Halaman di balik layar kunci situs tidak boleh dicetak, disimpan, atau dibaca lewat jalan lain.
    if (['print', 'save-page', 'pip', 'devtools', 'view-source', 'find', 'reader', 'screenshot'].includes(command) && GUARD_SCREENS.includes(tabScreens.get(App.activeId)?.kind)) return;
    if (activePage && ['print', 'save-page', 'pip', 'devtools', 'view-source', 'reader', 'screenshot', 'translate'].includes(command)) { toast('Ini hanya untuk halaman web.'); return; }
    if (activePage && command === 'find') {
        const search = $('page-view-body').querySelector('input[type="search"]');
        if (search) search.focus(); else toast('Halaman ini tidak punya pencarian.');
        return;
    }
    switch (command) {
        case 'new-tab': createTab(); break;
        case 'tab-list': openTabList(); break;
        case 'wind-tab': openWind(); break;
        case 'other-login': openLogin(App.activeId, activeWebview()?.login ? 0 : 2); break;
        case 'close-twins': closeTwins(); break;
        case 'group-sites': groupBySite(); break;
        case 'split': toggleSplit(); break;
        case 'tools':
            if ($('tools-panel').classList.contains('hidden')) { openToolsPanel(); $('tools-panel').querySelector('.tool-grid button:enabled').focus(); } else closeExtensionPanels();
            break;
        case 'translate': translatePage(); break;
        case 'free-memory': freeMemory(); break;
        case 'qr': openQrPanel(isHttp(currentUrl()) ? cleanLink(currentUrl()) : ''); break;
        case 'pick-video': startVideoPicker(); break;
        case 'copy-clean': copyCleanLink(); break;
        case 'detach': detachTab(App.activeId, 'baru'); break;
        case 'return': detachTab(App.activeId, 'utama'); break;
        case 'clip': openClipPanel(safeUrl(activeWebview())); break;
        case 'new-window': pufu.window.createNew(); break;
        case 'new-private-window': pufu.window.createNew({ private: true }); break;
        case 'guest': pufu.profiles.open('guest'); break;
        case 'restart-update': restartForUpdate(); break;
        case 'reopen-tab': reopenClosedTab(); break;
        case 'close-tab':
            if (App.activeId) closeTab(App.activeId);
            break;
        case 'next-tab': cycleTab(1); break;
        case 'prev-tab': cycleTab(-1); break;
        case 'focus-omnibox': focusOmnibox(); break;
        case 'reload': reloadActive(false); break;
        case 'hard-reload': reloadActive(true); break;
        case 'stop': stopLoading(); break;
        case 'back': goBack(); break;
        case 'forward': goForward(); break;
        case 'home': goHome(); break;
        case 'bookmark': toggleBookmark(); break;
        case 'bookmark-bar': setBookmarkBarVisible(!App.settings?.bookmarkBarVisible); break;
        case 'find': openFindBar(); break;
        case 'find-next': findNext(); break;
        case 'find-previous': findPrevious(); break;
        case 'zoom-in': zoomBy(ZOOM_STEP); break;
        case 'zoom-out': zoomBy(-ZOOM_STEP); break;
        case 'zoom-reset': zoomReset(); break;
        case 'fullscreen': pufu.window.toggleFullscreen(); break;
        case 'devtools': toggleDevTools(); break;
        case 'history': openPageView('history'); break;
        case 'bookmarks': openPageView('bookmarks'); break;
        case 'downloads': openPageView('downloads'); break;
        case 'settings': openPageView('settings'); break;
        case 'shortcuts': openPageView('shortcuts'); break;
        case 'tasks': openPageView('tasks'); break;
        case 'profiles': toggleProfilePanel(); break;
        case 'manage-profiles': openPageView('profiles'); break;
        case 'passwords': openPageView('passwords'); break;
        case 'extensions': openPageView('extensions'); break;
        case 'guard': openPageView('guard'); break;
        case 'lock-now': lockNow(); break;
        case 'about': openPageView('about'); break;
        case 'game': openPageView('game'); break;
        case 'toggle-theme': toggleTheme(); break;
        case 'palette': openPalette(); break;
        case 'reader': openReader(); break;
        case 'screenshot': takeScreenshot(); break;
        case 'pip': togglePictureInPicture(); break;
        case 'clear-data': openSettingsAt('privasi'); break;
        case 'print': printPage(); break;
        case 'save-page': savePage(); break;
        case 'view-source': viewSource(); break;
        case 'exit': pufu.window.close(); break;
        default:
            if (/^select-tab-(\d)$/.test(command)) {
                selectTabByIndex(Number(command.replace('select-tab-', '')) - 1);
            } else if (command === 'select-last-tab') {
                selectTabByIndex(99);
            }
            break;
    }
}

function focusOmnibox() {
    const input = $('url-input');
    input.focus();
    input.select();
}

function toggleDevTools() {
    const webview = activeWebview();
    if (!webview) return;
    try {
        if (webview.isDevToolsOpened()) webview.closeDevTools();
        else webview.openDevTools();
    } catch (error) { }
}

async function printPage() {
    const webview = activeWebview();
    if (!webview) return;
    try {
        webview.print({ silent: false, printBackground: true });
    } catch (error) {
        toast('Gagal membuka dialog cetak.');
    }
}

async function savePage() {
    const webview = activeWebview();
    if (!webview) return;
    const tab = activeTab();
    const result = await pufu.page.savePage({
        webContentsId: Number(webview.dataset.webContentsId || 0),
        suggestedName: tab ? tab.element.querySelector('span').textContent : 'halaman'
    });
    if (result && result.saved) toast('Halaman disimpan.');
}

function viewSource() {
    const webview = activeWebview();
    const url = safeUrl(webview);
    if (!url) return;
    createTab(url.startsWith('view-source:') ? url : `view-source:${url}`);
}

// --------------------------------------------------------------------------
// Command dari main process
// --------------------------------------------------------------------------

/** Pintasan bawaan. Yang diubah pengguna ditangani commandFromEvent (shortcuts.js). */
function usualCommand(event) {
    const key = String(event.key || '').toLowerCase();
    const ctrl = event.ctrlKey || event.metaKey;
    const shift = event.shiftKey;
    const alt = event.altKey;

    if (alt && key === 'arrowleft') return 'back';
    if (alt && key === 'arrowright') return 'forward';
    if (alt && key === 'home') return 'home';
    if (alt && !ctrl && key === 't') return 'translate';
    if (alt && !ctrl && key === 'a') return 'tools';

    if (!ctrl && !alt) {
        if (key === 'f5') return 'reload';
        if (key === 'f11') return 'fullscreen';
        if (key === 'f12') return 'devtools';
        if (key === 'f6') return 'focus-omnibox';
        if (key === 'f3') return shift ? 'find-previous' : 'find-next';
        if (key === 'escape') return shift ? 'tasks' : 'stop';
        return null;
    }

    if (!ctrl) return null;

    if (key === 'a' && shift) return 'palette';
    if (key === 'm' && shift) return 'profiles';
    if (key === 'e' && shift) return 'reader';
    if (key === 's' && shift) return 'screenshot';
    if (key === 'p' && shift) return 'pip';
    if (key === '/') return 'shortcuts';
    if (key === 't') return shift ? 'reopen-tab' : 'new-tab';
    if (key === 'n') return shift ? 'new-private-window' : 'new-window';
    if (key === 'w') return 'close-tab';
    if (key === 'tab') return shift ? 'prev-tab' : 'next-tab';
    if (key >= '1' && key <= '8') return `select-tab-${key}`;
    if (key === '9') return 'select-last-tab';
    if (key === 'l' && shift) return 'lock-now';
    if (key === 'k' && shift) return 'wind-tab';
    if (key === 'l' || key === 'k') return 'focus-omnibox';
    if (key === 'r') return shift ? 'hard-reload' : 'reload';
    if (key === 'f' || key === 'g') return shift ? 'find-previous' : 'find';
    if (key === 'd') return shift ? 'split' : 'bookmark';
    if (key === 'o' && shift) return 'bookmarks';
    if (key === 'h') return 'history';
    if (key === 'j') return 'downloads';
    if (key === 'p') return 'print';
    if (key === 's') return 'save-page';
    if (key === 'u') return 'view-source';
    if (key === 'b' && shift) return 'bookmark-bar';
    if (key === 'i' && shift) return 'devtools';
    if (key === 'delete' && shift) return 'clear-data';
    if (key === '+' || key === '=' || key === 'add') return 'zoom-in';
    if (key === '-' || key === 'subtract') return 'zoom-out';
    if (key === '0') return 'zoom-reset';

    return null;
}

// --------------------------------------------------------------------------
// Inisialisasi
// --------------------------------------------------------------------------

function bindToolbar() {
    $('back-btn').onclick = () => handleCommand('back');
    $('forward-btn').onclick = () => handleCommand('forward');
    $('reload-btn').onclick = () => {
        const webview = activeWebview();
        if (webview && webview.dataset.loading === 'true') stopLoading();
        else reloadActive(false);
    };
    $('home-btn').onclick = () => handleCommand('home');
    $('add-tab-btn').onclick = () => handleCommand('new-tab');
    $('min-btn').onclick = () => pufu.window.minimize();
    $('max-btn').onclick = () => pufu.window.toggleMaximize();
    $('close-btn').onclick = () => pufu.window.close();
    $('bookmark-star-btn').onclick = () => toggleBookmark();
    $('bookmark-bar-more').onclick = () => openPageView('bookmarks');
    $('dl-open-folder-btn').onclick = () => pufu.downloads.openFolder();
    $('zoom-in-btn').onclick = () => handleCommand('zoom-in');
    $('zoom-out-btn').onclick = () => handleCommand('zoom-out');
    $('zoom-reset-btn').onclick = () => handleCommand('zoom-reset');

    $('toolbar-menu-btn').onclick = (event) => {
        event.stopPropagation();
        toggleDownloadPanel(false);
        toggleToolbarMenu();
    };

    $('translate-btn').onclick = () => handleCommand('translate');
    $('menu-default-btn').onclick = () => { closeToolbarMenu(); askDefaultBrowser(); };
    $('menu-profile-btn').onclick = () => showMenuAccounts(true);
    $('dl-all-btn').onclick = () => { toggleDownloadPanel(false); openPageView('downloads'); };
    $('dl-clip-btn').onclick = () => openClipPanel(safeUrl(activeWebview()));
    document.querySelectorAll('#toolbar-menu-panel [data-command]').forEach((item) => {
        item.addEventListener('click', () => {
            closeToolbarMenu();
            handleCommand(item.dataset.command);
        });
    });

    $('dl-toggle-btn').onclick = (event) => {
        event.stopPropagation();
        closeToolbarMenu();
        toggleDownloadPanel();
    };

    document.addEventListener('mousedown', (event) => {
        if (!event.target.closest('.toolbar-menu')) closeToolbarMenu();
        if (!event.target.closest('#dl-panel') && !event.target.closest('#dl-toggle-btn')) toggleDownloadPanel(false);
        if (!event.target.closest('.search-wrapper') && !event.target.closest('#omnibox-popup')) $('omnibox-popup').classList.remove('show');
    });

    const input = $('url-input');
    input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            moveOmniSelection(1);
            return;
        }
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            moveOmniSelection(-1);
            return;
        }
        if (event.key === 'Tab' && omniItems[Math.max(omniIndex, 0)]?.kind === 'fill') {
            event.preventDefault();
            selectOmniItem(omniItems[Math.max(omniIndex, 0)]);
            return;
        }
        if (event.key === 'Delete' && event.shiftKey && omniItems[omniIndex]?.removable) {
            event.preventDefault();
            forgetOmniItem(omniItems[omniIndex]);
            return;
        }
        if (event.key === 'Escape') {
            // Pertama menutup saran, kedua mengembalikan alamat halaman ini.
            if ($('omnibox-popup').classList.contains('show')) {
                $('omnibox-popup').classList.remove('show');
                input.value = omniTyped;
                omniIndex = -1;
                omniFill = null;
                return;
            }
            input.blur();
            updateOmnibox(currentUrl());
            return;
        }
        if (event.key.toLowerCase() === 'v' && event.ctrlKey && event.shiftKey) {
            event.preventDefault();
            event.stopPropagation();
            pasteAndGo();
            return;
        }
        if (event.key !== 'Enter') return;

        const value = input.value.trim();
        if (!value) return;

        // Ctrl+Enter melengkapi satu kata menjadi alamat: tokopedia menjadi www.tokopedia.com.
        const word = omniFill ? omniTyped.trim() : value;
        if (event.ctrlKey && /^[a-z0-9-]+$/i.test(word)) {
            $('omnibox-popup').classList.remove('show');
            input.blur();
            navigateActive(`https://www.${word.toLowerCase()}.com/`);
            return;
        }

        if ($('omnibox-popup').classList.contains('show') && omniItems[omniIndex]) {
            selectOmniItem(omniItems[omniIndex], event.altKey);
            return;
        }

        $('omnibox-popup').classList.remove('show');

        input.value = '';
        input.blur();
        if (event.altKey) createTab();
        navigateActive(omniFill && value === omniTyped + omniFill.host.slice(omniTyped.length) ? omniFill.url : value);
    });

    input.addEventListener('input', (event) => {
        omniIndex = -1;
        omniTyped = input.value;
        omniFill = null;
        omniGrowing = event.inputType === 'insertText' && !event.isComposing;
        renderOmniboxSuggestions();
    });
    input.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        const [from, to] = [input.selectionStart, input.selectionEnd];
        const chosen = input.value.slice(from, to);
        const put = (text) => { input.focus(); input.setRangeText(text, from, to, 'end'); input.dispatchEvent(new InputEvent('input', { bubbles: true })); };
        pufu.page.contextMenu({ entries: [
            ...(chosen ? [['Potong', () => { navigator.clipboard.writeText(chosen); put(''); }], ['Salin', () => navigator.clipboard.writeText(chosen)]] : []),
            ['Tempel', async () => put((await pufu.tools.clipboard()).replace(/\s+/g, ' ').trim())], ['Tempel dan buka', pasteAndGo], null,
            ['Pilih semua', () => { input.focus(); setTimeout(() => input.select(), 0); }]
        ] });
    });
    // select() memfokuskan lagi, jadi dilewati kalau alamatnya sudah dikirim lebih dulu.
    input.addEventListener('focus', () => setTimeout(() => { if (document.activeElement === input) input.select(); }, 0));

    document.addEventListener('keydown', (event) => {
        if (isDialogOpen()) return;
        const command = commandFromEvent(event);
        if (!command) {
            // Tab baru: ketikan sebelum beranda siap langsung masuk ke kotak alamat.
            const plain = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.altKey && !event.metaKey;
            if (plain && !activePage && isHome(safeUrl(activeWebview())) && !event.target.closest('input, textarea, select, #onboarding')) $('url-input').focus();
            return;
        }
        const target = event.target;
        const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

        if (typing && ['find-next', 'find-previous', 'stop'].includes(command)) return;
        if (typing && !event.ctrlKey && !event.metaKey && !event.altKey) return;

        event.preventDefault();
        handleCommand(command);
    });
}

function setMaximized(maximized) {
    $('max-btn').textContent = maximized ? '\uE923' : '\uE922';
}

function bindIpc() {
    pufu.on.openUrlInNewTab((payload = {}) => {
        if (pageOf(payload.url)) return; // situs tidak boleh membuka halaman Flow
        createTab(payload.url || 'about:blank', { background: Boolean(payload.background), opener: payload.tab || App.activeId, opened: payload.opened });
    });

    // Jendela yang muncul tanpa diklik hampir selalu iklan; tetap bisa dibuka kalau memang dicari.
    pufu.on.popupHeld(({ url, tab }) => {
        document.querySelector('[data-popup]')?.remove();
        const site = hostOf(safeUrl($(tab))) || 'Situs ini';
        askCard(`${site} mau membuka jendela baru`, url ? prettyUrl(url) : 'Ditahan karena muncul tanpa kamu klik.', [['Abaikan', () => {}], ['Buka', () => createTab(url || 'about:blank', { opener: tab })]]).dataset.popup = '';
    });

    pufu.on.homeCommand(({ command, url }) => {
        if (command === 'look') setFromHome(url);
        else if (command === 'background') pickBackground();
        else if (command === 'clip') openClipPanel(url);
        else navigateActive(url);
    });
    pufu.on.linksWaiting(async () => { if (App.settings) (await pufu.window.takeLinks())?.forEach((url) => openUrl(url)); });
    pufu.on.scriptOffer(({ url }) => offerScript(url));
    pufu.on.scriptToast(({ text }) => toast(text));

    pufu.on.browserShortcut((payload = {}) => {
        if (payload.command) handleCommand(payload.command);
    });

    pufu.on.windowStateChanged((payload = {}) => {
        setMaximized(payload.maximized);
    });

    pufu.on.adblockStats((payload = {}) => {
        App.adblockCount = payload.count || 0;
    });

    pufu.on.httpError((payload = {}) => {
        const id = allTabIds().find((tabId) => Number($(tabId).dataset.webContentsId) === payload.webContentsId);
        if (id && !$(id).dataset.gated) setTabScreen(id, { kind: screenKindFor(payload.code), url: payload.url, detail: `HTTP ${payload.code}` });
    });

    pufu.on.downloadsChanged((list) => {
        App.renderDownloads(list);
    });

    pufu.on.contextMenuCommand((payload = {}) => {
        App.handleContextMenuCommand(payload);
    });
}

async function init() {
    initTabDragContainer();
    await profileUnlocked;
    // Semua data diminta sekaligus. Berurutan membuat pembukaan pertama terasa tersendat.
    const [settings, downloads, stats, session, state, lock] = await Promise.all([
        pufu.settings.get(), pufu.downloads.list(), pufu.data.adblockStats(),
        App.isPrivate ? { tabs: [] } : pufu.session.load(), pufu.window.getState(), pufu.lock.status()
    ]);
    App.settings = settings;
    document.body.classList.toggle('private-window', App.isPrivate);
    document.body.classList.toggle('guest-window', App.isGuest);
    applyTheme(App.settings.theme);

    bindToolbar();
    paintMenuShortcuts();
    bindIpc();
    initFindBar();
    initDownloadsPanel();
    initPermissionOverlay();
    initDialog();
    setMaximized(state.maximized);
    applyLock(lock);

    refreshBookmarks();
    App.renderDownloads(downloads);
    App.adblockCount = stats.count || 0;

    // Membuat tab menahan jendela sebentar, jadi saat sambutan tampil hal itu menunggu gambarnya jadi.
    if (pufu.config.welcome) await onboardingPainted;

    if (pufu.config.adopt) {
        await adoptTab(pufu.config.adopt);
        window.addEventListener('beforeunload', saveTabs);
        return;
    }
    const restore = pufu.config.restore ? 'otomatis' : App.settings.restoreMode;
    const links = await pufu.window.takeLinks() || [];
    const offered = restore === 'tanya' && session.tabs.length > 0;
    if (offered) offerRestore(session.tabs);
    if (restore === 'otomatis' && session.tabs.length > 0) {
        const last = restoreTabs(session.tabs);
        if (!links.length) switchTab(last);
    } else if (!links.length) createTab(pufu.config.openUrl || HOME_PAGE);
    links.forEach((url) => createTab(url));

    window.addEventListener('beforeunload', saveTabs);
    if (!offered && !pufu.config.welcome) offerDefaultBrowser();
    tellNews();
}

document.addEventListener('DOMContentLoaded', init);

window.App = App;
window.PufuShell = {
    $,
    toast,
    faviconUrlFor,
    prettyUrl,
    hostOf,
    isHome,
    isHttp,
    handleCommand,
    activeTab,
    activeWebview,
    safeUrl,
    toastOnly: toast,
    saveSettings,
    refreshBookmarks,
    renderBookmarkBar
};
