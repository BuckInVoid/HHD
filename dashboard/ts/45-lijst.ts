// Lijst van edities: geplande bovenaan (eerstvolgende eerst), daaronder wat geweest is, nieuwste eerst.
let PLANNED: Gepland[] = [];
// Datum van een geplande editie: "n.t.b." als hij ontbreekt; "Jaarwisseling 2026/2027" past mobiel niet in de smalle kolom en wordt daar "31 dec 2026".
const whenCell = (t: string) => {
  if (!t)
    return el(
      'span',
      { class: 'd', title: 'Datum nog niet bekend' },
      el('span', { 'aria-hidden': 'true' }, 'n.t.b.'),
      el('span', { class: 'sr' }, 'Datum nog niet bekend'),
    );
  const w = /jaarwisseling|oud\s*(en|&)\s*nieuw/i.test(t) ? parseWhen(t) : null;
  return w && w.d
    ? el('span', { class: 'd', title: t }, el('span', { class: 'lg' }, t), el('span', { class: 'sh' }, fmt(w.d)))
    : el('span', { class: 'd' }, t);
};
// Is een geplande editie voorbij? Een datum telt vanaf de dag erna, "22-24 mei" na de laatste dag, alleen een maand na die maand.
const extraDays = (p: Gepland, d: Date) => {
  const m = p.when.match(/(?<!\d)(\d{1,2})\s*(?:-|–|t\/m|tot|en)\s*(\d{1,2})\s+[a-z]/i);
  return m && +m[1]! === d.getUTCDate() && +m[2]! > +m[1]! ? +m[2]! - +m[1]! : 0;
};
const isPast = (p: Gepland) => {
  const w = parseWhen(p.when),
    now = new Date();
  if (!w || !w.d) return false;
  return w.exact
    ? +w.d + extraDays(p, w.d) * 864e5 < Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
    : +w.d < Date.UTC(now.getFullYear(), now.getMonth(), 1);
};
const noThema = (t: string) => /^((thema\s+)?(nog\s+)?(niet bekend|onbekend)|n\.?t\.?b\.?|\?+|-)?$/i.test(t);
// Datum van een geplande editie als die vast staat en niet voorbij is, anders null.
const calDate = (p: Gepland) => {
  const w = parseWhen(p.when),
    now = new Date();
  return w && w.d && w.exact && +w.d >= Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) ? w.d : null;
};
// Soort-kolom bij een geplande editie: met een vaste datum een knop die hem in je agenda zet, anders alleen de status.
const planTag = (p: Gepland) => {
  const d = calDate(p),
    st = p.status || 'Gepland';
  if (!d) return el('span', { class: 't', title: st }, typeIcon('Gepland'), el('span', { class: 'tx' }, st));
  return el(
    'button',
    {
      class: 't',
      type: 'button',
      title: 'Zet in agenda',
      'aria-label': `${st}. Zet editie ${p.n} in je agenda`,
      onclick() {
        addToCal({ p, d });
      },
    },
    typeIcon('Agenda'),
    el('span', { class: 'tx' }, st),
  );
};
const jub = (n: number) => (n % 25 === 0 ? [el('span', { class: 'jub' }, 'jubileum')] : []);
// Eén regel over de gekozen organisator. Zonder komende beurt blijft dat deel weg.
function renderPerson() {
  const o = state.org,
    b = $('person');
  b.hidden = !o;
  if (!o) return;
  const ev = byOrg.get(o) || [],
    met = [...new Set(ev.flatMap((e) => e.orgs))].filter((x) => x !== o),
    pl = PLANNED.filter((p) => p.orgs.includes(o) && !isPast(p)).map((p) => p.n);
  b.replaceChildren(
    el('b', {}, o),
    `: ${ev.length} keer` + (met.length ? `, samen met ${lijst(met)}` : '') + '.' + (pl.length ? ` Komt eraan: editie ${lijst(pl)}.` : ''),
  );
}
// Inklappen per jaar (en "Gepland"). Bij het openen staat alles uit; een ander filter klapt ook alles weer uit, zodat er nooit treffers verborgen zijn.
const closedGroups = new Set<string>();
let lastFilter = '|';
function applyFolds() {
  const li = [...$('list').children] as HTMLElement[];
  let open = true,
    head: HTMLElement | null = null,
    n = 0;
  const count = () => {
    if (!head) return;
    const b = head.querySelector('button')!,
      c = b.querySelector('.cnt')!;
    b.setAttribute('aria-expanded', String(open));
    c.textContent = open ? '' : `${n} ${n === 1 ? 'editie' : 'edities'}`;
    head.classList.remove('last-closed');
  };
  li.forEach((x) => {
    if (x.classList.contains('yr')) {
      count();
      head = x;
      n = 0;
      open = !closedGroups.has(x.dataset.g!);
    } else if (head) {
      x.hidden = !open;
      if (x.querySelector('.ev')) n++;
    }
  });
  count();
  if (!open) (head as HTMLElement | null)?.classList.add('last-closed');
  const b = $('foldall');
  b.hidden = !head;
  b.textContent = groups().every((g) => closedGroups.has(g)) ? 'Alles uitklappen' : 'Alles inklappen';
}
const groups = () => [...document.querySelectorAll<HTMLElement>('#list>.yr')].map((x) => x.dataset.g!);
$('foldall').addEventListener('click', () => {
  const g = groups();
  if (g.every((x) => closedGroups.has(x))) closedGroups.clear();
  else g.forEach((x) => closedGroups.add(x));
  applyFolds();
});
const groupHead = (g: string, cls: string) => {
  const h = el(
    'li',
    { class: cls },
    el(
      'h3',
      {},
      el(
        'button',
        {
          type: 'button',
          onclick() {
            closedGroups.has(g) ? closedGroups.delete(g) : closedGroups.add(g);
            applyFolds();
          },
        },
        g,
        el('span', { class: 'cnt' }),
      ),
    ),
  );
  h.dataset.g = g;
  return h;
};
function renderList() {
  const f = `${state.type || ''}|${state.org || ''}`;
  if (f !== lastFilter) {
    closedGroups.clear();
    lastFilter = f;
  }
  const N = EV.length,
    planned = state.type ? [] : PLANNED.filter((p) => !state.org || p.orgs.includes(state.org)),
    plan = planned.filter((p) => !isPast(p));
  // Voorbij maar nog niet in "Alle evenementen": schuift vanzelf door naar de lijst eronder, tot de editie in het document is aangevuld.
  const open = planned.filter(isPast).map((p): Voorbij => ({ ...p, d: parseWhen(p.when)!.d!, open: true }));
  const done = EV.filter((e) => (!state.type || e.tk === state.type) && (!state.org || e.orgs.includes(state.org))),
    rows = [...done, ...open].sort((a, b) => +b.d - +a.d || b.n - a.n);
  const items = [
    el(
      'li',
      { class: 'hdr', 'aria-hidden': 'true' },
      el('span', {}, '#'),
      el('span', {}, 'Datum'),
      el('span', { class: 'h-org' }, 'Organisatoren'),
      el('span', { class: 'h-dag' }, 'Overdag'),
      el('span', { class: 'h-av' }, '\u2019s Avonds'),
      el('span', { class: 'h-t' }, 'Soort'),
    ),
  ];
  const field = (label: string, t: string, x?: string) =>
    el(
      'div',
      { class: 'f' + (t ? '' : ' empty') + (x ? ' ' + x : '') },
      el('span', { class: 'l' }, label + ': '),
      t
        ? el('span', {}, t)
        : el('span', { class: 'none' }, el('span', { 'aria-hidden': 'true' }, '\u2013'), el('span', { class: 'sr' }, 'niet genoteerd')),
    );
  if (plan.length) items.push(groupHead('Gepland', 'yr next'));
  plan.forEach((p) =>
    items.push(
      el(
        'li',
        {},
        el(
          'article',
          { class: 'ev next', id: `ed-${p.n}` },
          el('span', { class: 'n' }, el('span', { class: 'w' }, 'Editie '), String(p.n)),
          whenCell(p.when),
          el('div', { class: 'who' }, el('span', { class: 'l' }, 'Organisatoren: '), ...people(p.orgs, 'Nog niet bekend'), ...jub(p.n)),
          field('Thema', p.thema, 'wide'),
          planTag(p),
        ),
      ),
    ),
  );
  rows.forEach((e, i) => {
    const prev = rows[i - 1];
    if (!prev || prev.d.getUTCFullYear() !== e.d.getUTCFullYear()) items.push(groupHead(String(e.d.getUTCFullYear()), 'yr'));
    if (e.open) {
      items.push(
        el(
          'li',
          {},
          el(
            'article',
            { class: 'ev open' + (i % 2 ? '' : ' alt'), id: `ed-${e.n}`, style: '--c:var(--muted)' },
            el('span', { class: 'n' }, el('span', { class: 'w' }, 'Editie '), String(e.n)),
            el(
              'span',
              { class: 'd', title: e.when },
              `${parseWhen(e.when)!.exact ? e.d.getUTCDate() + ' ' : ''}${MND[e.d.getUTCMonth()]}`,
              el('span', { class: 'y' }, ` ${e.d.getUTCFullYear()}`),
            ),
            el('div', { class: 'who' }, el('span', { class: 'l' }, 'Organisatoren: '), ...people(e.orgs, 'Niet bekend'), ...jub(e.n)),
            field('Wat we deden', noThema(e.thema) ? 'Nog aan te vullen' : e.thema, 'wide'),
            el(
              'span',
              { class: 't', title: 'Geweest, nog aan te vullen in het document' },
              typeIcon('Gepland'),
              el('span', { class: 'tx' }, 'Geweest'),
            ),
          ),
        ),
      );
      return;
    }
    items.push(
      el(
        'li',
        {},
        el(
          'article',
          { class: 'ev' + (i % 2 ? '' : ' alt'), id: `ed-${e.n}`, style: `--c:${TC[e.tk]}` },
          el('span', { class: 'n' }, el('span', { class: 'w' }, 'Editie '), String(e.n)),
          el(
            'time',
            { class: 'd', dateTime: e.d.toISOString().slice(0, 10) },
            `${e.d.getUTCDate()} ${MND[e.d.getUTCMonth()]}`,
            el('span', { class: 'y' }, ` ${e.d.getUTCFullYear()}`),
          ),
          el(
            'div',
            { class: 'who' },
            el('span', { class: 'l' }, 'Organisatoren: '),
            ...people(
              e.orgs,
              el('span', { class: 'none' }, el('span', { 'aria-hidden': 'true' }, '\u2013'), el('span', { class: 'sr' }, 'niet genoteerd')),
            ),
            ...jub(e.n),
          ),
          field('Overdag', e.dag),
          field('\u2019s Avonds', e.avond, 'av'),
          el('span', { class: 't', title: e.type }, typeIcon(e.tk), el('span', { class: 'tx' }, e.type)),
        ),
      ),
    );
  });
  $('list').replaceChildren(...items);
  applyFolds();
  $('count').textContent =
    `${done.length} van ${N} edities` +
    (state.type ? ` · soort: ${state.type}` : '') +
    (open.length ? ` · editie ${lijst(open.map((e) => e.n).sort((a, b) => a - b))} nog aan te vullen` : '');
  document
    .querySelectorAll<HTMLElement>('[data-type]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type ? b.dataset.type === state.type : !state.type && !state.org)));
  document.querySelectorAll<HTMLElement>('[data-org]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.org === state.org)));
  $('clear-org').hidden = !state.org;
  renderPerson();
  return rows;
}
