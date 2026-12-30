/* Pola tegel dari bilah logo Kincir. Setiap blok 2x2 disusun menjadi kincir, bulatan, kelopak, atau ombak. */

const TEGEL_BLOCKS = { kincir: [0, 1, 3, 2], bulat: [3, 0, 2, 1], kelopak: [0, 1, 1, 0], ombak: [0, 0, 2, 2] };

/** Gambar pola ke dalam `box`. keep(x, y) antara 0 dan 1 menentukan seberapa penuh bagian itu. */
function drawTegel(box, { size = 56, seed = 1, keep = () => 1, blocks = Object.keys(TEGEL_BLOCKS) } = {}) {
    let state = seed * 2654435761 >>> 0;
    const random = () => { state = Math.imul(state ^ state >>> 15, 2246822519) + 1 >>> 0; return (state ^ state >>> 13) >>> 0; };
    const chance = () => random() % 1000 / 1000;
    const cols = Math.ceil(box.clientWidth / size / 2) * 2;
    const rows = Math.ceil(box.clientHeight / size / 2) * 2;
    let html = '';
    for (let y = 0; y < rows; y += 2) {
        for (let x = 0; x < cols; x += 2) {
            const turns = TEGEL_BLOCKS[blocks[random() % blocks.length]];
            const tone = random() % 4;
            const full = chance() < keep((x + 1) / cols, (y + 1) / rows);
            turns.forEach((turn, index) => {
                const [cx, cy] = [x + index % 2, y + (index >> 1)];
                if (!full) return;
                html += `<g class="ubin" style="--n:${cx + cy}" transform="translate(${cx * size} ${cy * size})"><path class="nada-${(tone + index) % 4}" style="--putar:${turn * 90}deg" d="M0 ${size}V0A${size} ${size} 0 0 1 ${size} ${size}Z"/></g>`;
            });
        }
    }
    box.innerHTML = `<svg width="${cols * size}" height="${rows * size}" aria-hidden="true">${html}</svg>`;
    box.style.setProperty('--ubin', `${size}px`);
}
const LOGO_MARK = `<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">${[1, .5, .72, .34].map((alpha, i) => `<path transform="rotate(${i * 90} 256 256)" opacity="${alpha}" d="M36 250V52a16 16 0 0 1 16-16A214 214 0 0 1 250 250Z"/>`).join('')}</svg>`;

/* Latar beranda. Semuanya digambar kode, jadi tidak menambah berkas gambar. */
const scene = (back, shapes) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">${shapes}</svg>`)}") center / cover no-repeat, ${back}`;
const blade = (x, y, size, turn, color, alpha) => `<path transform="translate(${x} ${y}) rotate(${turn}) scale(${size})" fill="${color}" fill-opacity="${alpha}" d="M-1 0V-.92a.08.08 0 0 1 .08-.08A.97.97 0 0 1 0 0Z"/>`;
const fan = (x, y, size, color, start = 0) => [.9, .34, .6, .2].map((alpha, n) => blade(x, y, size, start + n * 90, color, alpha)).join('');
const HOME_SCENES = {
    kipas: scene('linear-gradient(135deg, #14323a, #1f5a5c 60%, #d98e54)', fan(1230, 470, 420, '#ffe2bd', 18) + fan(250, 860, 250, '#8fd6c9', 40) + fan(620, 90, 120, '#ffe2bd', 65)),
    laut: scene('linear-gradient(#f3b27a, #d9736a 45%, #3f4a78)', '<circle cx="1120" cy="400" r="92" fill="#ffe9c4"/><path d="M0 480q200-60 400 0t400 0 400 0 400 0V900H0z" fill="#355a86"/><path d="M0 590q200-70 400 0t400 0 400 0 400 0V900H0z" fill="#27466f"/><path d="M-200 710q200-80 400 0t400 0 400 0 400 0 400 0V900H0z" fill="#193255"/>'),
    bukit: scene('linear-gradient(#a9c9d8, #e9dcc4 62%)', '<path d="M0 560 260 380l210 150 260-240 330 290 210-150 330 210V900H0z" fill="#7d9ea8"/><path d="M0 680q260-190 560-60t560-40 480 20V900H0z" fill="#4c7a72"/><path d="M0 790q420-160 820-40t780-60V900H0z" fill="#2b5450"/>'),
    aurora: scene('linear-gradient(#0a1026, #16244a)', '<path d="M-50 520C250 160 430 480 760 250s520-190 900 40v150c-380-220-560-60-880 150S260 420-50 700z" fill="#49e0a8" fill-opacity=".34"/><path d="M-50 380C300 80 520 360 820 170s500-120 830 20v90c-330-140-560-20-830 140S290 280-50 520z" fill="#9a7bff" fill-opacity=".32"/><path d="M0 800 220 640l180 110 240-190 260 210 220-140 480 200v70H0z" fill="#060a18"/>'),
    kota: scene('linear-gradient(#251a45, #7a3a6b 60%, #f08a5d)', '<path d="M0 620h120V480h110v180h90V400h130v240h80V540h150v90h70V330h120v310h90V460h140v190h70V520h160v110h90V430h110v210h70V900H0z" fill="#3a2350"/><path d="M0 730h90V600h140v140h120V560h90v190h150V640h110v100h130V580h120v160h140V620h100v130h150V600h120v140h140V900H0z" fill="#1a1030"/>'),
    fajar: 'linear-gradient(160deg, #2b2350, #8c3f5f 55%, #e08a4f)',
    laguna: 'linear-gradient(200deg, #0b3b45, #146d6b 60%, #5fae8e)',
    malam: 'radial-gradient(circle at 78% 18%, #33406e, #141a33 48%, #090c18)'
};
const HOME_BACKGROUNDS = { tegel: 'Tegel', polos: 'Polos', kertas: 'Kertas', kipas: 'Kipas', laut: 'Laut', bukit: 'Bukit', aurora: 'Aurora', kota: 'Kota', fajar: 'Fajar', laguna: 'Laguna', malam: 'Malam', gambar: 'Gambar sendiri' };
