const TYPES: [Soort, string][] = [
  ['Sportief', '--sport'],
  ['Uitje', '--uitje'],
  ['Feest', '--feest'],
  ['Creatief', '--creatief'],
  ['Mix', '--mix'],
];
const TC = Object.fromEntries(TYPES.map(([t, v]) => [t, `var(${v})`])) as Record<Soort, string>;
// Icoon per soort (eigen eenvoudige lijntekeningen, 12x12).
const TI: Record<Icoon, string[]> = {
  Sportief: ['M6 1a5 5 0 1 0 0 10A5 5 0 1 0 6 1z', 'M1.6 4.2c2.6 1.2 6.2 1.2 8.8 0', 'M1.6 7.8c2.6-1.2 6.2-1.2 8.8 0'],
  Uitje: ['M6 11s4-3.6 4-6.6a4 4 0 0 0-8 0C2 7.4 6 11 6 11z', 'M6 3.2a1.3 1.3 0 1 0 0 2.6a1.3 1.3 0 1 0 0-2.6z'],
  Feest: ['M6 1l1.4 3.1 3.4.4-2.5 2.3.7 3.3L6 8.4 3 10.1l.7-3.3-2.5-2.3 3.4-.4z'],
  Creatief: ['M8.6 1.4l2 2L4 10H2V8z', 'M7.2 2.8l2 2'],
  Gepland: ['M6 1.2a4.8 4.8 0 1 0 0 9.6a4.8 4.8 0 1 0 0-9.6z', 'M6 3.4V6l1.8 1.2'],
  Agenda: ['M10.3 5.4V3H1.7v7.5H5.5', 'M1.7 5.4h8.6', 'M4 1.5V3.6', 'M8 1.5V3.6', 'M9 7.2v4', 'M7 9.2h4'],
  Mix: ['M1 3.5h2.2l4.6 5H11', 'M1 8.5h2.2l1.4-1.5', 'M6.4 5l1.4-1.5H11', 'M9.4 2l1.6 1.5-1.6 1.5', 'M9.4 7l1.6 1.5-1.6 1.5'],
};
const iconG = (t: Icoon, cx: number, cy: number, sz: number) => {
  const g = svg('g', {
    transform: `translate(${cx - sz / 2} ${cy - sz / 2}) scale(${sz / 12})`,
    fill: 'none',
    stroke: '#fff',
    'stroke-width': 1.6,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'pointer-events': 'none',
    'aria-hidden': 'true',
  });
  TI[t].forEach((d) => g.append(svg('path', { d })));
  return g;
};
const typeIcon = (t: Icoon) => {
  const s = svg('svg', {
    viewBox: '0 0 12 12',
    width: 12,
    height: 12,
    class: 'ti',
    'aria-hidden': 'true',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.4,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  TI[t].forEach((d) => s.append(svg('path', { d })));
  return s;
};
// Vaste kleur per lid: een klein stipje in "Wie organiseerde wanneer".
const AV = [
  '#0f766e',
  '#1d4ed8',
  '#b45309',
  '#be185d',
  '#6d28d9',
  '#15803d',
  '#c2410c',
  '#0e7490',
  '#4d7c0f',
  '#9f1239',
  '#4338ca',
  '#a16207',
  '#86198f',
  '#475569',
  '#0369a1',
  '#7c2d12',
  '#5b21b6',
  '#3f6212',
];
// Kleur op volgorde van eerste keer organiseren: zo min mogelijk dubbele kleuren, en een nieuw lid verschuift niemand.
let AVMAP = new Map<string, string>();
const avReset = () => {
  AVMAP = new Map();
  [...EV]
    .sort((a, b) => +a.d - +b.d || a.n - b.n)
    .flatMap((e) => e.orgs)
    .concat(PLANNED.flatMap((p) => p.orgs))
    .forEach((o) => {
      if (!AVMAP.has(o)) AVMAP.set(o, AV[AVMAP.size % AV.length]!);
    });
};
const avColor = (n: string) => AVMAP.get(n) || AV[[...n].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 0) % AV.length];
const avatar = (n: string) => el('span', { class: 'ini', style: `background:${avColor(n)}`, 'aria-hidden': 'true' });
const people = (orgs: string[], empty: string | Node) => (orgs.length ? [orgs.join(' + ')] : [empty]);
