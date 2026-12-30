/* Flow Browser - halaman internal (pengaturan, riwayat, bookmark, unduhan) */

const PAGE_TITLES = {
    settings: 'Pengaturan',
    history: 'Riwayat',
    bookmarks: 'Bookmark',
    downloads: 'Unduhan',
    reader: 'Mode baca',
    shortcuts: 'Pintasan keyboard',
    tasks: 'Pengelola tab',
    profiles: 'Profil',
    passwords: 'Kata sandi',
    extensions: 'Extension',
    guard: 'Kunci dan fokus',
    site: 'Setelan situs',
    about: 'Tentang',
    game: 'Orbit Dodge',
    missing: 'Halaman tidak ada'
};

let activePage = null; // yang sedang digambar di tab aktif, termasuk formulir seperti 'profile-editor'

const pageRenderers = () => ({
    settings: renderSettingsPage, history: renderHistoryPage, bookmarks: renderBookmarksPage, downloads: renderDownloadsPage,
    reader: renderReaderPage, shortcuts: renderShortcutsPage, tasks: renderTasksPage, profiles: renderProfilesPage,
    passwords: renderPasswordsPage, extensions: renderExtensionsPage, guard: renderGuardPage, site: renderSitePage,
    about: renderAboutPage, game: renderGamePage
});

/* ------------------------------------------------------------------ */
/* Kerangka halaman                                                    */
/* ------------------------------------------------------------------ */

/* Halaman Flow hidup di dalam tab, di atas halaman webnya. Tiap <webview> menyimpan:
   page   nama halaman yang tampil; kosong kalau webnya yang tampil
   trail  { pages, at, own, left }: jejak Kembali dan Maju. own = tab dibuka untuk halaman ini, jadi webnya datang sesudahnya
   web    { title, icon } milik webnya selama tertutup halaman */

const pageTitle = (page) => PAGE_TITLES[page] || PAGE_TITLES.missing;

/** Nama halaman dari alamat flow://, atau '' kalau bukan halaman yang bisa dipasang di tab. */
function pageOf(url) {
    const { type, page } = /^(flow|pufutara):/i.test(url) ? resolveInput(url) : {};
    return type === 'internal' && !['welcome', 'newtab'].includes(page) ? page : '';
}

/** `here`: di tab ini juga (alamatnya diketik). Selain itu tab baru, kecuali tab ini kosong atau halamannya sudah terbuka. */
function openPageView(page, here) {
    const webview = activeWebview();
    if (page === 'welcome') openOnboarding();
    else if (page === 'newtab') loadInto(webview, HOME_PAGE);
    else if (webview?.page === page) showPage();
    else if (webview && (here || webview.page || isHome(safeUrl(webview)))) enterPage(webview, page);
    else {
        const open = allTabIds().find((id) => $(id).page === page);
        if (open) switchTab(open);
        else createTab(HOME_PAGE, { page, opener: App.activeId });
    }
}

function enterPage(webview, page) {
    if (!webview.page) webview.trail = { pages: [], at: -1 };
    const { trail } = webview;
    trail.pages.splice(++trail.at, Infinity, page);
    setPage(webview, page);
}

/** Pasang halaman di tab, atau tampilkan lagi webnya kalau `page` kosong. */
function setPage(webview, page) {
    const { element } = tabEntry(webview.id);
    const [label, image] = [element.querySelector('span'), element.querySelector('.favicon')];
    if (!webview.page) webview.web = { title: label.textContent, icon: image.src };
    if (webview.id === App.activeId) keepScroll();
    webview.page = page;
    webview.scrolled = 0;
    label.textContent = element.title = page ? pageTitle(page) : webview.web.title;
    image.src = page ? 'assets/logo.svg' : webview.web.icon;
    if (webview.id === App.activeId) {
        syncPanes();
        renderTabScreen();
        showPage();
        refreshBar();
    }
    scheduleSessionSave();
}

/** Webnya memuat alamat lain dari halaman ini. */
function leavePage(webview) {
    const { page, trail } = webview;
    if (!page) return;
    if (trail.own) Object.assign(trail, { left: true, pages: trail.pages.slice(0, trail.at + 1) });
    else trail.pages = [];
    setPage(webview, '');
}

const engineCan = (webview, step) => (step < 0 ? webview.canGoBack() : webview.canGoForward());

function canStep(webview, step) {
    const { page, trail } = webview;
    if (page) return Boolean(trail.pages[trail.at + step]) || (step < 0 ? !trail.own : Boolean(trail.own && trail.left));
    return engineCan(webview, step) || Boolean(trail?.pages.length && (step < 0) === Boolean(trail.own));
}

