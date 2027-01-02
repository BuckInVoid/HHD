const MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const DAG = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const $ = ((id: string) => document.getElementById(id)) as ZoekDeel;
const el = ((tag: string, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v as string;
    else if (k === 'style') e.style.cssText = v as string;
    else if (k in e && k !== 'list') (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, String(v));
  }
  e.append(...kids);
  return e;
}) as MaakElement;
const svg = ((tag: string, attrs: Record<string, string | number> = {}, text?: string | number) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text != null) e.textContent = String(text);
  return e;
}) as MaakSvg;
const fmt = (d: Date) => `${d.getUTCDate()} ${MND[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const days = (a: Date | number, b: Date | number) => Math.round((+b - +a) / 864e5);
const count = <T, K>(arr: T[], f: (x: T) => K) =>
  arr.reduce((m, x) => {
    const k = f(x);
    m.set(k, (m.get(k) || 0) + 1);
    return m;
  }, new Map<K, number>());
const lijst = (a: (string | number)[]) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' en ' + a[a.length - 1] : String(a[0] ?? ''));
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const isObj = (v: unknown): v is Ruw => !!v && typeof v === 'object';
