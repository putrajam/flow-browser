/* Mengubah ketikan jadi alamat web. Dipakai kotak alamat dan beranda. Hasil '' berarti cari di web. */

function toAddress(input) {
    const text = String(input || '').trim();
    if (/^https?:\/\/[^\s/]/i.test(text)) return text;

    // "nas/" adalah nama perangkat di jaringan, "nas" saja berarti mencari.
    if (/^[a-z][\w-]*\/\S*$/i.test(text)) return `http://${text}`;

    const parts = text.match(/^(\[[\da-f:.]+\]|[^\s:/?#@[\]]+)(:\d{1,5})?([/?#]\S*)?$/i);
    if (!parts) return '';
    const [, host, port] = parts;

    // Perangkat di jaringan sendiri (router, printer, server lokal) umumnya hanya melayani http.
    const isIp = host.startsWith('[') || (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host.split('.').every((part) => part <= 255));
    const isLocalName = /^(.+\.)?localhost$|\.(local|lan|home|internal|intranet|test|home\.arpa)$/i.test(host);
    const isNameWithPort = Boolean(port) && /^[\w.-]*[a-z][\w.-]*$/i.test(host);
    if (isIp || isLocalName || isNameWithPort) return `${port === ':443' ? 'https' : 'http'}://${text}`;

    return /\.([a-z]{2,}|xn--[\w-]+)$/i.test(host) ? `https://${text}` : '';
}

/** 'komputer' untuk server di komputer ini, 'jaringan' untuk perangkat di jaringan sendiri, '' untuk internet. */
function localKind(url) {
    let host = '';
    try { host = new URL(url).hostname.replace(/^\[|\]$/g, ''); } catch (error) { return ''; }
    if (/^((.+\.)?localhost|127(\.\d+){3}|::1)$/.test(host)) return 'komputer';
    const lan = /^(10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|169\.254(\.\d+){2}|f[cd][\da-f]{2}:.*|fe80:.*)$/;
    return lan.test(host) || !/[.:]/.test(host) || /\.(local|lan|home|internal|intranet|test|home\.arpa)$/.test(host) ? 'jaringan' : '';
}