/** Satu langkah Kembali (-1) atau Maju (1), melewati halaman Flow maupun riwayat webnya. */
function stepTab(webview, step) {
    const { page, trail } = webview;
    if (!page && engineCan(webview, step)) { if (step < 0) webview.goBack(); else webview.goForward(); return; }
    trail.at = page ? trail.at + step : step < 0 ? trail.pages.length - 1 : 0;
    const next = trail.pages[trail.at] || '';
    setPage(webview, next);
    if (!next) webview.wake();
}

const keepScroll = () => { const webview = activeWebview(); if (webview?.page && activePage) webview.scrolled = $('page-view-body').scrollTop; };

/** Samakan isi jendela dengan halaman milik tab aktif. */
function showPage() {
    const webview = activeWebview();
    const page = webview?.page || '';
    const body = $('page-view-body');
    const fresh = activePage !== page;
    activePage = page || null;
    $('page-view').classList.toggle('show', Boolean(page));
    if (!page) { body.replaceChildren(); return; }
    $('page-view-title').textContent = pageTitle(page);
    body.style.zoom = currentZoom();
    renderPage(page).then(() => { if (webview.page === page && webview.id === App.activeId) body.scrollTop = webview.scrolled || 0; });
    if (fresh) moveIn(body);
}

function closePageView() {
    const webview = activeWebview();
    if (!webview?.page) return;
    if (webview.trail.own) { closeTab(webview.id); return; }
    webview.trail.pages = [];
    setPage(webview, '');
}

function refreshActivePageView() {
    if (activePage) renderPage(activePage);
}

async function renderPage(page) {
    const body = $('page-view-body');
    const actions = $('page-view-actions');
    body.replaceChildren();
    actions.replaceChildren();
    await (pageRenderers()[page] || renderMissingPage)(body, actions);
}

function openFromPage(url) {
    if (!url) return;
    loadInto(activeWebview(), url);
}

/* ------------------------------------------------------------------ */
/* Pembantu pembangun elemen                                           */
/* ------------------------------------------------------------------ */

function sectionTitle(text) {
    const el = document.createElement('div');
    el.className = 'section-title';
    el.textContent = text;
    return el;
}

function makeSwitch(checked, onChange) {
    const label = document.createElement('label');
    label.className = 'switch';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(checked);

    const track = document.createElement('span');
    track.className = 'track';

    label.appendChild(input);
    label.appendChild(track);
    input.addEventListener('change', () => onChange(input.checked));
    return label;
}

function makeSelect(options, current, onChange) {
    const select = document.createElement('select');
    options.forEach((opt) => {
        const option = document.createElement('option');
        option.value = opt.value;
        option.textContent = opt.label;
        if (opt.value === current) option.selected = true;
        select.appendChild(option);
    });
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

function makeSettingsRow(title, sub, control) {
    const row = document.createElement('div');
    row.className = 'settings-row';

    const label = document.createElement('div');
    label.className = 'settings-label';

    const strong = document.createElement('strong');
    strong.textContent = title;
    label.appendChild(strong);

    if (sub) {
        const span = document.createElement('span');
        span.textContent = sub;
        label.appendChild(span);
    }

    row.appendChild(label);
    row.appendChild(control);
    return row;
}

function makeListRow({ faviconUrl, title, sub, actions }) {
    const row = document.createElement('div');
    row.className = 'row';

    const icon = document.createElement(faviconUrl ? 'img' : 'div');
    if (faviconUrl) {
        icon.className = 'row-favicon';
        icon.src = faviconUrl;
        icon.alt = '';
        icon.addEventListener('error', () => {
            const letter = document.createElement('div');
            letter.className = 'row-favicon-letter';
            letter.textContent = (title || '?').charAt(0).toUpperCase();
            icon.replaceWith(letter);
        });
    } else {
        icon.className = 'row-favicon-letter';
        icon.textContent = (title || '?').charAt(0).toUpperCase();
    }

    const main = document.createElement('div');
    main.className = 'row-main';

    const titleEl = document.createElement('div');
    titleEl.className = 'row-title';
    titleEl.textContent = title || '';
    titleEl.title = title || '';

    const subEl = document.createElement('div');
    subEl.className = 'row-sub';
    subEl.textContent = sub || '';
    subEl.title = sub || '';

    main.appendChild(titleEl);
    if (sub) main.appendChild(subEl);

    row.appendChild(icon);
    row.appendChild(main);

    (actions || []).forEach((action) => {
        const button = document.createElement('button');
        button.className = `row-action${action.danger ? ' danger' : ''}`;
        button.type = 'button';
        button.textContent = action.label;
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            action.onClick();
        });
        row.appendChild(button);
    });

    return row;
}

function makeEmptyState(message) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `${svgIcon('search', 40)}<span></span>`;
    empty.querySelector('span').textContent = message;
    return empty;
}

/* ------------------------------------------------------------------ */
/* Halaman: Pengaturan                                                 */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Halaman: Riwayat                                                    */
/* ------------------------------------------------------------------ */

