// Terugblik: alleen op de dag zelf, als een eerdere editie precies op deze dag en maand viel. Op andere dagen niets.
// Vielen er meer op deze dag, dan de oudste.
function renderAgo() {
  const b = $('ago'),
    now = new Date(),
    e = EV.filter(
      (e) => e.d.getUTCMonth() === now.getMonth() && e.d.getUTCDate() === now.getDate() && e.d.getUTCFullYear() < now.getFullYear(),
    ).sort((x, y) => +x.d - +y.d)[0];
  b.hidden = !e;
  if (!e) return;
  const wat = e.dag || e.avond;
  b.replaceChildren(
    el('span', { class: 'muted' }, `Vandaag, ${now.getFullYear() - e.d.getUTCFullYear()} jaar geleden:`),
    el(
      'button',
      {
        type: 'button',
        onclick() {
          showRow(e.n);
        },
      },
      `editie ${e.n}` + (wat ? ` · ${wat}` : ''),
    ),
  );
}

// Maanstand van vandaag (gemiddelde maanmaand vanaf de nieuwe maan van 6 jan 2000; op ongeveer een halve dag nauwkeurig).
function drawMoon() {
  const p = ((Date.now() / 864e5 - 10962.76) % 29.530588) / 29.530588,
    k = Math.cos(2 * Math.PI * p),
    wax = p < 0.5,
    d = `M0 -12A12 12 0 0 ${wax ? 1 : 0} 0 12A${Math.abs(k) * 12} 12 0 0 ${k > 0 === wax ? 0 : 1} 0 -12Z`,
    c = svg('clipPath', { id: 'mc' }),
    g = svg('g', { 'clip-path': 'url(#mc)' });
  c.append(svg('path', { d }));
  (
    [
      [-4, -4, 3.2],
      [3, -1, 2.2],
      [-1, 5, 2.8],
      [5, 5, 1.5],
    ] satisfies [number, number, number][]
  ).forEach(([cx, cy, r]) => g.append(svg('circle', { cx, cy, r, class: 'sea' })));
  $('moon').replaceChildren(c, svg('circle', { r: 12, class: 'dim' }), svg('path', { d, class: 'on' }), g);
}
$('hero').addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && !fwCalm.matches) {
    const b = $('hero').getBoundingClientRect();
    $('hero').style.setProperty('--px', (((e.clientX - b.left) / b.width) * 2 - 1).toFixed(2));
  }
});

// Vuurwerk in de banner: een show bij openen rond de jaarwisseling, en altijd bij een tik op de lucht. Tekent alleen zolang er vonken zijn.
const fwCalm = matchMedia('(prefers-reduced-motion:reduce)');
let fwP: (Pijl | Vonk)[] = [],
  fwRaf = 0,
  fwDone = false,
  fwT = 0;
const FWC = ['#ffd28a', '#9be8d8', '#ffb3a1', '#c9b8ff', '#a9d8ff', '#ffffff'];
function fwLaunch(x: number, y: number) {
  if (fwCalm.matches || document.hidden) return;
  const h = $('hero').clientHeight,
    c = FWC[(Math.random() * FWC.length) | 0]!;
  fwP.push({ x: x + (Math.random() - 0.5) * 40, y: h * 0.8, tx: x, ty: y, c, k: 0, life: 0.75, age: 0 });
  if (!fwRaf) {
    fwT = performance.now();
    fwRaf = requestAnimationFrame(fwStep);
  }
}
function fwBurst(p: Pijl) {
  const n = 64,
    R = 70 + Math.random() * 60,
    ring = Math.random() < 0.35;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + Math.random() * 0.1,
      v = R * (ring ? 1 : 0.35 + Math.random() * 0.85);
    fwP.push({
      x: p.tx,
      y: p.ty,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      c: i % 5 ? p.c : '#fff',
      k: 1,
      life: 1.1 + Math.random() * 0.8,
      age: 0,
    });
  }
}
function fwStep(now: number) {
  const cv = $('fw'),
    g = cv.getContext('2d')!,
    r = Math.min(2, devicePixelRatio || 1),
    w = cv.clientWidth,
    h = cv.clientHeight,
    dt = Math.min(0.05, (now - fwT) / 1000);
  fwT = now;
  if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) {
    cv.width = Math.round(w * r);
    cv.height = Math.round(h * r);
  }
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  g.lineCap = 'round';
  const alive: (Pijl | Vonk)[] = [];
  for (const p of fwP) {
    p.age += dt;
    const f = p.age / p.life;
    if (f >= 1) {
      if (!p.k) fwBurst(p);
      continue;
    }
    let ox, oy;
    if (p.k) {
      const d = Math.exp(-2.2 * dt);
      p.vx *= d;
      p.vy = p.vy * d + 38 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ox = p.x - p.vx * 0.09;
      oy = p.y - p.vy * 0.09;
    } else {
      const e = 1 - (1 - f) ** 2,
        b = 1 - (1 - Math.max(0, f - 0.12)) ** 2;
      p.sx ??= p.x;
      p.sy ??= p.y;
      p.x = p.sx + (p.tx - p.sx) * e;
      p.y = p.sy + (p.ty - p.sy) * e;
      ox = p.sx + (p.tx - p.sx) * b;
      oy = p.sy + (p.ty - p.sy) * b;
    }
    g.globalAlpha = (p.k ? (1 - f) ** 1.3 : 0.8) * 0.95;
    g.strokeStyle = p.c;
    g.lineWidth = p.k ? 1.7 : 2;
    g.beginPath();
    g.moveTo(ox, oy);
    g.lineTo(p.x, p.y);
    g.stroke();
    alive.push(p);
  }
  // fwBurst voegt vonken toe aan fwP tijdens de lus; die lopen in dezelfde lus al mee
  fwP = alive;
  g.globalAlpha = 1;
  if (fwP.length) fwRaf = requestAnimationFrame(fwStep);
  else {
    fwRaf = 0;
    g.clearRect(0, 0, w, h);
  }
}
function fwShow() {
  if (fwDone) return;
  fwDone = true;
  if (fwCalm.matches) return;
  for (let i = 0; i < 11; i++)
    setTimeout(
      () => {
        const h = $('hero');
        if (!h.classList.contains('ny')) return;
        const w = h.clientWidth,
          s = w < 900;
        fwLaunch(w * (s ? 0.6 + Math.random() * 0.35 : 0.36 + Math.random() * 0.48), s ? 20 + Math.random() * 30 : 35 + Math.random() * 70);
      },
      600 + i * 650 + Math.random() * 250,
    );
}
$('hero').addEventListener('click', (e) => {
  if ((e.target as Element).closest('button')) return;
  const b = $('hero').getBoundingClientRect();
  fwLaunch(e.clientX - b.left, Math.max(16, e.clientY - b.top));
});

