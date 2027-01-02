// Actuele gegevens; render() vult ze en tekent alles opnieuw.
let EV: Editie[] = [],
  byOrg = new Map<string, Editie[]>(),
  maxGap: Gat | null = null;
const state: { type: Soort | null; org: string | null } = { type: null, org: null };

function drawTimeline() {
  const s = $('timeline');
  s.replaceChildren();
  if (!EV.length) return;
  const W = Math.max(280, s.clientWidth || s.parentElement!.clientWidth || 600),
    small = W < 560,
    r = small ? 7 : 10,
    pad = small ? 10 : 30;
  s.setAttribute('viewBox', `0 0 ${W} 120`);
  const y0 = Math.min(...EV.map((e) => e.d.getUTCFullYear())),
    y1 = Math.max(...EV.map((e) => e.d.getUTCFullYear())) + 1,
    t0 = Date.UTC(y0, 0, 1),
    t1 = Date.UTC(y1, 0, 1),
    x = (d: Date | number) => pad + ((+d - t0) / (t1 - t0)) * (W - 2 * pad);
  s.append(svg('line', { x1: pad, x2: W - pad, y1: 70, y2: 70, stroke: 'var(--line)', 'stroke-width': 2 }));
  for (let y = y0; y <= y1; y++) {
    const px = x(Date.UTC(y, 0, 1));
    s.append(svg('line', { x1: px, x2: px, y1: 62, y2: 78, stroke: 'var(--line)', 'stroke-width': 2 }));
    if (y < y1)
      s.append(
        svg('text', { x: px + (x(Date.UTC(y + 1, 0, 1)) - px) / 2, y: 114, 'text-anchor': 'middle' }, small ? "'" + String(y).slice(2) : y),
      );
  }
  if (maxGap && maxGap.d > 0) {
    const xa = x(maxGap.a.d),
      xb = x(maxGap.b.d);
    s.append(
      svg('path', {
        d: `M${xa + r + 3} 30 H${xb - r - 3}`,
        stroke: 'var(--muted)',
        'stroke-width': 1.5,
        'stroke-dasharray': '4 4',
        fill: 'none',
      }),
    );
    s.append(svg('text', { x: (xa + xb) / 2, y: 20, 'text-anchor': 'middle' }, small ? `${maxGap.d} dagen` : `${maxGap.d} dagen pauze`));
  }
  const lanes = [70, 50, 90],
    lastX = [-1e9, -1e9, -1e9];
  EV.forEach((e) => {
    const px = x(e.d);
    let L = lanes.findIndex((_, i) => px - lastX[i]! >= 2 * r + 1);
    if (L < 0) L = 0;
    lastX[L] = px;
    const cy = lanes[L]!;
    if (L) s.append(svg('line', { x1: px, x2: px, y1: 70, y2: cy, stroke: 'var(--line)', 'stroke-width': 1.5 }));
    const g = svg('g', {}),
      c = svg('circle', { cx: px, cy, r, fill: TC[e.tk], stroke: 'var(--card)', 'stroke-width': 2 });
    g.append(c, iconG(e.tk, px, cy, r * 1.1), svg('title', {}, `Editie ${e.n} · ${fmt(e.d)} · ${e.type} · ${e.orgs.join(', ')}`));
    s.append(g);
  });
}

