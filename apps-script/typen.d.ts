// Vormen van de gegevens in het Apps Script. Alleen voor de typecontrole: dit bestand komt niet in Code.gs.

type GDoc = GoogleAppsScript.Document.Document;
type GTab = GoogleAppsScript.Document.Tab;
type GBody = GoogleAppsScript.Document.Body;
type GTabel = GoogleAppsScript.Document.Table;

/** Tabel uit de doc als rijen met cellen; de eerste rij is de kop. */
type Raster = string[][];

/** Rij uit "Alle evenementen". date is "JJJJ-MM-DD". */
interface EventRij {
  n: number;
  date: string;
  orgs: string[];
  dag: string;
  avond: string;
  type: string;
}
/** Rij uit "Geplande edities". */
interface PlanRij {
  n: number;
  when: string;
  orgs: string[];
  thema: string;
  status: string;
}
/** Welke rij bij welke tabel hoort. */
type RijVan<K extends 'events' | 'planned'> = K extends 'events' ? EventRij : PlanRij;
interface Tabel<R> {
  records: R[];
  warnings: string[];
}
interface Leden {
  /** Gevouwen naam (zie foldName) naar officiële naam. */
  map: Record<string, string>;
  count: number;
  warnings: string[];
}
interface VideoRij {
  title: string;
  url: string;
}

/** Uitkomst van extractFromGrids(). generated en docModified komen er in buildPayload_() bij. */
type Uitkomst =
  | { ok: false; error: string }
  | {
      ok: true;
      events: EventRij[];
      planned: PlanRij[];
      videos: VideoRij[];
      warnings: string[];
      generated?: string;
      docModified?: string | null;
    };

interface Pauze {
  days: number;
  from: string;
  to: string;
  fromN: number;
  toN: number;
}
interface Organisator {
  name: string;
  count: number;
  editions: number[];
  firstN: number;
  firstDate: string;
  lastN: number;
  lastDate: string;
  order: number;
}
/** Uitkomst van computeOverview(). */
interface Overzicht {
  editions: number;
  organizers: number;
  years: number;
  firstDate: string | null;
  lastDate: string | null;
  maxN: number;
  longestGap: { days: number; from: string; to: string; fromLabel: string; toLabel: string } | null;
  turn: { name: string; lastN: number; lastDate: string; lastLabel: string; ago: number; planned: number[] }[];
  frequency: { rows: { name: string; count: number; editions: number[] }[]; total: number; average: number; averageLabel: string };
  perYear: { year: number; count: number }[];
  facts: string[];
}
/** Eén stuk van de tab Overzicht. */
type Blok =
  | { type: 'h1' | 'h2' | 'p' | 'italic' | 'bullet'; text: string }
  | { type: 'table'; header: boolean; rows: string[][] };
