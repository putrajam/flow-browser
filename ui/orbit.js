/* Orbit Dodge - permainan kecil di halaman tanpa internet. Dipakai juga oleh web Flow Browser. */

function mountOrbitGame(root) {
    const SIZE = 400;
    const ORBIT = 112;
    const PLAYER = 8;

    root.innerHTML = `
        <canvas class="orbit-canvas" aria-label="Permainan Orbit Dodge"></canvas>
        <div class="orbit-score"><span data-score>0</span><span data-best></span></div>
        <button class="orbit-start" type="button">Main Orbit Dodge</button>
    `;

    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const scoreEl = root.querySelector('[data-score]');
    const bestEl = root.querySelector('[data-best]');
    const startBtn = root.querySelector('.orbit-start');

    let best = Number(localStorage.getItem('orbit-dodge-best')) || 0;
    let running = false;
    let destroyed = false;
    let angle = -Math.PI / 2;
    let direction = 1;
    let score = 0;
    let spawnTimer = 0;
    let obstacles = [];
    let last = 0;

    const showBest = () => { bestEl.textContent = best ? `Terbaik ${best}` : ''; };

    function start() {
        running = true;
        angle = -Math.PI / 2;
        direction = 1;
        score = 0;
        spawnTimer = 0;
        obstacles = [];
        last = performance.now();
        startBtn.hidden = true;
        requestAnimationFrame(tick);
    }

    function end() {
        running = false;
        best = Math.max(best, Math.floor(score));
        localStorage.setItem('orbit-dodge-best', String(best));
        showBest();
        startBtn.textContent = 'Main lagi';
        startBtn.hidden = false;
    }

    function update(delta) {
        const level = Math.min(10, Math.floor(score / 120));
        angle += direction * (2.8 + level * 0.18) * delta;
        score += delta * 18;
        spawnTimer -= delta;
        scoreEl.textContent = Math.floor(score);

        if (spawnTimer <= 0) {
            for (let i = 0; i < Math.min(5, 1 + Math.floor(level / 2)); i += 1) {
                obstacles.push({
                    angle: Math.random() * Math.PI * 2,
                    distance: 280,
                    speed: 132 + level * 12 + Math.random() * (28 + level * 5),
                    size: 7 + Math.random() * 6
                });
            }
            spawnTimer = Math.max(0.22, 0.78 - level * 0.05);
        }

        obstacles.forEach((item) => { item.distance -= item.speed * delta; });
        obstacles = obstacles.filter((item) => item.distance > 8);

        const px = Math.cos(angle) * ORBIT;
        const py = Math.sin(angle) * ORBIT;
        const hit = obstacles.some((item) => Math.hypot(
            Math.cos(item.angle) * item.distance - px,
            Math.sin(item.angle) * item.distance - py
        ) <= item.size + PLAYER + 2);
        if (hit) end();
    }

    function dot(x, y, radius, color) {
        ctx.beginPath();
        ctx.fillStyle = color;
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
    }

    function draw() {
        const side = Math.round((canvas.clientWidth || SIZE) * (window.devicePixelRatio || 1));
        if (canvas.width !== side) {
            canvas.width = side;
            canvas.height = side;
        }
        ctx.setTransform(side / SIZE, 0, 0, side / SIZE, side / 2, side / 2);
        ctx.clearRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);

        ctx.beginPath();
        ctx.strokeStyle = 'rgba(255,255,255,.22)';
        ctx.lineWidth = 1.5;
        ctx.arc(0, 0, ORBIT, 0, Math.PI * 2);
        ctx.stroke();

        dot(0, 0, 10, '#fff');
        obstacles.forEach((item) => dot(Math.cos(item.angle) * item.distance, Math.sin(item.angle) * item.distance, item.size, '#a3a3a3'));
        dot(Math.cos(angle) * ORBIT, Math.sin(angle) * ORBIT, PLAYER, '#fff');
    }

    function tick(now) {
        if (destroyed) return;
        update(Math.min((now - last) / 1000, 0.033));
        last = now;
        draw();
        if (running) requestAnimationFrame(tick);
    }

    function onKey(event) {
        if (event.code !== 'Space' || !root.offsetParent) return;
        if (event.target.closest('input, textarea, select, button, a')) return;
        event.preventDefault();
        if (running) direction *= -1;
        else start();
    }

    startBtn.addEventListener('click', () => {
        startBtn.blur();
        start();
    });
    canvas.addEventListener('pointerdown', () => { if (running) direction *= -1; });
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', draw);

    showBest();
    requestAnimationFrame(draw);

    return () => {
        destroyed = true;
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', draw);
    };
}
