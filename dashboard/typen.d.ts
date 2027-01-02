// Vormen van de gegevens en de pagina. Alleen voor de typecontrole: dit bestand komt niet in index.html.

// ---- Gegevens ------------------------------------------------------------
// Wat binnenkomt (doc, bewaarde stand, FALLBACK) is "unknown" tot dashboard/ts/30-controleren.ts het heeft gecontroleerd.

type Soort = 'Sportief' | 'Uitje' | 'Feest' | 'Creatief' | 'Mix';
type Icoon = Soort | 'Gepland' | 'Agenda';

/** Gehouden editie, gecontroleerd. */
interface Editie {
  n: number;
  d: Date;
  orgs: string[];
  dag: string;
  avond: string;
  /** Soort zoals die in de doc staat; mag een onbekende zijn. */
  type: string;
  /** Bekende soort, voor kleur en icoon. */
  tk: Soort;
  open?: undefined;
}
/** Geplande editie, gecontroleerd. "when" is vrije tekst; zie parseWhen(). */
interface Gepland {
  n: number;
  when: string;
  orgs: string[];
  thema: string;
  status: string;
}
/** Geplande editie waarvan de datum voorbij is, nog niet aangevuld in de doc. */
interface Voorbij extends Gepland {
  d: Date;
  open: true;
}
interface Video {
  id: string;
  title: string;
}
interface Gegevens {
  events: Editie[];
  planned: Gepland[];
  videos: Video[];
}
/** Ongecontroleerd object. */
type Ruw = Record<string, unknown>;

/** Uitkomst van parseWhen(). d is null bij een datum die niet bestaat (31 februari); exact is false als alleen de maand bekend is. */
interface Wanneer {
  d: Date | null;
  exact: boolean;
}
/** Editie met vaste datum, voor de agendaknop. */
interface Afspraak {
  p: Gepland;
  d: Date;
}
/** Tijd in dagen tussen twee opeenvolgende edities. */
interface Gat {
  d: number;
  a: Editie;
  b: Editie;
}
interface Periode {
  d0: Date;
  minGap: Gat | null;
  medGap: number;
}

// ---- Pagina --------------------------------------------------------------

/** Alle id's in pagina.html die het script gebruikt. Een tikfout in $('...') is zo een fout bij de typecontrole. */
interface PaginaDelen {
  ago: HTMLElement;
  count: HTMLElement;
  crew: SVGGElement;
  deel: HTMLElement;
  'end-t': HTMLElement;
  factcard: HTMLElement;
  facts: HTMLElement;
  filters: HTMLElement;
  foldall: HTMLButtonElement;
  fw: HTMLCanvasElement;
  'h-n': HTMLElement;
  'h-since': HTMLElement;
  'h-status': HTMLElement;
  hcard: HTMLDetailsElement;
  hero: HTMLElement;
  'hero-after': HTMLElement;
  'hero-cal': HTMLButtonElement;
  'hero-cd': HTMLElement;
  'hero-kicker': HTMLElement;
  'hero-meta': HTMLElement;
  'hero-side': HTMLElement;
  'hero-strip': HTMLElement;
  'hero-title': HTMLElement;
  legend: HTMLElement;
  legend2: HTMLElement;
  list: HTMLElement;
  moon: SVGSVGElement;
  orgs: HTMLElement;
  person: HTMLElement;
  't-ed': HTMLElement;
  't-gap': HTMLElement;
  't-gap-l': HTMLElement;
  't-gap-tile': HTMLElement;
  't-jr': HTMLElement;
  't-org': HTMLElement;
  timeline: SVGSVGElement;
  types: HTMLElement;
  vcard: HTMLDetailsElement;
  videos: HTMLElement;
  vtimeline: SVGSVGElement;
  ym: HTMLElement;
}
/** $('id') voor vaste delen van de pagina. Een rij in de lijst (ed-12) en de wisknop maakt het script zelf; die rij kan er niet zijn. */
interface ZoekDeel {
  <K extends keyof PaginaDelen>(id: K): PaginaDelen[K];
  (id: 'clear-org'): HTMLButtonElement;
  (id: `ed-${number}`): HTMLElement | null;
}

/** Eigenschappen voor el(): die van het element zelf, plus class, style als tekst, aria-* en data-*. */
type Kenmerken<E extends HTMLElement> = Partial<Omit<E, 'style' | 'onclick'>> & {
  class?: string;
  style?: string;
  onclick?: (this: E, ev: MouseEvent) => void;
  [k: `aria-${string}`]: string;
  [k: `data-${string}`]: string;
};
interface MaakElement {
  <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    props?: Kenmerken<HTMLElementTagNameMap[K]>,
    ...kids: (Node | string)[]
  ): HTMLElementTagNameMap[K];
}
interface MaakSvg {
  <K extends keyof SVGElementTagNameMap>(tag: K, attrs?: Record<string, string | number>, text?: string | number): SVGElementTagNameMap[K];
}

/** Vuurwerk in de banner: een pijl (k 0) gaat omhoog en barst uiteen in vonken (k 1). */
interface Vonkbasis {
  x: number;
  y: number;
  c: string;
  life: number;
  age: number;
}
interface Pijl extends Vonkbasis {
  k: 0;
  tx: number;
  ty: number;
  sx?: number;
  sy?: number;
}
interface Vonk extends Vonkbasis {
  k: 1;
  vx: number;
  vy: number;
}

// ---- Aanvullingen op de browser ------------------------------------------

interface Navigator {
  /** Alleen iPhone/iPad: de pagina is als app vanaf het beginscherm geopend. */
  readonly standalone?: boolean;
}
interface WindowEventMap {
  'claude:export': CustomEvent<{ setRows(lijst: string, rijen: Record<string, string>[]): void }>;
}
