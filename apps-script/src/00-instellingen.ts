/**
 * HHD — Google Doc "Overzicht evenementen" als JSON-bron voor het dashboard.
 *
 * De doc blijft privé. Dit script draait als de eigenaar en geeft ALLEEN de
 * inhoud van drie tabellen terug: "Alle evenementen", "Geplande edities" en "Video's".
 * Andere tekst of tabellen uit de doc worden nooit meegestuurd.
 *
 * JSON-contract (version 1):
 * {"ok":true,"version":1,"generated":"<ISO>","docModified":"<ISO|null>",
 *  "events":[{"n":1,"date":"2018-11-10","orgs":["Youp","Renee"],"dag":"...","avond":"...","type":"..."}],
 *  "planned":[{"n":22,"when":"...","orgs":["Dick","Bruno"],"thema":"...","status":"Gepland"}],
 *  "videos":[{"title":"...","url":"https://drive.google.com/..."}],
 *  "warnings":["..."],
 *  "build":"<versie van dit bestand>"}
 * Bij fout: {"ok":false,"error":"<korte melding>"}
 *
 * Toegang: het afgeschermde dashboard haalt de gegevens op met een sleutel (doPost, Script Property FEED_KEY).
 * De oude open weg (doGet) blijft werken tot de Script Property OPEN_LINK op "nee" staat.
 *
 * Daarnaast vult updateOverview() (tijdtrigger, zie installTrigger) de tab
 * "Overzicht" in dezelfde doc met kerncijfers, ranglijsten en weetjes,
 * berekend uit de brontabellen in de andere tab(s).
 */

/** Standaard doc-id. Overschrijfbaar via Script Properties met sleutel DOC_ID. */
var DOC_ID = '1LFWarRifjg8zQ3d9AHoHcw9mGuT-SrhRXeVSyZ5_j94';

/** Hoe lang (seconden) een antwoord gecachet wordt. 0 = geen cache. Bewust kort gehouden zodat wijzigingen snel zichtbaar zijn. */
var CACHE_SECONDS = 15;

/** Versie van het JSON-contract. */
var CONTRACT_VERSION = 1;

/** Versie van dit bestand. Ophogen bij elke wijziging: zo is te zien of de nieuwste code echt live staat. */
var SCRIPT_BUILD = '2026-12-30.2';

/** Titel van de tab die updateOverview automatisch vult. Wordt nooit als bron gelezen. */
var OVERVIEW_TAB_TITLE = 'Overzicht';

/** Versie van de opmaak van het overzicht. Ophogen = overzicht wordt bij de volgende run opnieuw geschreven. */
var OVERVIEW_VERSION = 1;

/**
 * Interval (minuten) van de tijdtrigger voor updateOverview.
 * Toegestaan door Apps Script: 1, 5, 10, 15 of 30.
 * Elk uur? Vervang in installTrigger everyMinutes(TRIGGER_MINUTES) door everyHours(1).
 */
var TRIGGER_MINUTES = 10;

/**
 * Laatste wijzigingsdatum via DriveApp vereist een extra Drive-scope
 * (drive.readonly). Standaard uit om de rechten minimaal te houden;
 * docModified is dan null.
 */
var USE_DRIVE_MODIFIED = false;

/** Koprijen (genormaliseerd) en de veldnaam per kolom. */
var EVENTS_HEADERS: Record<string, keyof EventRij> = {
  '#': 'n',
  'datum': 'date',
  'organisatoren': 'orgs',
  'overdag': 'dag',
  "'s avonds": 'avond',
  'type': 'type'
};
var PLANNED_HEADERS: Record<string, keyof PlanRij> = {
  '#': 'n',
  'wanneer': 'when',
  'organisatoren': 'orgs',
  'thema': 'thema',
  'status': 'status'
};

var MEMBERS_HEADERS: Record<string, 'name' | 'aliases'> = {
  'naam': 'name',
  'ook geschreven als': 'aliases'
};

var VIDEOS_HEADERS: Record<string, keyof VideoRij> = {
  'video': 'title',
  'link': 'url'
};

var MONTHS: Record<string, number> = {
  jan: 1, januari: 1,
  feb: 2, februari: 2,
  mrt: 3, maart: 3, mar: 3,
  apr: 4, april: 4,
  mei: 5,
  jun: 6, juni: 6,
  jul: 7, juli: 7,
  aug: 8, augustus: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10,
  nov: 11, november: 11,
  dec: 12, december: 12
};

