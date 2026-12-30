/* Flow Browser - gerak masuk. Aturannya ada di AGENTS.md, bagian Gerak. */

const MOVE_MS = 520;

/** Mainkan gerak masuk sekali. Kelasnya dilepas lagi supaya isi yang digambar ulang tidak ikut bergerak. */
function moveIn(element) {
    clearTimeout(element.moving);
    element.classList.remove('masuk');
    void element.offsetWidth; // Memulai ulang gerak yang terpotong.
    element.classList.add('masuk');
    element.moving = setTimeout(() => element.classList.remove('masuk'), MOVE_MS);
}

/* Panel punya banyak pintu masuk, jadi yang dipantau perubahan tampilnya, bukan setiap pemanggilnya. */
document.addEventListener('DOMContentLoaded', () => {
    const shown = new Map();
    const visible = (element) => element.classList.contains('show') || (element.dataset.gerak !== 'show' && !element.classList.contains('hidden'));
    const observer = new MutationObserver((changes) => new Set(changes.map((change) => change.target)).forEach((element) => {
        const now = visible(element);
        if (now && !shown.get(element)) moveIn(element);
        shown.set(element, now);
    }));
    ['toolbar-menu-panel', 'dl-panel', 'dialog-overlay', 'permission-overlay'].forEach((id) => { $(id).dataset.gerak = 'show'; });
    ['toolbar-menu-panel', 'dl-panel', 'dialog-overlay', 'permission-overlay', 'profile-panel', 'ext-panel', 'clip-panel', 'tools-panel', 'site-panel', 'tabs-panel', 'bookmark-panel', 'shell-menu'].forEach((id) => {
        shown.set($(id), visible($(id)));
        observer.observe($(id), { attributes: true, attributeFilter: ['class'] });
    });
});
