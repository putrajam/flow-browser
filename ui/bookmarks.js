/* Flow Browser - bookmark: bar, folder, urutan, impor, dan ekspor. Foldernya satu tingkat, tersimpan sebagai nama di tiap bookmark. */

const bookmarkFolders = () => [...new Set(App.bookmarkCache.map((item) => item.folder).filter(Boolean))];
const inFolder = (folder) => App.bookmarkCache.filter((item) => (item.folder || '') === folder);

function openBookmark(url) {
    const webview = activeWebview();
    if (webview && (isLocalPage(safeUrl(webview)) || !safeUrl(webview))) loadInto(webview, url);
    else createTab(url);
}

function bookmarkIcon(bookmark, className) {
    const image = Object.assign(new Image(), { className, src: faviconUrlFor(bookmark.url), alt: '' });
    image.addEventListener('error', () => image.replaceWith(Object.assign(document.createElement('span'), { className: 'bm-letter', textContent: (bookmark.title || bookmark.url).charAt(0).toUpperCase() })));
    return image;
}

const FOLDER_ICON = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>';

function bookmarkButton(bookmark) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'bm-item', title: `${bookmark.title}\n${bookmark.url}` });
    button.append(bookmarkIcon(bookmark, 'bm-favicon'), Object.assign(document.createElement('span'), { className: 'bm-label', textContent: bookmark.title || prettyUrl(bookmark.url) }));
    button.addEventListener('click', () => { closeExtensionPanels(); openBookmark(bookmark.url); });
    button.addEventListener('auxclick', (event) => { if (event.button === 1) createTab(bookmark.url, { background: true }); });
    button.addEventListener('contextmenu', (event) => { event.preventDefault(); pufu.page.contextMenu({ kind: 'bookmark', bookmark }); });
    return button;
}

function renderBookmarkBar() {
    const loose = inFolder('').slice(0, 40);
    const folders = bookmarkFolders().map((folder) => {
        const button = Object.assign(document.createElement('button'), { type: 'button', className: 'bm-item bm-folder', title: folder, innerHTML: icon(FOLDER_ICON, 15) });
        button.append(Object.assign(document.createElement('span'), { className: 'bm-label', textContent: folder }));
        button.addEventListener('click', () => openBookmarkFolder(folder, button));
        return button;
    });
    $('bookmark-bar-items').replaceChildren(...folders, ...loose.map(bookmarkButton),
        ...(folders.length || loose.length ? [] : [Object.assign(document.createElement('span'), { className: 'bm-empty', textContent: 'Belum ada bookmark. Tekan Ctrl+D untuk menambahkan halaman ini.' })]));
    $('bookmark-bar').classList.toggle('show', Boolean(App.settings?.bookmarkBarVisible));
}

