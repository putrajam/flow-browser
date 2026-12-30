// Popup extension: lapor ukuran isinya seperti Chrome (paling besar 800x600), dan buka tab lewat Flow.
(() => {
    if (location.protocol !== 'chrome-extension:' || top !== window) return;
    const send = (data) => window.ipc.postMessage(JSON.stringify(data));
    let last = '', timer;
    const measure = () => {
        const root = document.documentElement, css = root.style.cssText;
        if (!document.body) return;
        const force = (key, value) => root.style.setProperty(key, value, 'important');
        force('height', 'max-content');
        force('width', 'max-content');
        let width = Math.min(Math.ceil(root.getBoundingClientRect().width), 800);
        force('width', `${width}px`);
        let height = Math.ceil(root.getBoundingClientRect().height);
        root.style.cssText = css;
        if (root.scrollHeight > innerHeight) height = Math.max(height, root.scrollHeight);
        if (height > 600) width += 15; // tempat untuk batang gulir
        const size = `${width}x${height}`;
        if (width < 25 || height < 25 || size === last) return;
        last = size;
        send({ size: [width, height] });
    };
    const watch = new MutationObserver(() => later());
    // Mengukur ikut mengubah gaya; perubahan buatan sendiri dibuang supaya tidak berputar terus.
    const later = () => { clearTimeout(timer); timer = setTimeout(() => { measure(); watch.takeRecords(); }, 30); };
    watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    addEventListener('load', () => { later(); document.fonts?.ready.then(later); }, true);
    addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.defaultPrevented) window.close(); });

    const { tabs, runtime } = window.chrome || {};
    const open = (url) => send({ open: new URL(url, location.origin).href });
    if (tabs) tabs.create = async (options = {}, callback) => { open(options.url || 'about:blank'); callback?.(); };
    if (runtime?.getManifest) runtime.openOptionsPage = async (callback) => {
        const manifest = runtime.getManifest(), page = manifest.options_ui?.page || manifest.options_page;
        if (page) open(page);
        callback?.();
    };
})();
