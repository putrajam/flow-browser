// Pelari skrip pengguna. S = keterangan skrip, run = isi skrip. Dunia terpisah punya jembatan `pufuGM_<id>`; dunia halaman tidak.
(function (S, run) {
    const escape = (text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    const matches = (pattern) => {
        if (pattern === '<all_urls>' || pattern === '*') return /^https?:/.test(location.href);
        if (/^\/.*\/$/.test(pattern)) { try { return new RegExp(pattern.slice(1, -1), 'i').test(location.href); } catch (error) { return false; } }
        const parts = pattern.match(/^(\*|https?):\/\/(\*|\*\.[^/*]+|[^/*]+)(\/.*)$/);
        if (!parts) return new RegExp(`^${escape(pattern)}$`).test(location.href);
        const [, scheme, host, path] = parts;
        const hostOk = host === '*' || (host.startsWith('*.') ? location.hostname === host.slice(2) || location.hostname.endsWith(host.slice(1)) : location.host === host || location.hostname === host);
        return /^https?:$/.test(location.protocol) && (scheme === '*' || `${scheme}:` === location.protocol) && hostOk && new RegExp(`^${escape(path)}$`).test(location.pathname + location.search);
    };
    if (S.noframes && window.top !== window.self) return;
    if (![...S.match, ...S.include].some(matches) || S.exclude.some(matches)) return;

    const bridge = globalThis[`pufuGM_${S.id}`];
    const waiting = new Map();
    let sequence = 0;
    const post = (data) => bridge?.(JSON.stringify(data));
    const ask = (data) => new Promise((resolve) => { waiting.set(++sequence, resolve); post({ ...data, n: sequence }); });
    if (bridge) globalThis.pufuReply = (n, value) => { waiting.get(n)?.(value); waiting.delete(n); };

    let values = {};
    const info = { script: { name: S.name, version: S.version, description: S.description, matches: S.match, grant: S.grant }, scriptHandler: 'Pufutara', version: '1' };
    const addStyle = (css) => {
        const style = document.createElement('style');
        style.textContent = css;
        (document.head || document.documentElement).append(style);
        return style;
    };
    const getValue = (key, fallback) => (Object.hasOwn(values, key) ? structuredClone(values[key]) : fallback);
    const setValue = (key, value) => { values[key] = value; post({ c: 'set', key: String(key), value }); };
    const deleteValue = (key) => { delete values[key]; post({ c: 'del', key: String(key) }); };
    const request = (details) => {
        let live = true;
        const url = new URL(details.url, location.href).href;
        const headers = Object.entries(details.headers || {}).map(([name, value]) => [name, String(value)]);
        const done = new Promise((resolve, reject) => {
            ask({ c: 'xhr', method: details.method || 'GET', url, headers, body: details.data == null ? '' : String(details.data) }).then((reply) => {
                if (!live) return;
                if (reply.error) { const failure = { status: 0, error: reply.error, readyState: 4 }; details.onerror?.(failure); details.onloadend?.(failure); reject(failure); return; }
                const bytes = Uint8Array.from(atob(reply.body), (char) => char.charCodeAt(0));
                const responseText = new TextDecoder().decode(bytes);
                const type = details.responseType;
                let response = responseText;
                if (type === 'arraybuffer') response = bytes.buffer;
                if (type === 'blob') response = new Blob([bytes]);
                if (type === 'json') { try { response = JSON.parse(responseText); } catch (error) { response = null; } }
                const result = { readyState: 4, status: reply.status, statusText: '', finalUrl: reply.url, responseHeaders: reply.headers, responseText, response, context: details.context };
                details.onreadystatechange?.(result); details.onload?.(result); details.onloadend?.(result); resolve(result);
            });
        });
        done.catch(() => { });
        return Object.assign(done, { abort: () => { live = false; details.onabort?.(); } });
    };
    const openInTab = (url, options) => post({ c: 'open', url: new URL(url, location.href).href, background: options === true || options?.active === false });
    const setClipboard = (text) => navigator.clipboard.writeText(String(text));
    const notification = (details, title) => post({ c: 'toast', text: typeof details === 'string' ? `${title || S.name}: ${details}` : `${details.title || S.name}: ${details.text || ''}` });
    const later = (work) => (...args) => Promise.resolve(work(...args));
    const GM = { info, addStyle: later(addStyle), getValue: later(getValue), setValue: later(setValue), deleteValue: later(deleteValue), listValues: later(() => Object.keys(values)), xmlHttpRequest: request, openInTab: later(openInTab), setClipboard: later(setClipboard), notification: later(notification), registerMenuCommand: later(() => { }) };
    // shortcut: menu perintah belum tampil, dan unsafeWindow di dunia terpisah tidak melihat variabel halaman; tambah kalau ada skrip yang butuh.
    const start = () => run.call(window, GM, info, addStyle, getValue, setValue, deleteValue, () => Object.keys(values), request, openInTab, setClipboard, notification, () => 0, console.log, window);

    const stored = S.grant.some((grant) => /^GM[._](get|list)Value/.test(grant));
    const ready = stored ? ask({ c: 'values' }).then((saved) => { values = saved || {}; }) : null;
    const go = () => (ready ? ready.then(start) : start());
    if (S.runAt === 'document-start') {
        // Saat dokumen baru dibuat, <html> belum tentu ada.
        if (document.documentElement) go();
        else new MutationObserver((_, watcher) => { if (document.documentElement) { watcher.disconnect(); go(); } }).observe(document, { childList: true });
    } else if (document.readyState !== 'loading') go();
    else if (S.runAt === 'document-end' || S.runAt === 'document-body') document.addEventListener('DOMContentLoaded', go, { once: true });
    else document.addEventListener('DOMContentLoaded', () => setTimeout(go), { once: true });
})