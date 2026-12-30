// Berjalan di frame teratas tiap halaman. Halaman tidak dipercaya: Rust memeriksa alamat pengirim sendiri.
(() => {
    if (window.top !== window.self) return;
    const send = (data) => window.ipc.postMessage(JSON.stringify(data));

    // Ctrl+klik dan klik tengah membuka tab di latar. Mesin web tidak memberi tahu Rust bagaimana tautannya diklik.
    ['click', 'auxclick'].forEach((name) => addEventListener(name, (event) => {
        if (event.isTrusted && !event.shiftKey && (event.button === 1 || (event.button === 0 && (event.ctrlKey || event.metaKey)))) window.ipc.postMessage('latar');
    }, true));

    // Gambar yang mengabaikan kursor tidak punya menu gambar. Dibuat bisa disentuh selama mesin web menyusun menunya.
    addEventListener('contextmenu', ({ isTrusted, defaultPrevented, target, clientX: x, clientY: y }) => {
        if (!isTrusted || defaultPrevented || !target.querySelectorAll || target.closest('img, video, canvas, input, textarea, [contenteditable]')) return;
        const image = [...target.querySelectorAll('img')].slice(0, 200).find((item) => {
            const box = item.getBoundingClientRect();
            return x >= box.left && x < box.right && y >= box.top && y < box.bottom && getComputedStyle(item).pointerEvents === 'none' && getComputedStyle(item).visibility === 'visible';
        });
        if (!image) return;
        const before = image.style.getPropertyValue('pointer-events'), rank = image.style.getPropertyPriority('pointer-events');
        image.style.setProperty('pointer-events', 'auto', 'important');
        setTimeout(() => { if (before) image.style.setProperty('pointer-events', before, rank); else image.style.removeProperty('pointer-events'); });
    });

    if (location.origin === 'http://pufu.localhost') {
        window.addEventListener('pufu-send', ({ detail }) => send(detail));
        return;
    }
    if (!/^https?:$/.test(location.protocol)) return;

    const usernameFor = (password) => {
        const fields = [...(password.form || document).querySelectorAll('input')]
            .filter((input) => ['text', 'email', 'tel'].includes(input.type) && input.offsetParent !== null);
        const before = fields.filter((input) => input.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING);
        return before.at(-1) || fields[0] || null;
    };
    const start = () => {
        const password = [...document.querySelectorAll('input[type=password]')].find((input) => input.offsetParent !== null);
        if (password && !password.value) send({ t: 'match' });
        // shortcut: login yang dikirim lewat fetch tanpa submit tidak tertangkap; tambah pemantau klik kalau diminta.
        document.addEventListener('submit', (event) => {
            const filled = [...(event.target.querySelectorAll?.('input[type=password]') || [])].find((input) => input.value);
            if (filled) send({ t: 'capture', username: usernameFor(filled)?.value || '', password: filled.value });
        }, true);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
