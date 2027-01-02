// De grafieken rechts op de pagina. Elke functie tekent er één opnieuw uit EV, PLANNED en byOrg.

/** Soort activiteit. */
function drawTypes() {
  const c = count(EV, (e) => e.tk),
    mx = Math.max(...c.values());
  $('types').replaceChildren();
  TYPES.forEach(([t]) => {
    $('types').append(
      el(
        'div',
        { class: 'row' },
        el('span', {}, el('i', { class: 'dot', style: `background:${TC[t]}` }), t),
        el('div', { class: 'bar' }, el('i', { style: `width:${((c.get(t) || 0) / mx) * 100}%;background:${TC[t]}` })),
        el('span', { class: 'num' }, String(c.get(t) || 0)),
      ),
    );
  });
}

/** Raster maand x jaar: elke editie als vakje, gepland met stippellijn. Geplande datums ver vooruit (typefout in het jaar) tellen niet mee. */
function drawMonths(d0: Date, d1: Date) {
  const kids = [el('div', {})],
    by = new Map<number, { n: number; t: string; c?: string }[]>(),
    put = (d: Date, x: { n: number; t: string; c?: string }) => {
      const k = d.getUTCFullYear() * 12 + d.getUTCMonth();
      if (!by.has(k)) by.set(k, []);
      by.get(k)!.push(x);
    };
  MND.forEach((m) => kids.push(el('div', { class: 'mh', 'aria-hidden': 'true' }, m[0]!)));
  EV.forEach((e) => put(e.d, { n: e.n, c: TC[e.tk], t: `Editie ${e.n} · ${fmt(e.d)} · ${e.type} · ${e.orgs.join(' + ')}` }));
  let yMax = d1.getUTCFullYear();
  const lim = Math.max(yMax, new Date().getFullYear()) + 2;
  PLANNED.forEach((p) => {
    const w = parseWhen(p.when);
    if (!w || !w.d || w.d < d0 || w.d.getUTCFullYear() > lim) return;
    yMax = Math.max(yMax, w.d.getUTCFullYear());
    put(w.d, { n: p.n, t: `Editie ${p.n} (${isPast(p) ? 'geweest' : 'gepland'}) · ${p.when} · ${p.orgs.join(' + ')}` });
  });
  for (let y = d0.getUTCFullYear(); y <= yMax; y++) {
    kids.push(el('div', { class: 'yh', 'aria-hidden': 'true' }, String(y)));
    for (let m = 0; m < 12; m++)
      kids.push(
        el(
          'div',
          { class: 'c' },
          ...(by.get(y * 12 + m) || []).map((x) =>
            el(
              'button',
              {
                type: 'button',
                class: x.c ? '' : 'pl',
                style: x.c ? `--c:${x.c}` : '',
                title: x.t,
                'aria-label': `${x.t}. Toon in de lijst.`,
                onclick() {
                  showRow(x.n);
                },
              },
              String(x.n),
            ),
          ),
        ),
      );
  }
  $('ym').replaceChildren(...kids);
}

/** Raster: rij per organisator (volgorde van eerste beurt, geen ranglijst), kolom per editie. */
function drawOrgs() {
  const g = $('orgs'),
    order = [...byOrg].sort((a, b) => a[1][0]!.n - b[1][0]!.n || a[0].localeCompare(b[0], 'nl')),
    cols = [...EV].sort((a, b) => a.n - b.n);
  g.style.setProperty('--n', String(cols.length));
  const kids = [el('div', { 'aria-hidden': 'true' })];
  cols.forEach((e, i) => {
    const y = e.d.getUTCFullYear(),
      newY = i === 0 || cols[i - 1]!.d.getUTCFullYear() !== y;
    kids.push(
      el(
        'div',
        { class: 'hd' + (newY && i ? ' yr' : ''), 'aria-hidden': 'true', title: `Editie ${e.n} · ${fmt(e.d)}` },
        e.n === 1 || e.n % 5 === 0 ? String(e.n) : '',
      ),
    );
  });
  order.forEach(([o, ev]) => {
    const set = new Set(ev.map((e) => e.n));
    kids.push(
      el(
        'div',
        {},
        el(
          'button',
          {
            class: 'orgbtn',
            type: 'button',
            'data-org': o,
            title: `${o}: editie ${lijst(ev.map((e) => e.n))}`,
            'aria-label': `${o}, organiseerde editie ${lijst(ev.map((e) => e.n))}. Filter de lijst.`,
            onclick() {
              state.org = state.org === o ? null : o;
              renderList();
              if (state.org)
                document.querySelector('.listcard')!.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth',
                  block: 'start',
                });
            },
          },
          avatar(o),
          o,
        ),
      ),
    );
    cols.forEach((e, i) => {
      const yr = i > 0 && cols[i - 1]!.d.getUTCFullYear() !== e.d.getUTCFullYear(),
        on = set.has(e.n);
      kids.push(
        el(
          'div',
          {
            class: 'cell' + (yr ? ' yr' : ''),
            'aria-hidden': 'true',
            ...(on ? { title: `Editie ${e.n} · ${fmt(e.d)} · ${e.orgs.join(' + ')}` } : {}),
          },
          ...(on ? [el('i', { style: `--c:${TC[e.tk]}` })] : []),
        ),
      );
    });
  });
  g.replaceChildren(...kids);
}
