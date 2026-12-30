// Ditambahkan Pufutara: lihat pufutara-sisi.js.
chrome.runtime.onMessage.addListener((message) => {
    if (message?.pufutaraSisi) fetch(message.pufutaraSisi, { method: 'POST', mode: 'no-cors' }).catch(() => {});
});
