function renderHero() {
  renderAgo();
  const h = $('hero'),
    now = new Date(),
    today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  // Geplande edities waarvan de datum voorbij is, slaan we over voor de hero.
  const up = PLANNED.filter((q) => !isPast(q)),
    p = up[0];
  h.hidden = !p;
  $('end-t').textContent = 'Tot de volgende!';
  if (!p) return;
  $('hero-title').textContent = p.orgs.join(' + ') || 'Organisatoren nog niet bekend';
  $('end-t').textContent = `Tot editie ${p.n}!`;
  $('hero-kicker').textContent = `Volgende editie · ${p.n}`;
  $('hero-meta').textContent = [noThema(p.thema) ? '' : p.thema, p.when].filter(Boolean).join(' · ') || 'Datum nog niet bekend';
  const w = parseWhen(p.when),
    cd = $('hero-cd');
  const md = w && w.d ? w.d.toISOString().slice(5, 10) : '';
  h.classList.toggle('ny', md === '12-31' || md === '01-01');
  if (h.classList.contains('ny')) fwShow();
  drawSfeer(h.classList.contains('ny') ? '' : seizoen((w && w.d) || new Date()));
  calPick = w && w.d && w.exact ? { p, d: w.d } : null;
  $('hero-cal').hidden = !calPick;
  let big: string | null = null,
    small = '',
    word = false;
  if (w && w.d) {
    if (w.exact) {
      const n = days(today, +w.d);
      if (n > 1) {
        big = String(n);
        small = 'dagen te gaan';
      } else if (n === 1) {
        big = 'Morgen';
        word = true;
      } else if (n <= 0) {
        big = 'Vandaag!';
        word = true;
      }
    } else {
      const n = (w.d.getUTCFullYear() - now.getFullYear()) * 12 + w.d.getUTCMonth() - now.getMonth();
      if (n > 1) {
        big = String(n);
        small = 'maanden te gaan';
      } else if (n === 1) {
        big = 'Volgende maand';
        word = true;
      } else if (n === 0) {
        big = 'Deze maand';
        word = true;
      }
    }
  }
  cd.hidden = $('hero-side').hidden = !big;
  cd.classList.toggle('word', word);
  cd.replaceChildren(...(big ? [el('b', {}, big), ...(small ? [el('span', {}, small)] : [])] : []));
  $('hero-after').hidden = up.length < 2;
  // Alle edities daarna naast elkaar; een tik toont de rij in de lijst.
  // Het jaar valt op een smal scherm weg als de datum binnen een jaar ligt.
  const st = $('hero-strip'),
    rest = up.length - 2,
    soon = (d: Date | null) => d && days(today, +d) < 365;
  const wanneer = (q: Gepland, d: Date | null) => {
    const m = soon(d) && q.when.match(/^(.*\D)(\s+\d{4})$/);
    return q.when ? (m ? [' · ' + m[1]!, el('span', { class: 'yy' }, m[2]!)] : [' · ' + q.when]) : [];
  };
  const cards = up.slice(1).map((q, i) => {
    const d = calDate(q),
      wie = q.orgs.join(' + ') || 'Nog niet bekend';
    return el(
      'div',
      { class: 'nx' + (i ? '' : ' first') },
      el(
        'button',
        {
          class: 'go',
          type: 'button',
          'aria-label': `Editie ${q.n}, ${q.when || 'datum nog niet bekend'}, ${wie}. Toon in de lijst.`,
          onclick() {
            showRow(q.n);
          },
        },
        el('b', {}, String(q.n), ...wanneer(q, d)),
        el('span', {}, wie),
      ),
      ...(d
        ? [
            el(
              'button',
              {
                class: 'cal2',
                type: 'button',
                title: 'Zet in agenda',
                'aria-label': `Zet editie ${q.n} in je agenda`,
                onclick() {
                  addToCal({ p: q, d });
                },
              },
              typeIcon('Agenda'),
            ),
          ]
        : []),
    );
  });
  const more =
    rest > 0
      ? [
          el(
            'button',
            {
              class: 'more',
              type: 'button',
              'aria-expanded': String(st.classList.contains('open')),
              'aria-label': `Nog ${rest} geplande ${rest === 1 ? 'editie' : 'edities'}`,
              onclick() {
                this.setAttribute('aria-expanded', String(st.classList.toggle('open')));
              },
            },
            `+${rest}`,
          ),
        ]
      : [];
  st.replaceChildren(...cards.slice(0, 1), ...more, ...cards.slice(1));
}
// Aftelling en indeling kloppen ook als de pagina lang openstaat: na middernacht schuift een voorbije editie door.
const dayKey = () => new Date().toDateString();
let drawnDay = dayKey();
const tick = () => {
  if (document.hidden) return;
  if (EV.length && dayKey() !== drawnDay) render(EV, PLANNED);
  else renderHero();
};
setInterval(tick, 6e5);
document.addEventListener('visibilitychange', tick);
