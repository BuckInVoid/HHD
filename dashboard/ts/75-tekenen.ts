/** Tekent de hele pagina opnieuw uit gecontroleerde gegevens. Verwacht minstens één editie; 80-verversen.ts let daarop. */
function render(events: Editie[], planned: Gepland[]) {
  drawnDay = dayKey();
  EV = events;
  const N = EV.length,
    first = EV[0]!,
    last = EV[N - 1]!;
  byOrg = new Map();
  EV.forEach((e) =>
    e.orgs.forEach((o) => {
      if (!byOrg.has(o)) byOrg.set(o, []);
      byOrg.get(o)!.push(e);
    }),
  );
  const byDate = [...EV].sort((a, b) => +a.d - +b.d || a.n - b.n);
  const gaps = byDate.slice(1).map((e, i) => ({ d: days(byDate[i]!.d, e.d), a: byDate[i]!, b: e }));
  maxGap = gaps.length ? gaps.reduce((a, b) => (b.d > a.d ? b : a)) : null;
  const minGap = gaps.length ? gaps.reduce((a, b) => (b.d < a.d ? b : a)) : null;
  const gs = gaps.map((g) => g.d).sort((a, b) => a - b),
    h = gs.length >> 1,
    medGap = gs.length ? Math.round(gs.length % 2 ? gs[h]! : (gs[h - 1]! + gs[h]!) / 2) : 0;
  if (state.org && !byOrg.has(state.org)) state.org = null;

  // Kop en tegels
  const d0 = EV.reduce((a, e) => (e.d < a ? e.d : a), first.d),
    d1 = EV.reduce((a, e) => (e.d > a ? e.d : a), first.d);
  $('h-since').textContent = `${MAAND[d0.getUTCMonth()]} ${d0.getUTCFullYear()}`;
  $('h-n').textContent = String(last.n);
  $('t-ed').textContent = String(N);
  $('t-org').textContent = String(byOrg.size);
  $('t-jr').textContent = String(Math.round(days(d0, d1) / 365.25));
  $('t-gap-tile').hidden = !maxGap;
  if (maxGap) {
    $('t-gap').textContent = String(maxGap.d);
    $('t-gap-l').textContent = `dagen langste pauze: ${fmt(maxGap.a.d)} tot ${fmt(maxGap.b.d)}`;
  }

  // Gepland: hero bovenaan en de bovenste rijen van de lijst
  PLANNED = planned;
  avReset();
  renderHero();

  drawTimeline();
  drawVTimeline();

  drawMoon();
  drawCrew();

  drawTypes();
  drawMonths(d0, d1);
  drawOrgs();
  drawFacts({ d0, minGap, medGap });
  renderList();
}
