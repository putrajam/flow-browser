// Iklan YouTube datang di dalam data videonya sendiri, jadi dibuang sebelum pemutar membacanya.
// shortcut: bergantung nama kolom milik YouTube; perbarui daftarnya kalau iklan muncul lagi.
{
    const drop = (data) => {
        if (data && typeof data === 'object') for (const part of [data, data.playerResponse]) if (part && typeof part === 'object') for (const key of ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams']) delete part[key];
        return data;
    };
    const { parse } = JSON, { json } = Response.prototype;
    JSON.parse = function (...args) { return drop(Reflect.apply(parse, this, args)); };
    Response.prototype.json = function (...args) { return Reflect.apply(json, this, args).then(drop); };
    let first = drop(window.ytInitialPlayerResponse);
    try { Object.defineProperty(window, 'ytInitialPlayerResponse', { configurable: true, get: () => first, set: (value) => { first = drop(value); } }); } catch { /* sudah dipasang halaman */ }
}