// De groep loopt onderaan over de brug: één figuurtje per organisator. Voorop een vlag, en de laatste komt er zoals altijd achteraan rennen.
function drawCrew() {
  const n = Math.min(byOrg.size, 24),
    gap = Math.min(8, 70 / Math.max(1, n));
  $('crew').replaceChildren(
    ...Array.from({ length: n }, (_, i) => {
      const last = i === n - 1 && n > 3,
        k = 73 + i * gap + (last ? 4 : 0),
        x = 660 + (k - 64) * 3.2 + k * (i % 2 ? 0.15 : 0.42),
        y = 170 + k * 0.72,
        z = k / 92,
        h = [17, 15.5, 18, 16, 17.5, 15][(i * 7) % 6]!,
        hip = -h * 0.45,
        sh = -h * 0.76,
        w = last ? 4.4 : 2.2;
      const g = svg('g', { style: `animation-delay:-${((i * 0.37) % 2.2).toFixed(2)}s` }),
        o = svg('g', {
          transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})scale(${(-z).toFixed(2)} ${z.toFixed(2)})${last ? ' rotate(9)' : ''}`,
        });
      g.append(
        svg('circle', { cx: 0.4, cy: -h + 1.2, r: 2.3, stroke: 'none' }),
        svg('path', { d: `M0 ${sh}V${hip}`, 'stroke-width': 4 }),
        svg('path', { d: `M0 ${hip}L${w} 0M0 ${hip}L${-w} ${last ? -2.4 : 0}`, fill: 'none' }),
      );
      g.append(
        svg('path', {
          fill: 'none',
          'stroke-width': 1.4,
          d:
            i === 0
              ? `M0 ${sh}L5 ${sh - 3}M5 ${sh + 3}V${-h - 13}`
              : i % 5 === 2
                ? `M0 ${sh}L-4 ${-h - 3}M0 ${sh}L4 ${-h - 3}`
                : `M0 ${sh}L${last ? 5 : 3.4} ${hip}M0 ${sh}L-3.4 ${hip + (last ? -3 : 0)}`,
        }),
      );
      if (i === 0) g.append(svg('path', { d: `M5 ${-h - 13}l-13 3.5 13 4z`, stroke: 'none', fill: 'var(--feest)' }));
      o.append(g);
      return o;
    }),
  );
}

// Sfeer van de banner: het seizoen van de volgende editie (zonder datum: het seizoen van nu). Rond de jaarwisseling geen seizoen maar vuurwerk.
const SEIZOENEN = ['winter', 'lente', 'zomer', 'herfst'],
  DEELTJES: Record<string, number> = { winter: 38, lente: 20, zomer: 16, herfst: 20 };
let sfeer: string | null = null;
const seizoen = (d: Date) => SEIZOENEN[Math.floor(((d.getUTCMonth() + 1) % 12) / 3)]!;
function drawSfeer(z: string) {
  if (z === sfeer) return;
  sfeer = z;
  SEIZOENEN.forEach((x) => $('hero').classList.toggle('s-' + x, x === z));
  const u = (a: number, b: number) => a + Math.random() * (b - a),
    kleur = ['#e2812f', '#c4491f', '#f0b34a'];
  $('deel').replaceChildren(
    ...Array.from({ length: DEELTJES[z] || 0 }, (_, i) => {
      const w = z === 'winter',
        o = z === 'zomer',
        d = o ? u(3, 7) : w ? u(11, 22) : u(13, 24);
      return el('i', {
        style: `--x:${u(o ? 35 : -5, 100).toFixed(1)}%;--y:${u(45, 72).toFixed(0)}%;--s:${(w ? u(2, 5) : o ? 2.5 : u(6, 10)).toFixed(1)}px;--d:${d.toFixed(1)}s;--w:-${u(0, d).toFixed(1)}s;--dx:${u(o ? -25 : 20, o ? 25 : w ? 70 : 150).toFixed(0)}px;--rt:${w ? 0 : u(300, 900).toFixed(0)}deg;--c:${kleur[i % 3]}`,
      });
    }),
  );
}