function openBookmarkFolder(folder, button) {
    const panel = $('bookmark-panel');
    if (!panel.classList.contains('hidden') && panel.dataset.folder === folder) { closeExtensionPanels(); return; }
    const list = Object.assign(document.createElement('div'), { className: 'bm-list' });
    list.append(...inFolder(folder).map(bookmarkButton));
    panel.dataset.folder = folder;
    openPanel('bookmark-panel', list);
    const at = button.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(at.left, innerWidth - panel.offsetWidth - 8))}px`;
    panel.style.top = `${at.bottom + 4}px`;
}

/* ---------------- Halaman bookmark ---------------- */

/** Pindahkan bookmark ke folder lain, tepat sebelum `before`, atau ke akhir folder itu. */
async function moveBookmark(id, folder, before) {
    if (id === before) return;
    const ids = App.bookmarkCache.map((item) => item.id).filter((other) => other !== id);
    const last = inFolder(folder).filter((item) => item.id !== id).at(-1);
    ids.splice(before ? ids.indexOf(before) : last ? ids.indexOf(last.id) + 1 : ids.length, 0, id);
    await pufu.bookmarks.update(id, { folder });
    await pufu.bookmarks.order(ids);
    await refreshBookmarks();
    refreshActivePageView();
}

function dropZone(element, folder, before) {
    element.addEventListener('dragover', (event) => { if (!event.dataTransfer.types.includes('text/bookmark')) return; event.preventDefault(); element.classList.add('bm-drop'); });
    element.addEventListener('dragleave', () => element.classList.remove('bm-drop'));
    element.addEventListener('drop', (event) => { event.preventDefault(); element.classList.remove('bm-drop'); const id = event.dataTransfer.getData('text/bookmark'); if (id) moveBookmark(id, folder, before); });
}

function bookmarkCard(folder) {
    const card = Object.assign(document.createElement('div'), { className: 'card' });
    inFolder(folder).forEach((bookmark) => {
        const row = makeListRow({
            faviconUrl: faviconUrlFor(bookmark.url), title: bookmark.title || prettyUrl(bookmark.url), sub: prettyUrl(bookmark.url),
            actions: [{ label: 'Ubah', onClick: () => bookmarkForm(bookmark) }, { label: 'Hapus', danger: true, onClick: () => removeBookmarkById(bookmark.id) }]
        });
        row.style.cursor = 'pointer';
        row.draggable = true;
        row.addEventListener('dragstart', (event) => event.dataTransfer.setData('text/bookmark', bookmark.id));
        row.addEventListener('click', () => openFromPage(bookmark.url));
        row.addEventListener('auxclick', (event) => { if (event.button === 1) createTab(bookmark.url, { background: true }); });
        dropZone(row, folder, bookmark.id);
        card.append(row);
    });
    return card;
}

async function renderBookmarksPage(body, actions) {
    App.bookmarkCache = await pufu.bookmarks.list();
    actions.replaceChildren(screenButton('Tambah', () => bookmarkForm(null), true), screenButton('Impor', importBookmarks), ...(App.bookmarkCache.length ? [screenButton('Ekspor', exportBookmarks)] : []));
    const wrap = narrowWrap(body);
    if (!App.bookmarkCache.length) { wrap.append(makeEmptyState('Belum ada bookmark. Tekan Ctrl+D pada halaman yang ingin disimpan, atau impor dari browser lama.')); return; }
    const folders = bookmarkFolders();
    wrap.append(Object.assign(document.createElement('p'), { className: 'page-lead', textContent: 'Seret bookmark untuk mengurutkan atau memindahkannya ke folder lain.' }));
    ['', ...folders].forEach((folder) => {
        if (!folder && !folders.length) { wrap.append(bookmarkCard('')); return; }
        const head = Object.assign(document.createElement('div'), { className: 'bm-head' });
        head.append(sectionTitle(folder || 'Tanpa folder'));
        if (folder) head.append(
            Object.assign(document.createElement('button'), { type: 'button', className: 'row-action', textContent: 'Buka semua', onclick: () => inFolder(folder).forEach((item) => createTab(item.url, { background: true })) }),
            Object.assign(document.createElement('button'), { type: 'button', className: 'row-action', textContent: 'Ubah nama', onclick: () => renameFolder(folder) }));
        dropZone(head, folder, null);
        wrap.append(head, bookmarkCard(folder));
    });
}

async function renameFolder(folder) {
    const name = await openDialog({ title: 'Ubah nama folder', message: 'Kosongkan untuk membubarkan foldernya. Bookmark di dalamnya tetap ada.', input: true, defaultValue: folder, okText: 'Simpan' });
    if (typeof name !== 'string' || name.trim() === folder) return;
    await pufu.bookmarks.renameFolder(folder, name.trim());
    await refreshBookmarks();
    refreshActivePageView();
}

function bookmarkForm(bookmark) {
    const body = $('page-view-body');
    body.replaceChildren();
    $('page-view-actions').replaceChildren();
    const field = (value, placeholder) => Object.assign(document.createElement('input'), { type: 'text', className: 'text-input', value: value || '', placeholder });
    const [title, url, folder] = [field(bookmark?.title, 'Judul'), field(bookmark?.url, 'https://contoh.com'), field(bookmark?.folder, 'Tanpa folder')];
    const known = Object.assign(document.createElement('datalist'), { id: 'bookmark-folders' });
    known.append(...bookmarkFolders().map((name) => Object.assign(document.createElement('option'), { value: name })));
    folder.setAttribute('list', known.id);
    const error = Object.assign(document.createElement('p'), { className: 'vault-error' });
    const save = async () => {
        const typed = url.value.trim(), address = /^[a-z][a-z\d+.-]*:/i.test(typed) && !/^localhost:/i.test(typed) ? typed : `https://${typed}`;
        if (!typed || !isHttp(address) || !URL.canParse(address) || /[%\s]/.test(new URL(address).host)) { error.textContent = 'Alamatnya harus alamat web, misalnya https://contoh.com.'; return; }
        const same = new URL(address).href;
        if (App.bookmarkCache.some((item) => item.id !== bookmark?.id && URL.canParse(item.url) && new URL(item.url).href === same)) { error.textContent = 'Alamat ini sudah ada di bookmark.'; return; }
        const entry = { title: title.value.trim() || typed, url: address, folder: folder.value.trim() };
        if (bookmark) await pufu.bookmarks.update(bookmark.id, entry); else await pufu.bookmarks.add(entry);
        await refreshBookmarks();
        toast('Bookmark disimpan.');
        openPageView('bookmarks');
    };
    const buttons = Object.assign(document.createElement('div'), { className: 'vault-buttons' });
    buttons.append(screenButton('Simpan', save, true), screenButton('Batal', () => openPageView('bookmarks')));
    const card = Object.assign(document.createElement('div'), { className: 'card vault-card' });
    card.append(sectionTitle(bookmark ? 'Ubah bookmark' : 'Tambah bookmark'), vaultField('Judul', title), vaultField('Alamat', url), vaultField('Folder', folder), known, error, buttons);
    card.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.matches('input')) save(); });
    narrowWrap(body).append(card);
    title.focus();
}