function dateGroupLabel(timestamp) {
    const date = new Date(timestamp);
    const today = new Date();
    const startOf = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    const diffDays = Math.round((startOf(today) - startOf(date)) / 86400000);

    if (diffDays <= 0) return 'Hari ini';
    if (diffDays === 1) return 'Kemarin';
    return date.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

async function renderHistoryPage(body, actions) {
    const items = await pufu.history.list();

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'text-input';
    search.placeholder = 'Cari di riwayat...';
    search.style.minWidth = '200px';
    actions.appendChild(search);

    const clearBtn = document.createElement('button');
    clearBtn.className = 'btn danger';
    clearBtn.type = 'button';
    clearBtn.textContent = 'Hapus semua';
    clearBtn.addEventListener('click', async () => {
        const ok = await openDialog({
            title: 'Hapus semua riwayat?',
            message: 'Seluruh riwayat penjelajahan akan dihapus permanen.',
            okText: 'Hapus',
            danger: true
        });
        if (!ok) return;
        await pufu.history.clear();
        toast('Riwayat dibersihkan.');
        refreshActivePageView();
    });
    actions.appendChild(clearBtn);

    const wrap = document.createElement('div');
    wrap.className = 'container-narrow';
    body.appendChild(wrap);

    const draw = (list) => {
        wrap.innerHTML = '';
        if (!list.length) {
            wrap.appendChild(makeEmptyState('Belum ada riwayat yang cocok.'));
            return;
        }

        let currentCard = null;
        let lastGroup = '';
        list.forEach((entry) => {
            const group = dateGroupLabel(entry.time);
            if (group !== lastGroup) {
                wrap.appendChild(sectionTitle(group));
                currentCard = document.createElement('div');
                currentCard.className = 'card';
                wrap.appendChild(currentCard);
                lastGroup = group;
            }

            const row = makeListRow({
                faviconUrl: faviconUrlFor(entry.url),
                title: entry.title || prettyUrl(entry.url),
                sub: `${prettyUrl(entry.url)}, ${formatDateTime(entry.time)}`,
                actions: [{ label: 'Hapus', danger: true, onClick: () => removeHistoryById(entry.id) }]
            });
            row.style.cursor = 'pointer';
            row.addEventListener('click', () => openFromPage(entry.url));
            currentCard.appendChild(row);
        });
    };

    draw(items);

    search.addEventListener('input', () => {
        const needle = search.value.trim().toLowerCase();
        if (!needle) {
            draw(items);
            return;
        }
        draw(items.filter((entry) => entry.url.toLowerCase().includes(needle) || String(entry.title || '').toLowerCase().includes(needle)));
    });
}

/* ------------------------------------------------------------------ */
/* Halaman: Bookmark                                                   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Halaman: Unduhan                                                    */
/* ------------------------------------------------------------------ */

function renderDownloadsPage(body, actions) {
    const openFolderBtn = document.createElement('button');
    openFolderBtn.className = 'btn';
    openFolderBtn.type = 'button';
    openFolderBtn.textContent = 'Buka folder';
    openFolderBtn.addEventListener('click', () => pufu.downloads.openFolder());
    actions.appendChild(openFolderBtn);

    const wrap = document.createElement('div');
    wrap.className = 'container-narrow';

    const list = App.downloadCache || [];

    if (!list.length) {
        wrap.appendChild(makeEmptyState('Belum ada berkas yang diunduh.'));
        body.appendChild(wrap);
        return;
    }

    const card = document.createElement('div');
    card.className = 'card';

    list.forEach((entry) => {
        const actionsList = [];

        if (entry.state === 'progressing' && !entry.paused) {
            actionsList.push({ label: 'Jeda', onClick: () => pufu.downloads.action(entry.id, 'pause') });
            actionsList.push({ label: 'Batal', danger: true, onClick: () => pufu.downloads.action(entry.id, 'cancel') });
        } else if (entry.state === 'progressing' && entry.paused) {
            actionsList.push({ label: 'Lanjutkan', onClick: () => pufu.downloads.action(entry.id, 'resume') });
            actionsList.push({ label: 'Batal', danger: true, onClick: () => pufu.downloads.action(entry.id, 'cancel') });
        } else if (entry.state === 'completed') {
            actionsList.push({ label: 'Buka', onClick: () => pufu.downloads.action(entry.id, 'open') });
            actionsList.push({ label: 'Tampilkan', onClick: () => pufu.downloads.action(entry.id, 'show') });
            actionsList.push({ label: 'Hapus', danger: true, onClick: () => pufu.downloads.action(entry.id, 'remove') });
        } else {
            actionsList.push({ label: 'Hapus', danger: true, onClick: () => pufu.downloads.action(entry.id, 'remove') });
        }

        card.appendChild(makeListRow({
            faviconUrl: '',
            title: entry.name || 'Berkas tanpa nama',
            sub: downloadStatusText(entry),
            actions: actionsList
        }));
    });

    wrap.appendChild(card);
    body.appendChild(wrap);
}