// Verticale tijdlijn (alleen zichtbaar op brede schermen): jaren van boven naar onder, stip per editie met nummer,
// geplande edities met bekende datum als open stip, een streepje voor vandaag. Klik op een stip = naar die rij in de tabel.
function drawVTimeline() {
  const s = $('vtimeline');
  if (!s || !s.clientHeight) {
    return;
  }
  s.replaceChildren();
  if (!EV.length) return;
  const W = s.clientWidth || 130,
    H = s.clientHeight,
    top = 10,
    bot = 14,
    lx = 34,
    cx = 52;
  const plan = PLANNED.map((p) => ({ p, w: parseWhen(p.when) })).filter((x): x is { p: Gepland; w: { d: Date; exact: boolean } } => !!x.w?.d);
  const now = new Date(),
    today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dates = [...EV.map((e) => +e.d), ...plan.map((x) => +x.w.d), today];
  const y0 = new Date(Math.min(...dates)).getUTCFullYear(),
    y1 = new Date(Math.max(...dates)).getUTCFullYear() + 1,
    t0 = Date.UTC(y0, 0, 1),
    t1 = Date.UTC(y1, 0, 1);
  const y = (t: number) => top + ((t - t0) / (t1 - t0)) * (H - top - bot);
  s.setAttribute('viewBox', `0 0 ${W} ${H}`);
  s.append(svg('line', { x1: cx, x2: cx, y1: top, y2: H - bot, stroke: 'var(--line)', 'stroke-width': 2 }));
  for (let yr = y0; yr <= y1; yr++) {
    const py = y(Date.UTC(yr, 0, 1));
    s.append(svg('line', { x1: cx - 6, x2: cx + 6, y1: py, y2: py, stroke: 'var(--line)', 'stroke-width': 2 }));
    if (yr < y1)
      s.append(svg('text', { x: lx - 4, y: (py + y(Date.UTC(yr + 1, 0, 1))) / 2 + 4, 'text-anchor': 'end', class: 'yr' }, String(yr)));
  }
  if (maxGap && maxGap.d > 0) {
    const ya = y(+maxGap.a.d),
      yb = y(+maxGap.b.d),
      gx = cx + 26;
    s.append(
      svg('path', {
        d: `M${gx} ${ya + 9} V${yb - 9}`,
        stroke: 'var(--muted)',
        'stroke-width': 1.5,
        'stroke-dasharray': '3 4',
        fill: 'none',
      }),
    );
    s.append(svg('text', { x: gx + 4, y: (ya + yb) / 2 - 2 }, `${maxGap.d}`));
    s.append(svg('text', { x: gx + 4, y: (ya + yb) / 2 + 11 }, 'dagen'));
  }
  {
    const ty = y(today);
    s.append(svg('line', { x1: cx - 12, x2: cx + 12, y1: ty, y2: ty, stroke: 'var(--accent)', 'stroke-width': 2 }));
    s.append(
      svg('text', { x: cx - 16, y: ty + 4, 'text-anchor': 'end', style: 'fill:var(--accent);font-weight:600;font-size:10px' }, 'nu'),
    );
  }
  plan.forEach(({ p, w }) => {
    const g = svg('g', {});
    g.append(
      svg('circle', { cx, cy: y(+w.d), r: 6, fill: 'var(--card)', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-dasharray': '3 2' }),
      svg('title', {}, `Editie ${p.n} (${isPast(p) ? 'geweest' : 'gepland'}) · ${p.when} · ${p.orgs.join(' + ')}`),
      svg('text', { x: cx + 12, y: y(+w.d) + 4 }, String(p.n)),
    );
    s.append(g);
  });
  let lastY = -99;
  EV.forEach((e) => {
    const py = y(+e.d),
      g = svg('g', {
        class: 'ed',
        tabindex: '0',
        role: 'button',
        'aria-label': `Editie ${e.n}, ${fmt(e.d)}, ${e.orgs.join(' + ')}. Toon in de lijst.`,
      });
    g.append(
      svg('circle', { cx, cy: py, r: 8, fill: TC[e.tk], stroke: 'var(--card)', 'stroke-width': 2 }),
      iconG(e.tk, cx, py, 9),
      svg('title', {}, `Editie ${e.n} · ${fmt(e.d)} · ${e.type} · ${e.orgs.join(' + ')}`),
    );
    if (py - lastY >= 11) {
      g.append(svg('text', { x: cx + 14, y: py + 4 }, String(e.n)));
      lastY = py;
    }
    const go = () => showRow(e.n);
    g.addEventListener('click', go);
    g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        go();
      }
    });
    s.append(g);
  });
}
function showRow(n: number) {
  if (state.type || state.org) {
    state.type = null;
    state.org = null;
    renderList();
  }
  const r = $(`ed-${n}`);
  if (!r) return;
  const li = r.closest('li')!;
  if (li.hidden) {
    let h: HTMLElement | null = li;
    while (h && !h.classList.contains('yr')) h = h.previousElementSibling as HTMLElement | null;
    if (h) closedGroups.delete(h.dataset.g!);
    applyFolds();
  }
  r.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  r.classList.remove('flash');
  void r.offsetWidth;
  r.classList.add('flash');
  setTimeout(() => r.classList.remove('flash'), 1600);
}
