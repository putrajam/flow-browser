/* Isi "foto" polaroid untuk halaman error. Dipakai juga oleh web Flow Browser. */

const photoSvg = (body) => `<svg viewBox="0 0 200 165" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const PHOTOS = {
    missing: { art: '<b class="photo-text">404</b>', caption: 'foto yang hilang' },
    dns: {
        art: photoSvg('<path d="M100 145V38"/><path d="M52 46h84l16 13-16 13H52z"/><path d="M148 84H76L60 96l16 12h72z"/><path d="M70 145h60"/><path d="M82 59h34M92 96h34" stroke-dasharray="3 9"/>'),
        caption: 'papan jalannya kosong'
    },
    refused: {
        art: photoSvg('<path d="M58 145V30h84v115"/><path d="M42 145h116"/><path d="M78 74h44v26H78z"/><path d="M88 74l12-16 12 16"/><path d="M86 87h28"/><circle cx="129" cy="112" r="3"/>'),
        caption: 'pintunya ditutup'
    },
    timeout: {
        art: photoSvg('<path d="M68 26h64M68 142h64"/><path d="M75 26c0 32 21 40 21 58s-21 26-21 58M125 26c0 32-21 40-21 58s21 26 21 58"/><path d="M84 134c4-13 11-16 16-16s12 3 16 16"/><path d="M100 88v20" stroke-dasharray="1 8"/>'),
        caption: 'nunggunya kelamaan'
    },
    cert: {
        art: photoSvg('<rect x="58" y="76" width="84" height="62" rx="8"/><path d="M74 76V56a26 26 0 0 1 50-10"/><path d="M100 98v18"/><path d="M142 34l12-10M148 50h16"/>'),
        caption: 'gemboknya nggak cocok'
    },
    server: {
        art: photoSvg('<rect x="52" y="78" width="96" height="28" rx="5"/><rect x="52" y="112" width="96" height="28" rx="5"/><path d="M66 92h.1M78 92h.1M66 126h.1M78 126h.1" stroke-width="6"/><path d="M84 64c-8-10 8-14 0-26M104 64c-8-10 8-14 0-26M124 64c-8-10 8-14 0-26"/>'),
        caption: 'servernya lagi pusing'
    },
    blocked: {
        art: photoSvg('<path d="M100 26l44 17v38c0 32-21 48-44 58-23-10-44-26-44-58V43z"/><path d="M82 66l36 36M118 66l-36 36"/>'),
        caption: 'nggak boleh lewat'
    },
    site: { art: photoSvg('<rect x="58" y="76" width="84" height="62" rx="8"/><path d="M74 76V56a26 26 0 0 1 52 0v20"/><path d="M100 98v18"/>'), caption: 'digembok pemiliknya' },
    focus: { art: photoSvg('<path d="M68 26h64M68 142h64"/><path d="M75 26c0 32 21 40 21 58s-21 26-21 58M125 26c0 32-21 40-21 58s21 26 21 58"/><path d="M84 134c4-13 11-16 16-16s12 3 16 16"/><path d="M100 88v20" stroke-dasharray="1 8"/>'), caption: 'sebentar lagi kok' },
    crash: { art: '<b class="photo-text">Aduh</b>', caption: 'yah, sobek', torn: true },
    generic: {
        art: photoSvg('<path d="M18 92h42c12 0 12-22 24-22h6"/><path d="M90 54h16v32H90z"/><path d="M106 62h10M106 78h10"/><path d="M182 100h-24c-10 0-8-24-18-24"/><path d="M140 60h-8v32h8z"/><path d="M121 44l3-9M130 46l7-7"/>'),
        caption: 'kabelnya lepas'
    }
};

function makePolaroid(kind) {
    const photo = PHOTOS[kind] || PHOTOS.generic;
    const figure = document.createElement('figure');
    figure.className = `polaroid${photo.torn ? ' torn' : ''}`;
    figure.innerHTML = `<div class="photo">${photo.art}</div><figcaption>${photo.caption}</figcaption>`;
    return figure;
}
