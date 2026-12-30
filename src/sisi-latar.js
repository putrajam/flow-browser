// Ditambahkan Pufutara: WebView2 tidak punya tempat untuk panel samping, dan tidak meneruskan permintaan dari latar extension.
// Jadi permintaan membuka panel dititipkan ke pufutara-isi.js di tab yang terbuka.
(() => {
    const panel = globalThis.chrome?.sidePanel;
    if (!panel) return;
    panel.open = async (options = {}) => {
        const found = await panel.getOptions(options.tabId ? { tabId: options.tabId } : {}).catch(() => ({}));
        const url = `http://pufu.localhost/sisi?k=PUFU_KUNCI&p=${encodeURIComponent(found.path || '')}`;
        for (const tab of await chrome.tabs.query({})) chrome.tabs.sendMessage(tab.id, { pufutaraSisi: url }).catch(() => {});
    };
})();
