/* Flow Browser - pemilih profil. Jendela ini menutup setelah satu profil dibuka. */
(() => {
    const waiting = new Map();
    let sequence = 0;
    const call = (method, ...args) => new Promise((resolve) => {
        waiting.set(++sequence, resolve);
        window.ipc.postMessage(JSON.stringify({ id: sequence, m: method, a: args }));
    });
    window.pufuReply = (id, value) => { waiting.get(id)?.(value); waiting.delete(id); };
    window.pufuEmit = (channel) => { if (channel === 'close-requested') call('window.close'); };
    const $ = (id) => document.getElementById(id);

    const dark = matchMedia('(prefers-color-scheme: dark)');
    const theme = () => document.body.classList.toggle('dark-theme', dark.matches);
    dark.addEventListener('change', theme);
    theme();

    const open = async (id) => { if (await call('profiles.open', id)) call('window.close'); };
    const form = (show) => {
        $('new').hidden = !show;
        $('more').hidden = show;
        (show ? $('name') : $('add')).focus();
    };

    call('profiles.list').then(({ items, picker }) => {
        $('ask').checked = picker;
        items.forEach((profile) => {
            const note = profile.open ? 'Sedang terbuka' : profile.locked ? 'Terkunci' : '';
            const row = makeProfileRow(profile, note, () => open(profile.id));
            // Panel kiri mengikuti profil yang disorot tetikus atau papan ketik.
            ['mouseenter', 'focus'].forEach((name) => row.addEventListener(name, () => {
                if (row.classList.contains('shown')) return;
                $('people').querySelector('.shown')?.classList.remove('shown');
                row.classList.add('shown');
                paintProfileStage($('stage'), profile, note || 'Tekan Enter untuk membuka');
            }));
            $('people').append(row);
        });
        $('people').addEventListener('keydown', (event) => {
            const step = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' }[event.key];
            if (step) { event.preventDefault(); document.activeElement[step]?.focus(); }
        });
        $('people').querySelector('button').focus();
    });

    $('brand').innerHTML = `${LOGO_MARK}Flow Browser`;
    $('add').addEventListener('click', () => form(true));
    $('cancel').addEventListener('click', () => form(false));
    $('new').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (await call('profiles.create', { name: $('name').value })) call('window.close');
        else $('name').focus();
    });
    $('guest').addEventListener('click', () => open('guest'));
    $('ask').addEventListener('change', () => call('profiles.setPicker', $('ask').checked));
    $('min').addEventListener('click', () => call('window.minimize'));
    $('close').addEventListener('click', () => call('window.close'));
})();
