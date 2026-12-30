// Untuk halaman extension di panel samping dan popup. Di WebView2 tiap tab dianggap jendela sendiri,
// jadi "tab aktif" dijawab dengan tab yang benar-benar dilihat pengguna.
(() => {
    if (location.protocol !== 'chrome-extension:' || !window.chrome) return;
    let active = PUFU_AKTIF;
    const panel = chrome.sidePanel;
    if (panel) {
        panel.open = async (options = {}) => {
            const found = await panel.getOptions(options.tabId ? { tabId: options.tabId } : {}).catch(() => ({}));
            window.ipc.postMessage(JSON.stringify({ side: found.path || '' }));
        };
    }
    const tabs = chrome.tabs;
    if (!tabs?.query) return;
    const query = tabs.query.bind(tabs);
    // Saat baru pindah halaman, mesin web butuh sebentar sampai alamat barunya tercatat.
    const current = async (left = 6) => {
        // Alamat yang sama bisa terbuka di beberapa tab; yang terakhir dilihat yang dipakai.
        const tab = (await query({})).filter((found) => found.url && found.url === active).sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
        if (tab || !left || !active) return tab;
        await new Promise((resolve) => setTimeout(resolve, 150));
        return current(left - 1);
    };
    tabs.query = (options = {}, callback) => {
        const answer = options.active ? current(0).then((tab) => (tab ? [tab] : query(options))) : query(options);
        if (!callback) return answer;
        answer.then(callback);
    };
    const listeners = new Set();
    const add = tabs.onActivated.addListener.bind(tabs.onActivated);
    tabs.onActivated.addListener = (listener) => { listeners.add(listener); add(listener); };
    addEventListener('pufu-aktif', ({ detail }) => {
        if (detail === active) return;
        active = detail;
        current().then((tab) => tab && listeners.forEach((listener) => listener({ tabId: tab.id, windowId: tab.windowId })));
    });
})();