/** Dari menu klik kanan di bar: buka halamannya dulu, lalu formulirnya. */
async function editBookmark(bookmark) {
    if (!bookmark?.id) return;
    openPageView('bookmarks');
    for (let i = 0; i < 40 && !$('page-view-body').querySelector('.row'); i += 1) await new Promise((done) => setTimeout(done, 50));
    bookmarkForm(bookmark);
}

/* ---------------- Impor dan ekspor ---------------- */

/** Berkas HTML yang diekspor Chrome, Edge, Firefox, dan lainnya. Folder bertingkat menjadi "Luar / Dalam". */
function bookmarksFromHtml(html) {
    const page = new DOMParser().parseFromString(html, 'text/html');
    return [...page.querySelectorAll('a[href]')].filter((link) => isHttp(link.getAttribute('href'))).map((link) => {
        const path = [];
        for (let list = link.closest('dl'); list; list = list.parentElement?.closest('dl')) {
            // Judul foldernya H3 terakhir sebelum daftarnya.
            let head = list.previousElementSibling;
            while (head && head.tagName !== 'H3') head = head.previousElementSibling;
            // Bar bookmark milik browser lama sama dengan bar di sini, jadi bukan folder.
            if (head && !head.hasAttribute('personal_toolbar_folder')) path.unshift(head.textContent.trim());
        }
        return { url: link.getAttribute('href'), title: link.textContent.trim(), folder: path.filter(Boolean).join(' / ') };
    });
}

function importBookmarks() {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.html,.htm' });
    input.addEventListener('change', async () => {
        const items = input.files[0] ? bookmarksFromHtml(await input.files[0].text()) : [];
        if (!items.length) { toast('Tidak ada bookmark di berkas itu. Pakai berkas HTML hasil ekspor bookmark dari browser lama.', 6000); return; }
        const added = await pufu.bookmarks.import(items);
        await refreshBookmarks();
        refreshActivePageView();
        toast(`${added} bookmark diimpor, ${items.length - added} dilewati karena sudah ada.`, 6000);
    });
    input.click();
}

function bookmarksToHtml() {
    const safe = (text) => String(text).replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
    const line = (item) => `<DT><A HREF="${safe(item.url)}" ADD_DATE="${Math.floor((item.createdAt || 0) / 1000)}">${safe(item.title)}</A>`;
    return ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>Bookmarks</TITLE>', '<H1>Bookmarks</H1>', '<DL><p>',
        ...bookmarkFolders().flatMap((folder) => [`<DT><H3>${safe(folder)}</H3>`, '<DL><p>', ...inFolder(folder).map(line), '</DL><p>']), ...inFolder('').map(line), '</DL><p>', ''].join('\n');
}

async function exportBookmarks() {
    const saved = await pufu.bookmarks.export(bookmarksToHtml());
    if (saved !== null) toast(saved ? 'Bookmark diekspor. Berkasnya bisa dibuka browser lain.' : 'Berkasnya tidak bisa ditulis di sana.');
}
