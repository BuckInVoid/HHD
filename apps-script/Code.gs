/**
 * HHD — Google Doc "Overzicht evenementen" als JSON-bron voor het dashboard.
 *
 * De doc blijft privé. Dit script draait als de eigenaar en geeft ALLEEN de
 * inhoud van twee tabellen terug: "Alle evenementen" en "Geplande edities".
 * Andere tekst of tabellen uit de doc worden nooit meegestuurd.
 *
 * JSON-contract (version 1):
 * {"ok":true,"version":1,"generated":"<ISO>","docModified":"<ISO|null>",
 *  "events":[{"n":1,"date":"2018-11-10","orgs":["Youp","Renee"],"dag":"...","avond":"...","type":"...",
 *             "photos":"https://drive.google.com/drive/folders/<id>"  (optioneel, alleen als de fotomap iets bevat)}],
 *  "planned":[{"n":22,"when":"...","orgs":["Dick","Bruno"],"thema":"...","status":"Gepland"}],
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

/**
 * Hoofdmap "HHD foto's" in Drive met een submap per editie, genaamd "2021-11-06 · Editie 07" (alleen het nummer telt).
 * Het script geeft per editie de link naar die submap mee als er iets in staat; de foto's zelf nooit.
 * De map blijft afgeschermd: alleen wie in Drive toegang heeft, kan de link openen.
 * Leeg = geen foto-links. Overschrijfbaar via Script Properties met sleutel PHOTOS_FOLDER_ID.
 */
var PHOTOS_FOLDER_ID = '1qb-QG2-y5EjWiS0fv9PqkWIbVK7VURw3';

/**
 * Hoe lang (seconden) de lijst met fotomappen gecachet wordt. updateOverview ververst hem elke run (10 minuten),
 * dus nieuwe foto's zijn binnen ongeveer 10 minuten zichtbaar. De ruime houdbaarheid vangt een gemiste run op.
 */
var PHOTOS_CACHE_SECONDS = 1800;

/** Versie van het JSON-contract. */
var CONTRACT_VERSION = 1;

/** Versie van dit bestand. Ophogen bij elke wijziging: zo is te zien of de nieuwste code echt live staat. */
var SCRIPT_BUILD = '2026-12-23.1';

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
var EVENTS_HEADERS = {
  '#': 'n',
  'datum': 'date',
  'organisatoren': 'orgs',
  'overdag': 'dag',
  "'s avonds": 'avond',
  'type': 'type'
};
var PLANNED_HEADERS = {
  '#': 'n',
  'wanneer': 'when',
  'organisatoren': 'orgs',
  'thema': 'thema',
  'status': 'status'
};

var MEMBERS_HEADERS = {
  'naam': 'name',
  'ook geschreven als': 'aliases'
};

var MONTHS = {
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

/* ------------------------------------------------------------------ */
/* Web-app ingang                                                       */
/* ------------------------------------------------------------------ */

/** Open weg zonder sleutel, voor het dashboard op GitHub Pages. Dicht zodra Script Property OPEN_LINK "nee" is. */
function doGet(e) {
  var open;
  try {
    open = String(PropertiesService.getScriptProperties().getProperty('OPEN_LINK') || 'ja').trim().toLowerCase() !== 'nee';
  } catch (err) {
    open = false; // instelling niet te lezen: liever dicht
  }
  return open ? respond_() : refuse_();
}

/** Weg met sleutel, voor het afgeschermde dashboard. Verwacht {"key":"..."}; zonder ingestelde FEED_KEY altijd dicht. */
function doPost(e) {
  var given, key;
  try {
    given = JSON.parse(e.postData.contents).key;
    key = PropertiesService.getScriptProperties().getProperty('FEED_KEY');
  } catch (err) {
    return refuse_();
  }
  key = String(key || '').trim();
  return key && typeof given === 'string' && given.trim() === key ? respond_() : refuse_();
}

function respond_() {
  var body;
  try {
    body = getPayloadCached_();
  } catch (err) {
    body = JSON.stringify({ ok: false, error: shortError_(err) });
  }
  return json_(body);
}

function refuse_() {
  return json_(JSON.stringify({ ok: false, error: 'geen toegang' }));
}

function json_(body) {
  return ContentService.createTextOutput(body)
    .setMimeType(ContentService.MimeType.JSON);
}

function getPayloadCached_() {
  var docId = getDocId_();
  var cache = null;
  var key = 'hhd-json-v' + CONTRACT_VERSION + '-' + SCRIPT_BUILD + '-' + docId;
  if (CACHE_SECONDS > 0) {
    try { cache = CacheService.getScriptCache(); } catch (e) { cache = null; }
    if (cache) {
      var hit = cache.get(key);
      if (hit) return hit;
    }
  }
  var payload = JSON.stringify(buildPayload_(docId));
  if (cache) {
    try { cache.put(key, payload, Math.min(CACHE_SECONDS, 15)); } catch (e) { /* te groot o.i.d.: negeren */ }
  }
  return payload;
}

function getDocId_() {
  try {
    var p = PropertiesService.getScriptProperties().getProperty('DOC_ID');
    if (p && String(p).trim()) return String(p).trim();
  } catch (e) { /* geen properties: standaard gebruiken */ }
  return DOC_ID;
}

function buildPayload_(docId) {
  var doc;
  try {
    doc = DocumentApp.openById(docId);
  } catch (err) {
    throw new Error('Document niet te openen (controleer DOC_ID en autorisatie)');
  }
  var grids = collectTableGrids_(doc);
  var result = extractFromGrids(grids);
  if (!result.ok) return result;
  result.generated = new Date().toISOString();
  result.docModified = getDocModified_(docId);
  var photos = getPhotoLinks_();
  for (var i = 0; i < result.events.length; i++) {
    var link = photos[result.events[i].n];
    if (link) result.events[i].photos = link;
  }
  return {
    ok: true,
    version: CONTRACT_VERSION,
    generated: result.generated,
    docModified: result.docModified,
    events: result.events,
    planned: result.planned,
    warnings: result.warnings,
    build: SCRIPT_BUILD
  };
}

function getPhotosFolderId_() {
  try {
    var p = PropertiesService.getScriptProperties().getProperty('PHOTOS_FOLDER_ID');
    if (p !== null && p !== undefined) return String(p).trim();
  } catch (e) { /* geen properties: standaard gebruiken */ }
  return PHOTOS_FOLDER_ID;
}

/**
 * Geeft {editienummer: link} uit de cache. Alleen als die leeg is (eerste keer, of na 6 uur zonder trigger),
 * wordt de fotomap hier doorlopen. Normaal ververst updateOverview (elke 10 minuten) de lijst, zodat een bezoeker
 * nooit op Drive hoeft te wachten. Bij elke fout de laatst bekende lijst, anders een lege: het dashboard werkt dan
 * gewoon zonder foto-links.
 */
function getPhotoLinks_() {
  var id = getPhotosFolderId_();
  if (!id) return {};
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) { cache = null; }
  if (cache) {
    try {
      var hit = cache.get('hhd-photos-' + id);
      if (hit) return JSON.parse(hit);
    } catch (e) { /* opnieuw opbouwen */ }
  }
  return refreshPhotoLinks_();
}

/** Doorloopt de fotomap en zet het resultaat in de cache. Fout = laatst bekende lijst (of leeg), nooit een exception. */
function refreshPhotoLinks_() {
  var id = getPhotosFolderId_();
  if (!id) return {};
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) { cache = null; }
  var map;
  try {
    map = buildPhotoLinks_(id);
  } catch (e) {
    console.warn('Fotomappen niet te lezen: ' + shortError_(e));
    if (cache) {
      try { var last = cache.get('hhd-photos-last-' + id); if (last) return JSON.parse(last); } catch (e2) { /* leeg */ }
    }
    return {};
  }
  if (cache) {
    var json = JSON.stringify(map);
    try {
      cache.put('hhd-photos-' + id, json, PHOTOS_CACHE_SECONDS);
      cache.put('hhd-photos-last-' + id, json, 21600);
    } catch (e) { /* negeren */ }
  }
  return map;
}

/** True als een map of bestand voor iedereen (met of zonder link) open staat. Zulke mappen linken we nooit. */
function isOpenShared_(item) {
  var a = item.getSharingAccess();
  return a === DriveApp.Access.ANYONE || a === DriveApp.Access.ANYONE_WITH_LINK;
}

/** Naam van een editiemap: een datum vooraan mag, alleen het nummer na "Editie" telt. Groep 2 is wat erachter staat. */
var EDITION_FOLDER = /^\s*(?:\d{4}-\d{2}-\d{2}\s*·?\s*)?editie\s*0*(\d+)(?=\s|$|[·,:\-–—(])(.*)$/i;

/** "2020-03-14 · Editie 06" of "Editie 06 · 14 mrt 2020" → 6; geen editiemap → 0. */
function editionNumber_(name) {
  var m = EDITION_FOLDER.exec(name);
  return m ? Number(m[1]) : 0;
}

/**
 * Bouwt {editienummer: link}. Telt alleen submappen "Editie N" (N los geschreven, dus niet "Editie 1a"),
 * niet in de prullenbak, niet openbaar gedeeld, met minstens één bestand of map erin.
 * Twee mappen voor dezelfde editie: de oudste map wint (bij gelijke datum de laagste naam), zodat de link niet wisselt.
 * Staat de hoofdmap zelf openbaar, dan geen enkele link.
 */
function buildPhotoLinks_(id) {
  var root = DriveApp.getFolderById(id);
  if (isOpenShared_(root)) {
    console.warn('Fotomap staat openbaar gedeeld: geen foto-links. Zet de map terug op Beperkt.');
    return {};
  }
  var best = {};
  var it = root.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    var name = f.getName();
    var n = editionNumber_(name);
    if (!n) continue;
    var created = f.getDateCreated().getTime();
    var b = best[n];
    if (b && (b.created < created || (b.created === created && b.name <= name))) continue;
    if (f.isTrashed() || isOpenShared_(f)) continue;
    if (!hasContent_(f)) continue;
    best[n] = { name: name, created: created, id: f.getId() };
  }
  var map = {};
  for (var k in best) map[k] = 'https://drive.google.com/drive/folders/' + best[k].id;
  return map;
}

/** True als er minstens één bestand of map in staat dat niet in de prullenbak ligt. */
function hasContent_(folder) {
  var its = [folder.getFiles(), folder.getFolders()];
  for (var i = 0; i < its.length; i++) {
    while (its[i].hasNext()) { if (!its[i].next().isTrashed()) return true; }
  }
  return false;
}

function getDocModified_(docId) {
  if (!USE_DRIVE_MODIFIED) return null;
  try {
    return DriveApp.getFileById(docId).getLastUpdated().toISOString();
  } catch (e) {
    return null;
  }
}

function shortError_(err) {
  var msg = (err && err.message) ? err.message : String(err);
  return msg.length > 200 ? msg.slice(0, 200) : msg;
}

/* ------------------------------------------------------------------ */
/* Doc lezen: alle tabellen uit alle tabs als 2D-array van strings      */
/* ------------------------------------------------------------------ */

/**
 * Alle tabellen uit alle tabs, BEHALVE de tab OVERVIEW_TAB_TITLE (en diens
 * subtabs): die wordt door updateOverview gevuld en is nooit bron.
 */
function collectTableGrids_(doc) {
  var bodies = [];
  var hasTabs = false;
  if (typeof doc.getTabs === 'function') {
    var walk = function (tabs) {
      for (var i = 0; i < tabs.length; i++) {
        var tab = tabs[i];
        hasTabs = true;
        if (isOverviewTab_(tab)) continue;
        try {
          bodies.push(tab.asDocumentTab().getBody());
        } catch (e) { /* geen documenttab */ }
        if (typeof tab.getChildTabs === 'function') walk(tab.getChildTabs());
      }
    };
    walk(doc.getTabs() || []);
  }
  // Alleen terugvallen op getBody() als er geen Tabs-API/tabs zijn; anders zou
  // getBody() (= eerste tab) de overzichtstab kunnen zijn.
  if (!hasTabs) bodies.push(doc.getBody());

  var grids = [];
  for (var b = 0; b < bodies.length; b++) {
    var tables = bodies[b].getTables();
    for (var t = 0; t < tables.length; t++) grids.push(tableToGrid_(tables[t]));
  }
  return grids;
}

function tableToGrid_(table) {
  var grid = [];
  for (var r = 0; r < table.getNumRows(); r++) {
    var row = table.getRow(r);
    var cells = [];
    for (var c = 0; c < row.getNumCells(); c++) cells.push(row.getCell(c).getText());
    grid.push(cells);
  }
  return grid;
}

/* ------------------------------------------------------------------ */
/* Zuivere functies (geen Google-services; getest in test.js)           */
/* ------------------------------------------------------------------ */

/** Kopcel normaliseren: trim, lowercase, ’ ‘ ` → ', meervoudige spaties → één. */
function normalizeHeader(s) {
  return String(s == null ? '' : s)
    .replace(/[\u2018\u2019\u201B\u0060\u00B4]/g, "'")
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Celwaarde opschonen; "–", "—", "-" (alleen) = leeg. */
function cleanCell(s) {
  var v = String(s == null ? '' : s).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^[-\u2013\u2014]$/.test(v)) return '';
  return v;
}

/**
 * Nederlandse datum → "YYYY-MM-DD" of null.
 * Ondersteunt o.a. "10 nov 2018", "10 november 2018", "1 mrt. 2020",
 * "za 10 nov 2018", "21-4-2019", "21/4/2019", "2019-04-21".
 */
function parseDate(s) {
  var v = cleanCell(s).toLowerCase();
  if (!v) return null;
  var m, d, mo, y;

  m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; return isoDate_(y, mo, d); }

  m = v.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; return isoDate_(y, mo, d); }

  // Optionele weekdag vooraan, dan dag, maandnaam (evt. met punt), jaar.
  m = v.match(/^(?:[a-z]+\.?,?\s+)?(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})$/);
  if (m) {
    mo = MONTHS[m[2]];
    if (!mo) return null;
    d = +m[1]; y = +m[3];
    return isoDate_(y, mo, d);
  }
  return null;
}

function isoDate_(y, mo, d) {
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1) return null;
  var dim = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  if (d > dim) return null;
  return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

/** Organisatoren splitsen op komma, " en ", "&", "+"; trimmen; leeg weg. */
function splitOrgs(s) {
  var v = cleanCell(s);
  if (!v) return [];
  return v.split(/\s*,\s*|\s+en\s+|\s*&\s*|\s*\+\s*/i)
    .map(function (x) { return cleanCell(x); })
    .filter(function (x) { return x !== ''; });
}

/** Volgnummer: "1", "1.", "#1", " 12 " → getal; anders null. */
function parseNumber(s) {
  var v = cleanCell(s).replace(/^#\s*/, '').replace(/\.$/, '');
  if (!/^\d+$/.test(v)) return null;
  var n = parseInt(v, 10);
  return n > 0 ? n : null;
}

/**
 * Bepaal kolomindexen aan de hand van de koprij. Geeft {veld: index} terug
 * als ALLE verwachte koppen aanwezig zijn (volgorde vrij), anders null.
 */
function mapHeaders(headerRow, spec) {
  var idx = {};
  var norm = (headerRow || []).map(normalizeHeader);
  for (var key in spec) {
    var pos = norm.indexOf(key);
    if (pos < 0) return null;
    idx[spec[key]] = pos;
  }
  return idx;
}

/**
 * 2D-array (eerste rij = kop) → records volgens spec.
 * kind: 'events' of 'planned'. Geeft {records, warnings} of null als de kop niet past.
 */
function tableToRecords(grid, kind) {
  var spec = kind === 'events' ? EVENTS_HEADERS : PLANNED_HEADERS;
  var label = kind === 'events' ? 'Alle evenementen' : 'Geplande edities';
  if (!grid || !grid.length) return null;
  var idx = mapHeaders(grid[0], spec);
  if (!idx) return null;

  var records = [];
  var warnings = [];
  var seen = {};
  var get = function (row, field) {
    var i = idx[field];
    return i < row.length ? cleanCell(row[i]) : '';
  };

  for (var r = 1; r < grid.length; r++) {
    var row = grid[r] || [];
    var allEmpty = row.every(function (c) { return cleanCell(c) === ''; });
    if (allEmpty) continue;
    var rowNo = r; // rijnummer onder de kop (1 = eerste datarij)

    var rawN = get(row, 'n');
    var n = parseNumber(rawN);
    if (n === null) {
      warnings.push('Rij ' + rowNo + ' in ' + label + ": nummer '" + rawN + "' niet herkend, overgeslagen");
      continue;
    }

    var rec;
    if (kind === 'events') {
      var rawDate = get(row, 'date');
      var date = parseDate(rawDate);
      if (!date) {
        warnings.push('Rij ' + rowNo + ' in ' + label + ": datum '" + rawDate + "' niet herkend, overgeslagen");
        continue;
      }
      rec = {
        n: n,
        date: date,
        orgs: splitOrgs(get(row, 'orgs')),
        dag: get(row, 'dag'),
        avond: get(row, 'avond'),
        type: get(row, 'type')
      };
    } else {
      rec = {
        n: n,
        when: get(row, 'when'),
        orgs: splitOrgs(get(row, 'orgs')),
        thema: get(row, 'thema'),
        status: get(row, 'status') || 'Gepland'
      };
    }
    if (seen[n]) warnings.push('Rij ' + rowNo + ' in ' + label + ': nummer ' + n + ' komt dubbel voor');
    seen[n] = true;
    records.push(rec);
  }
  records.sort(function (a, b) { return a.n - b.n; });
  return { records: records, warnings: warnings };
}

/** Naam vergelijkbaar maken: kleine letters, zonder accenten en dubbele spaties. */
function foldName(s) {
  return cleanCell(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Tabel Leden (Naam | Ook geschreven als) → {map: {gevouwen naam: officiële naam}, count}
 * of null als de kop niet past. Schrijfwijzen in "Ook geschreven als" scheiden met komma's.
 * Varianten die alleen in accenten of hoofdletters verschillen, herkent het script zelf.
 */
function membersFromGrid(grid) {
  if (!grid || !grid.length) return null;
  var idx = mapHeaders(grid[0], MEMBERS_HEADERS);
  if (!idx) return null;
  var map = Object.create(null), warnings = [], rows = [];
  var cell = function (row, i) { return i < row.length ? cleanCell(row[i]) : ''; };
  for (var r = 1; r < grid.length; r++) {
    var row = grid[r] || [];
    var name = cell(row, idx.name);
    if (name) rows.push({ name: name, aliases: cell(row, idx.aliases) });
  }
  // Eerst alle officiële namen, dan pas de andere schrijfwijzen: een officiële naam wint altijd.
  rows.forEach(function (m) { if (!map[foldName(m.name)]) map[foldName(m.name)] = m.name; });
  rows.forEach(function (m) {
    (m.aliases ? m.aliases.split(/\s*[,;]\s*/) : []).forEach(function (a) {
      var k = foldName(a);
      if (!k) return;
      if (map[k] && map[k] !== m.name) {
        warnings.push("Leden: '" + a + "' hoort al bij " + map[k] + ', genegeerd bij ' + m.name);
        return;
      }
      map[k] = m.name;
    });
  });
  return { map: map, count: rows.length, warnings: warnings };
}

/** Plaatshouders in Organisatoren die geen naam zijn. */
var NOT_A_NAME = /^(\?+|-+|nog niet bekend|onbekend|nnb|tbd|n\.?t\.?b\.?)$/i;

/** Zet organisatoren om naar de officiële naam uit Leden; onbekende namen blijven staan met één melding per naam. */
function applyMembers_(records, members, unknown) {
  records.forEach(function (rec) {
    var out = [];
    rec.orgs.forEach(function (o) {
      var name = members.map[foldName(o)];
      if (!name) {
        name = o;
        if (!NOT_A_NAME.test(o)) {
          if (!unknown[o]) unknown[o] = [];
          unknown[o].push(rec.n);
        }
      }
      if (out.indexOf(name) < 0) out.push(name);
    });
    rec.orgs = out;
  });
}

/**
 * Zoek in een lijst tabellen (2D-arrays) de twee juiste tabellen op koprij.
 * Geeft {ok:true, events, planned, warnings} of {ok:false, error}.
 */
function extractFromGrids(grids) {
  var events = null, planned = null, members = null;
  var warnings = [];
  for (var i = 0; i < grids.length; i++) {
    var mb = membersFromGrid(grids[i]);
    if (mb) {
      if (members) { warnings.push('Meer dan één tabel "Leden" gevonden; alleen de eerste gebruikt'); }
      else members = mb;
      continue;
    }
    var ev = tableToRecords(grids[i], 'events');
    if (ev) {
      if (events) { warnings.push('Meer dan één tabel "Alle evenementen" gevonden; alleen de eerste gebruikt'); }
      else events = ev;
      continue;
    }
    var pl = tableToRecords(grids[i], 'planned');
    if (pl) {
      if (planned) { warnings.push('Meer dan één tabel "Geplande edities" gevonden; alleen de eerste gebruikt'); }
      else planned = pl;
    }
  }
  if (!events) {
    return { ok: false, error: 'Tabel "Alle evenementen" niet gevonden (koprij gewijzigd?)' };
  }
  if (!planned) {
    warnings.push('Tabel "Geplande edities" niet gevonden (koprij gewijzigd?)');
    planned = { records: [], warnings: [] };
  }
  var extra = [];
  if (members && members.count) {
    extra = extra.concat(members.warnings);
    var unknown = Object.create(null);
    applyMembers_(events.records, members, unknown);
    applyMembers_(planned.records, members, unknown);
    Object.keys(unknown).forEach(function (o) {
      extra.push("'" + o + "' staat niet in Leden (editie " + joinNl(unknown[o].map(String)) + ')');
    });
  }
  return {
    ok: true,
    events: events.records,
    planned: planned.records,
    warnings: events.warnings.concat(planned.warnings, warnings, extra)
  };
}

/* ------------------------------------------------------------------ */
/* Overzicht: zuivere berekening (geen Google-services; getest)         */
/* ------------------------------------------------------------------ */

var MONTH_ABBR = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
var WEEKDAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
var WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // ma..zo, voor gelijke aantallen

/** "YYYY-MM-DD" → dagnummer (UTC, dus geen zomertijdgedoe). */
function isoToDayNumber_(iso) {
  var p = String(iso).split('-');
  return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
}
function isoWeekday_(iso) {
  var p = String(iso).split('-');
  return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay();
}
/** "2020-03-14" → "14 mrt 2020" */
function formatDayMonthYear(iso) {
  var p = String(iso).split('-');
  return (+p[2]) + ' ' + MONTH_ABBR[+p[1] - 1] + ' ' + p[0];
}
/** "2021-11-06" → "nov 2021" */
function formatMonthYear(iso) {
  var p = String(iso).split('-');
  return MONTH_ABBR[+p[1] - 1] + ' ' + p[0];
}
/** ["a"] → "a"; ["a","b"] → "a en b"; ["a","b","c"] → "a, b en c" */
function joinNl(list) {
  if (!list.length) return '';
  if (list.length === 1) return String(list[0]);
  return list.slice(0, -1).join(', ') + ' en ' + list[list.length - 1];
}
function plural_(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
/** Getal met 1 decimaal en komma: 2.3157 → "2,3" */
function formatDecimal1(x) { return (Math.round(x * 10) / 10).toFixed(1).replace('.', ','); }

/**
 * Bereken alle overzichtscijfers uit de records van extractFromGrids.
 * events: [{n, date:'YYYY-MM-DD', orgs:[...]}], planned: [{n, orgs:[...]}].
 */
function computeOverview(events, planned) {
  events = (events || []).filter(function (e) { return e && e.date; });
  planned = planned || [];
  var byN = events.slice().sort(function (a, b) { return a.n - b.n; });
  var byDate = events.slice().sort(function (a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : a.n - b.n;
  });
  var count = events.length;
  var maxN = 0;
  byN.forEach(function (e) { if (e.n > maxN) maxN = e.n; });

  // Organisatoren (volgorde van eerste optreden, op editienummer)
  var orgs = {};
  var orgList = [];
  byN.forEach(function (e) {
    (e.orgs || []).forEach(function (name) {
      var o = orgs[name];
      if (!o) {
        o = orgs[name] = { name: name, count: 0, editions: [], firstN: e.n, firstDate: e.date, lastN: e.n, lastDate: e.date, order: orgList.length };
        orgList.push(o);
      }
      if (o.editions.indexOf(e.n) < 0) { o.count++; o.editions.push(e.n); }
      o.lastN = e.n; o.lastDate = e.date;
    });
  });

  // Kerncijfers
  var firstDate = count ? byDate[0].date : null;
  var lastDate = count ? byDate[count - 1].date : null;
  var spanDays = count ? isoToDayNumber_(lastDate) - isoToDayNumber_(firstDate) : 0;
  var gaps = [];
  for (var i = 1; i < byDate.length; i++) {
    gaps.push({
      days: isoToDayNumber_(byDate[i].date) - isoToDayNumber_(byDate[i - 1].date),
      from: byDate[i - 1].date, to: byDate[i].date,
      fromN: byDate[i - 1].n, toN: byDate[i].n
    });
  }
  var longest = null, shortest = null;
  gaps.forEach(function (g) {
    if (!longest || g.days > longest.days) longest = g;
    if (!shortest || g.days < shortest.days) shortest = g;
  });

  // Wie is aan de beurt
  var turn = orgList.map(function (o) {
    var pl = planned
      .filter(function (p) { return (p.orgs || []).indexOf(o.name) >= 0; })
      .map(function (p) { return p.n; })
      .sort(function (a, b) { return a - b; });
    return { name: o.name, lastN: o.lastN, lastDate: o.lastDate, lastLabel: formatMonthYear(o.lastDate), ago: maxN - o.lastN, planned: pl };
  }).sort(function (a, b) {
    return (b.ago - a.ago) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  });

  // Wie organiseerde hoe vaak
  var freqRows = orgList.slice().sort(function (a, b) {
    return (b.count - a.count) || (a.firstN - b.firstN) || (a.order - b.order);
  }).map(function (o) { return { name: o.name, count: o.count, editions: o.editions.slice() }; });
  var total = 0;
  freqRows.forEach(function (r) { total += r.count; });
  var average = orgList.length ? total / orgList.length : 0;

  // Edities per jaar (ook jaren zonder editie)
  var perYear = [];
  if (count) {
    var y0 = +firstDate.slice(0, 4), y1 = +lastDate.slice(0, 4);
    var perYearMap = {};
    events.forEach(function (e) { var y = +e.date.slice(0, 4); perYearMap[y] = (perYearMap[y] || 0) + 1; });
    for (var y = y0; y <= y1; y++) perYear.push({ year: y, count: perYearMap[y] || 0 });
  }

  // Weetjes
  var facts = [];
  if (shortest) {
    facts.push('Snelste opvolging: ' + plural_(shortest.days, 'dag', 'dagen') +
      ' tussen editie ' + shortest.fromN + ' en ' + shortest.toN + '.');
    facts.push('Gemiddeld ' + plural_(Math.round(spanDays / gaps.length), 'dag', 'dagen') + ' tussen twee edities.');
  }
  if (count) {
    var wd = [0, 0, 0, 0, 0, 0, 0];
    events.forEach(function (e) { wd[isoWeekday_(e.date)]++; });
    var days = WEEKDAY_ORDER.filter(function (d) { return wd[d] > 0; })
      .sort(function (a, b) { return (wd[b] - wd[a]) || (WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b)); });
    facts.push('Dag van de week: ' + days.map(function (d) { return wd[d] + ' keer op ' + WEEKDAYS[d]; }).join(', ') + '.');
  }
  var nye = byN.filter(function (e) { return e.date.slice(5) === '12-31'; }).map(function (e) { return e.n; });
  if (nye.length) facts.push('Oud en nieuw gevierd bij ' + (nye.length === 1 ? 'editie ' : 'edities ') + joinNl(nye) + '.');
  var big = byN.filter(function (e) { return (e.orgs || []).length >= 3; });
  if (big.length) {
    var allThree = big.every(function (e) { return e.orgs.length === 3; });
    facts.push((big.length === 1 ? 'Editie ' : 'Edities ') + joinNl(big.map(function (e) { return e.n; })) +
      (big.length === 1 ? ' had ' : ' hadden ') + (allThree ? 'drie' : 'drie of meer') + ' organisatoren.');
  }
  if (orgList.length) {
    var newest = orgList.slice(-5).map(function (o) { return o.name + ' (' + o.firstDate.slice(0, 4) + ')'; });
    facts.push((newest.length === 1 ? 'Nieuwste organisator: ' : 'Nieuwste organisatoren: ') + joinNl(newest) + '.');
  }

  return {
    editions: count,
    organizers: orgList.length,
    years: count ? Math.round(spanDays / 365.25) : 0,
    firstDate: firstDate,
    lastDate: lastDate,
    maxN: maxN,
    longestGap: longest ? { days: longest.days, from: longest.from, to: longest.to, fromLabel: formatDayMonthYear(longest.from), toLabel: formatDayMonthYear(longest.to) } : null,
    turn: turn,
    frequency: { rows: freqRows, total: total, average: average, averageLabel: formatDecimal1(average) },
    perYear: perYear,
    facts: facts
  };
}

/** Date of al opgemaakte string → "19 dec 2026, 14:05" (lokale tijd van de runtime). */
function formatStamp(now) {
  if (typeof now === 'string') return now;
  var d = now || new Date();
  var hh = d.getHours(), mm = d.getMinutes();
  return d.getDate() + ' ' + MONTH_ABBR[d.getMonth()] + ' ' + d.getFullYear() + ', ' +
    (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
}

/**
 * Overzicht → lijst blokken voor de doc. Typen: h1, h2, p, italic, bullet,
 * table ({rows: [[string]], header: true → eerste rij vet}).
 */
function buildOverviewBlocks(ov, now) {
  var B = [];
  B.push({ type: 'h1', text: 'Overzicht' });
  B.push({ type: 'italic', text: 'Automatisch bijgewerkt op ' + formatStamp(now) +
    ' uit tab Gegevens. Niet handmatig aanpassen: wijzigingen hier worden overschreven.' });

  B.push({ type: 'h2', text: 'Kerncijfers' });
  var gap = ov.longestGap;
  B.push({ type: 'table', header: true, rows: [
    [String(ov.editions), String(ov.organizers), String(ov.years), gap ? String(gap.days) : '–'],
    [ov.editions === 1 ? 'editie' : 'edities',
     ov.organizers === 1 ? 'organisator' : 'organisatoren',
     'jaar',
     gap ? (gap.days === 1 ? 'dag' : 'dagen') + ' langste pauze: ' + gap.fromLabel + ' tot ' + gap.toLabel : 'dagen langste pauze']
  ] });

  B.push({ type: 'h2', text: 'Wie is aan de beurt' });
  B.push({ type: 'p', text: 'Per organisator de laatste editie, langst geleden bovenaan.' });
  var turnRows = [['Organisator', 'Laatste keer', 'Edities geleden', 'Gepland']];
  ov.turn.forEach(function (t) {
    turnRows.push([t.name, 'Editie ' + t.lastN + ' (' + t.lastLabel + ')', String(t.ago), t.planned.join(', ')]);
  });
  B.push({ type: 'table', header: true, rows: turnRows });

  B.push({ type: 'h2', text: 'Wie organiseerde hoe vaak' });
  var f = ov.frequency;
  B.push({ type: 'p', text: plural_(f.total, 'organisatiebeurt', 'organisatiebeurten') + ' verdeeld over ' +
    plural_(ov.organizers, 'organisator', 'organisatoren') + ', gemiddeld ' + f.averageLabel + ' per persoon.' });
  var freqRows = [['Organisator', 'Aantal keer', 'Edities']];
  f.rows.forEach(function (r) { freqRows.push([r.name, String(r.count), r.editions.join(', ')]); });
  B.push({ type: 'table', header: true, rows: freqRows });

  B.push({ type: 'h2', text: 'Edities per jaar' });
  var yearRows = [['Jaar', 'Edities', '']];
  ov.perYear.forEach(function (y) { yearRows.push([String(y.year), String(y.count), new Array(y.count + 1).join('\u2587')]); });
  B.push({ type: 'table', header: true, rows: yearRows });

  B.push({ type: 'h2', text: 'Weetjes' });
  if (ov.facts.length) ov.facts.forEach(function (t) { B.push({ type: 'bullet', text: t }); });
  else B.push({ type: 'p', text: 'Nog te weinig edities voor weetjes.' });
  return B;
}

/** Bytes (Apps Script: signed) → hex. */
function bytesToHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] + 256) % 256;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Overzicht: doc schrijven en trigger (dunne laag rond DocumentApp)     */
/* ------------------------------------------------------------------ */

function isOverviewTab_(tab) {
  var title = '';
  try { title = typeof tab.getTitle === 'function' ? tab.getTitle() : ''; } catch (e) { title = ''; }
  return normalizeHeader(title) === normalizeHeader(OVERVIEW_TAB_TITLE);
}

function findOverviewTab_(doc) {
  if (typeof doc.getTabs !== 'function') return null;
  var found = null;
  var walk = function (tabs) {
    for (var i = 0; i < tabs.length && !found; i++) {
      if (isOverviewTab_(tabs[i])) { found = tabs[i]; return; }
      if (typeof tabs[i].getChildTabs === 'function') walk(tabs[i].getChildTabs());
    }
  };
  walk(doc.getTabs() || []);
  return found;
}

/**
 * Vult tab "Overzicht" opnieuw als de brondata veranderd is.
 * Geeft 'bijgewerkt', 'ongewijzigd' of 'overgeslagen' (andere run bezig) terug.
 * Bij een fout wordt niets opgeslagen en volgt een exception (zichtbaar in Uitvoeringen).
 */
function updateOverview() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return 'overgeslagen';
  try {
    refreshPhotoLinks_(); // fotomappen verversen, ook als de doc niet veranderd is; gooit nooit
    var props = PropertiesService.getScriptProperties();
    var docId = getDocId_();
    var doc;
    try {
      doc = DocumentApp.openById(docId);
    } catch (err) {
      throw new Error('Document niet te openen (controleer DOC_ID en autorisatie)');
    }
    var data = extractFromGrids(collectTableGrids_(doc));
    if (!data.ok) throw new Error(data.error);

    var hashInput = JSON.stringify({ d: docId, c: CONTRACT_VERSION, o: OVERVIEW_VERSION, t: OVERVIEW_TAB_TITLE, e: data.events, p: data.planned });
    var hash = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, hashInput, Utilities.Charset.UTF_8));
    if (props.getProperty('OVERVIEW_HASH') === hash) return 'ongewijzigd';

    var tab = findOverviewTab_(doc);
    if (!tab) {
      throw new Error('Tab "' + OVERVIEW_TAB_TITLE + '" niet gevonden. Maak in de doc een tab met precies deze naam; het script maakt zelf geen tabs aan.');
    }
    var blocks = buildOverviewBlocks(computeOverview(data.events, data.planned), stampNow_());
    writeBlocks_(tab.asDocumentTab().getBody(), blocks);
    // Wijzigingen nu wegschrijven: een schrijffout komt dan vóór het opslaan
    // van de hash naar boven (en binnen het lock), niet pas na afloop van het script.
    if (typeof doc.saveAndClose === 'function') doc.saveAndClose();
    props.setProperty('OVERVIEW_HASH', hash);
    return 'bijgewerkt';
  } finally {
    lock.releaseLock();
  }
}

/** Tijdstempel in de tijdzone van het script (appsscript.json: Europe/Amsterdam). */
function stampNow_() {
  var tz = 'Europe/Amsterdam';
  try { tz = Session.getScriptTimeZone() || tz; } catch (e) { /* standaard */ }
  var p = Utilities.formatDate(new Date(), tz, 'd|M|yyyy|HH:mm').split('|');
  return p[0] + ' ' + MONTH_ABBR[+p[1] - 1] + ' ' + p[2] + ', ' + p[3];
}

/** Schrijft blokken naar een (tab-)body. Alles wat er stond verdwijnt. */
function writeBlocks_(body, blocks) {
  // Lege slotparagraaf vóór clear(): clear() kan falen als de body op een
  // lijstitem of tabel eindigt (en na de eerste run eindigt hij op een lijst).
  body.appendParagraph('');
  body.clear();
  // clear() laat één lege paragraaf staan; die verwijderen we na het schrijven
  // (de laatste paragraaf van een body kan niet weg, de eerste wel).
  var leftover = body.getNumChildren() > 0 ? body.getChild(0) : null;
  var H = DocumentApp.ParagraphHeading;
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    if (b.type === 'table') {
      var table = body.appendTable(b.rows);
      for (var r = 0; r < b.rows.length; r++) {
        for (var c = 0; c < b.rows[r].length; c++) {
          if (b.rows[r][c] === '') continue;
          table.getRow(r).getCell(c).editAsText().setBold(!!b.header && r === 0);
        }
      }
    } else if (b.type === 'bullet') {
      body.appendListItem(b.text).setGlyphType(DocumentApp.GlyphType.BULLET).editAsText().setBold(false).setItalic(false);
    } else {
      var p = body.appendParagraph(b.text);
      p.setHeading(b.type === 'h1' ? H.HEADING1 : b.type === 'h2' ? H.HEADING2 : H.NORMAL);
      p.editAsText().setItalic(b.type === 'italic');
    }
  }
  if (leftover && body.getNumChildren() > 1) {
    try { leftover.removeFromParent(); } catch (e) { /* laten staan: alleen een lege regel bovenaan */ }
  }
}

/**
 * EENMALIG uitvoeren in de editor: zet de tijdtrigger (elke TRIGGER_MINUTES
 * minuten) en vult het overzicht direct één keer.
 */
function installTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'updateOverview') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('updateOverview').timeBased().everyMinutes(TRIGGER_MINUTES).create();
  // Voor elk uur: .everyHours(1) in plaats van .everyMinutes(TRIGGER_MINUTES)
  PropertiesService.getScriptProperties().deleteProperty('OVERVIEW_HASH');
  return updateOverview();
}

/* ------------------------------------------------------------------ */
/* Foto's uit de WhatsApp-export sorteren (eenmalig, handmatig starten) */
/* ------------------------------------------------------------------ */

/** Map met de (uitgepakte) WhatsApp-export. Overschrijfbaar via Script Property EXPORT_FOLDER_ID. */
var EXPORT_FOLDER_ID = '1GXs8C6WevwPoEpU8rEteVhxizojInrIW';

/** Een foto of video hoort bij een editie vanaf de dag ervoor tot en met zoveel maanden erna. */
var SORT_MONTHS_AFTER = 2;

/** Na zoveel seconden stopt een run en plant hij zichzelf opnieuw in (Apps Script stopt hard na 6 minuten). */
var SORT_TIME_BUDGET_SECONDS = 270;

/**
 * Datum (YYYY-MM-DD) uit een WhatsApp-bestandsnaam, alleen voor foto's en video's. Anders null.
 * iPhone: "00013251-PHOTO-2024-03-30-19-14-19.jpg", "…-VIDEO-…", "…-GIF-…".
 * Android: "IMG-20240330-WA0012.jpg", "VID-20240330-WA0003.mp4".
 * Stickers, spraakberichten, documenten en de chattekst geven null.
 */
function mediaDateFromName(name) {
  var s = String(name || '');
  var m = /(?:^|-)(?:PHOTO|VIDEO|GIF)-(\d{4})-(\d{2})-(\d{2})(?:-|\.)/i.exec(s);
  if (!m) m = /^(?:IMG|VID)-(\d{4})(\d{2})(\d{2})-WA\d+/i.exec(s);
  if (!m) return null;
  return isoDate_(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** Zelfde dag, zoveel maanden later. Bestaat die dag niet (31 dec + 2 maanden), dan de laatste dag van die maand. */
function addMonths_(iso, months) {
  var p = String(iso).split('-');
  var total = Number(p[0]) * 12 + Number(p[1]) - 1 + months;
  var y = Math.floor(total / 12), mo = total % 12 + 1;
  for (var d = Number(p[2]); d > 27; d--) {
    var out = isoDate_(y, mo, d);
    if (out) return out;
  }
  return isoDate_(y, mo, Number(p[2]));
}

/** Dagnummer van carnavalszondag: zeven weken voor Pasen (gregoriaanse paasformule). */
function carnivalSunday_(year) {
  var a = year % 19, b = Math.floor(year / 100), c = year % 100;
  var h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  var l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  var q = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return isoToDayNumber_(isoDate_(year, Math.floor(q / 31), q % 31 + 1)) - 49;
}

/**
 * Map waar een foto of video van deze dag hoort: {n: editienummer}, {name: 'Carnaval 2025'} of null (blijft in de export).
 * 1. De dag voor, van en na een editie: altijd die editie.
 * 2. Carnaval (vrijdag t/m woensdag) en Nieuwjaar (31 dec t/m 2 jan) krijgen een eigen map, ook binnen de periode van
 *    een editie. Was de jaarwisseling zelf een editie, dan blijft alles bij die editie.
 * 3. Anders de laatste editie die hooguit SORT_MONTHS_AFTER maanden eerder was. Een periode stopt dus zodra de volgende begint.
 */
function sortTarget(iso, events) {
  var day = isoToDayNumber_(iso), near = null, period = null;
  var year = Number(iso.slice(0, 4)), md = iso.slice(5);
  var newYear = md === '12-31' ? year + 1 : (md === '01-01' || md === '01-02' ? year : 0);
  (events || []).forEach(function (e) {
    var diff = day - isoToDayNumber_(e.date);
    if (Math.abs(diff) <= 1 && (!near || Math.abs(diff) < near.dist)) near = { n: e.n, dist: Math.abs(diff) };
    if (diff >= -1 && iso <= addMonths_(e.date, SORT_MONTHS_AFTER) && (!period || e.date > period.date)) period = e;
    if (newYear && (e.date === (newYear - 1) + '-12-31' || e.date === newYear + '-01-01')) newYear = 0;
  });
  if (near) return { n: near.n };
  if (newYear) return { name: 'Nieuwjaar ' + newYear };
  var carnival = day - carnivalSunday_(year);
  if (carnival >= -2 && carnival <= 3) return { name: 'Carnaval ' + year };
  return period ? { n: period.n } : null;
}

function getExportFolderId_() {
  try {
    var p = PropertiesService.getScriptProperties().getProperty('EXPORT_FOLDER_ID');
    if (p && String(p).trim()) return String(p).trim();
  } catch (e) { /* standaard */ }
  return EXPORT_FOLDER_ID;
}

/** Alle mappen onder (en inclusief) de exportmap; de fotomap zelf (skipId) en alles daaronder tellen nooit mee. */
function exportFolders_(rootId, skipId) {
  var out = [], queue = [DriveApp.getFolderById(rootId)];
  while (queue.length) {
    var f = queue.shift();
    out.push(f);
    var it = f.getFolders();
    while (it.hasNext()) {
      var sub = it.next();
      if (skipId && sub.getId() === skipId) continue;
      queue.push(sub);
    }
  }
  return out;
}

/** {editienummer: Folder} uit de fotomap; bij twee mappen voor één editie de oudste. */
function editionFolders_(rootId) {
  var best = {};
  var it = DriveApp.getFolderById(rootId).getFolders();
  while (it.hasNext()) {
    var f = it.next();
    var n = editionNumber_(f.getName());
    if (!n || f.isTrashed()) continue;
    if (!best[n] || f.getDateCreated() < best[n].getDateCreated()) best[n] = f;
  }
  return best;
}

/** "Carnaval 2025" → "2025-03-02 · Carnaval 2025" (carnavalszondag), "Nieuwjaar 2025" → "2025-01-01 · Nieuwjaar 2025". Anders null. */
function specialFolderName_(name) {
  var m = /^\s*(?:\d{4}-\d{2}-\d{2}\s*·?\s*)?(carnaval|nieuwjaar)\s+(\d{4})\s*$/i.exec(name);
  if (!m) return null;
  if (m[1].toLowerCase() === 'nieuwjaar') return m[2] + '-01-01 · Nieuwjaar ' + m[2];
  return new Date(carnivalSunday_(Number(m[2])) * 864e5).toISOString().slice(0, 10) + ' · Carnaval ' + m[2];
}

/** Editiemap met de datum vooraan. Zonder bekende datum alleen "Editie 24". Eigen tekst achter het nummer blijft staan. */
function editionFolderName_(name, date) {
  var m = EDITION_FOLDER.exec(name);
  if (!m) return name;
  var rest = m[2].replace(/^[\s·]+|\s+$/g, '');
  if (parseDate(rest)) rest = '';
  return (date ? date + ' · ' : '') + 'Editie ' + (m[1].length < 2 ? '0' : '') + m[1] + (rest ? ' · ' + rest : '');
}

/** {editienummer: YYYY-MM-DD}, ook voor geplande edities met een exacte datum of een jaarwisseling. */
function editionDates_(data) {
  var out = {};
  data.planned.forEach(function (p) {
    var ny = /^jaarwisseling\s+(\d{4})/i.exec(p.when || '');
    var date = ny ? ny[1] + '-12-31' : parseDate(p.when);
    if (date) out[p.n] = date;
  });
  data.events.forEach(function (e) { out[e.n] = e.date; });
  return out;
}

/**
 * Zet de datum vooraan in de namen van de editie-, carnaval- en nieuwjaarsmappen, zodat ze in Drive op volgorde staan.
 * Handmatig starten; opnieuw draaien kan altijd, bijvoorbeeld als een geplande editie een datum krijgt. Links blijven werken.
 */
function renameFolders() {
  var data = extractFromGrids(collectTableGrids_(DocumentApp.openById(getDocId_())));
  if (!data.ok) throw new Error(data.error);
  var rootId = getPhotosFolderId_();
  if (!rootId) throw new Error('PHOTOS_FOLDER_ID is leeg: er is geen fotomap');
  var dates = editionDates_(data), editions = editionFolders_(rootId), todo = [];
  Object.keys(editions).forEach(function (n) {
    todo.push({ folder: editions[n], name: editionFolderName_(editions[n].getName(), dates[n]) });
  });
  var it = DriveApp.getFolderById(rootId).getFolders();
  while (it.hasNext()) {
    var f = it.next();
    var special = f.isTrashed() ? null : specialFolderName_(f.getName());
    if (special) todo.push({ folder: f, name: special });
  }
  var changed = todo.filter(function (t) { return t.folder.getName() !== t.name; });
  changed.forEach(function (t) { t.folder.setName(t.name); });
  refreshPhotoLinks_();
  var summary = changed.length + ' van de ' + todo.length + ' mappen hernoemd.';
  console.log(summary);
  return summary;
}

/** Submap voor carnaval of Nieuwjaar, met of zonder datum in de naam; bestaat hij niet, dan wordt hij aangemaakt. */
function namedFolder_(rootId, name) {
  var root = DriveApp.getFolderById(rootId);
  var full = specialFolderName_(name);
  var it = root.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (specialFolderName_(f.getName()) === full && !f.isTrashed()) return f;
  }
  return root.createFolder(full);
}

/**
 * Verplaatst foto's en video's uit de exportmap naar de map die sortTarget aanwijst. De datum komt uit de bestandsnaam
 * (moment van versturen in de groep), niet uit de bestandsdatum. Wat nergens past, blijft in de export.
 * Veilig om opnieuw te draaien: verplaatste bestanden staan er niet meer.
 * Duurt het langer dan SORT_TIME_BUDGET_SECONDS, dan plant hij zichzelf over een minuut opnieuw in.
 */
function sortPhotos() {
  var start = Date.now();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return 'overgeslagen (andere run bezig)';
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === 'sortPhotos') ScriptApp.deleteTrigger(t);
    });
    var doc;
    try { doc = DocumentApp.openById(getDocId_()); }
    catch (err) { throw new Error('Document niet te openen (controleer DOC_ID en autorisatie)'); }
    var data = extractFromGrids(collectTableGrids_(doc));
    if (!data.ok) throw new Error(data.error);

    var photosId = getPhotosFolderId_(), exportId = getExportFolderId_();
    if (!photosId) throw new Error('PHOTOS_FOLDER_ID is leeg: er is geen fotomap om naar te sorteren');
    if (photosId === exportId) throw new Error('Exportmap en fotomap zijn dezelfde map: niets verplaatst');
    var folders = editionFolders_(photosId);
    var sources = exportFolders_(exportId, photosId);
    var moved = {}, missing = {}, special = {}, total = 0, done = true;
    var overTime = function (share) { return (Date.now() - start) / 1000 > SORT_TIME_BUDGET_SECONDS * (share || 1); };

    for (var s = 0; s < sources.length && done; s++) {
      // Eerst de hele map uitlezen, dan pas verplaatsen: verplaatsen tijdens het bladeren kan bestanden laten overslaan.
      // Uitlezen krijgt hooguit de helft van de tijd, zodat elke run ook echt iets verplaatst.
      var batch = [];
      var it = sources[s].searchFiles('trashed = false');
      while (it.hasNext()) {
        if (overTime(0.5)) { done = false; break; }
        var file = it.next();
        var iso = mediaDateFromName(file.getName());
        var target = iso && sortTarget(iso, data.events);
        if (!target) continue;
        if (target.n && !folders[target.n]) { missing[target.n] = (missing[target.n] || 0) + 1; continue; }
        batch.push({ file: file, target: target });
      }
      for (var b = 0; b < batch.length; b++) {
        if (overTime()) { done = false; break; }
        var t = batch[b].target;
        var label = t.name || 'Editie ' + t.n;
        var dest = t.name ? (special[t.name] || (special[t.name] = namedFolder_(photosId, t.name))) : folders[t.n];
        batch[b].file.moveTo(dest);
        moved[label] = (moved[label] || 0) + 1;
        total++;
      }
    }

    var labelKey = function (label) { return label.replace(/^Editie (\d)$/, 'Editie 0$1'); };
    var lines = Object.keys(moved).sort(function (a, b) { return labelKey(a) < labelKey(b) ? -1 : 1; })
      .map(function (k) { return k + ': ' + moved[k]; });
    Object.keys(missing).forEach(function (k) {
      lines.push('Editie ' + k + ': ' + missing[k] + ' bestanden gevonden, maar geen map "Editie ' + k + '" in de fotomap');
    });
    if (!done) {
      ScriptApp.newTrigger('sortPhotos').timeBased().after(60 * 1000).create();
      lines.push('Nog niet klaar: gaat over een minuut vanzelf verder.');
    } else {
      lines.push('Klaar.');
    }
    var summary = total + ' bestanden verplaatst. ' + lines.join(' | ');
    console.log(summary);
    if (total) refreshPhotoLinks_();
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* Voorselectie: vermoedelijke memes en screenshots apart zetten        */
/* ------------------------------------------------------------------ */

/** Submap in elke editie-, carnaval- en nieuwjaarsmap waar markSuspects de verdachte bestanden in zet. */
var CHECK_FOLDER_NAME = 'Te controleren';

/** Foto's die binnen zoveel seconden na elkaar in de groep zijn gezet, horen bij dezelfde reeks. */
var SERIES_GAP_SECONDS = 120;

/** Een reeks van zoveel foto's of video's is vrijwel altijd van een echt moment en blijft staan. */
var SERIES_MIN = 5;

/** Moment van versturen in seconden, uit "…-PHOTO-2024-03-30-19-14-19.jpg". Staat er geen tijd in de naam, dan null. */
function mediaTimeFromName_(name) {
  var m = /(?:^|-)(?:PHOTO|VIDEO)-(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})/i.exec(String(name || ''));
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000 : null;
}

/** Heeft deze foto het formaat van een screenshot, meme of uitsnede? Telefooncamera's maken 4:3 of 16:9. */
function looksLikeScreenshot(width, height) {
  var a = Math.min(width, height), b = Math.max(width, height);
  if (!a) return false; // afmetingen onbekend: niet verdacht maken
  if (a < 700) return true;
  if (a === 750 && b === 1334) return true; // schermformaat iPhone 6, 7, 8 en SE
  return Math.abs(b - a * 4 / 3) > 2 && Math.abs(b - a * 16 / 9) > 2;
}

/**
 * Kiest uit de bestanden van één map [{id, name, width, height}] je moet nakijken.
 * Gifs altijd. Foto's met een afwijkend formaat, behalve in een reeks van SERIES_MIN of meer. Video's nooit.
 */
function pickSuspects(files) {
  var timed = [], series = {};
  files.forEach(function (f) {
    var time = mediaTimeFromName_(f.name);
    if (time !== null) timed.push({ id: f.id, time: time });
  });
  timed.sort(function (a, b) { return a.time - b.time; });
  for (var i = 0; i < timed.length;) {
    var j = i + 1;
    while (j < timed.length && timed[j].time - timed[j - 1].time <= SERIES_GAP_SECONDS) j++;
    for (var k = i; k < j; k++) series[timed[k].id] = j - i;
    i = j;
  }
  return files.filter(function (f) {
    if (!mediaDateFromName(f.name)) return false; // zelf toegevoegd bestand: afblijven
    if (/(?:^|-)GIF-\d{4}-/i.test(f.name)) return true;
    if (/(?:^|-)VIDEO-\d{4}-|^VID-/i.test(f.name)) return false;
    return (series[f.id] || 1) < SERIES_MIN && looksLikeScreenshot(f.width, f.height);
  });
}

/** Alle bestanden direct in een map, met afmetingen. Gebruikt de geavanceerde Drive-service (staat in appsscript.json). */
function listMedia_(folderId) {
  if (typeof Drive === 'undefined') throw new Error('Drive-service ontbreekt: plak ook de nieuwe appsscript.json');
  var out = [], token = null;
  do {
    var page = Drive.Files.list({
      q: "'" + folderId + "' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'",
      fields: 'nextPageToken, files(id, name, imageMediaMetadata(width, height))',
      pageSize: 1000,
      pageToken: token
    });
    (page.files || []).forEach(function (f) {
      var size = f.imageMediaMetadata || {};
      out.push({ id: f.id, name: f.name, width: size.width || 0, height: size.height || 0 });
    });
    token = page.nextPageToken;
  } while (token);
  return out;
}

/** De editie-, carnaval- en nieuwjaarsmappen in de fotomap, op naam. */
function albumFolders_() {
  var rootId = getPhotosFolderId_();
  if (!rootId) throw new Error('PHOTOS_FOLDER_ID is leeg: er is geen fotomap');
  var out = [], it = DriveApp.getFolderById(rootId).getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed() && (editionNumber_(f.getName()) || specialFolderName_(f.getName()))) out.push(f);
  }
  return out.sort(function (a, b) { return a.getName() < b.getName() ? -1 : 1; });
}

/** De submap "Te controleren" van een map, of null. */
function checkFolder_(album) {
  var it = album.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (f.getName() === CHECK_FOLDER_NAME && !f.isTrashed()) return f;
  }
  return null;
}

/**
 * Loopt alle mappen langs met work(album, overTime) → {moved, done}. Plant zichzelf na SORT_TIME_BUDGET_SECONDS
 * opnieuw in onder de naam handler, net als sortPhotos.
 */
function forEachAlbum_(handler, work, verb) {
  var start = Date.now();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return 'overgeslagen (andere run bezig)';
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === handler) ScriptApp.deleteTrigger(t);
    });
    var overTime = function () { return (Date.now() - start) / 1000 > SORT_TIME_BUDGET_SECONDS; };
    var albums = albumFolders_(), lines = [], total = 0, done = true;
    for (var i = 0; i < albums.length && done; i++) {
      var r = work(albums[i], overTime);
      if (r.moved) lines.push(albums[i].getName() + ': ' + r.moved);
      total += r.moved;
      done = r.done;
    }
    if (!done) ScriptApp.newTrigger(handler).timeBased().after(60 * 1000).create();
    lines.push(done ? 'Klaar.' : 'Nog niet klaar: gaat over een minuut vanzelf verder.');
    var summary = total + ' ' + (verb || 'bestanden verplaatst') + '. ' + lines.join(' | ');
    console.log(summary);
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Zet vermoedelijke memes en screenshots per map in de submap "Te controleren". Verwijdert niets.
 * Eenmalig handmatig starten. Na returnChecked niet opnieuw draaien: dan worden goedgekeurde foto's weer apart gezet.
 */
function markSuspects() {
  return forEachAlbum_('markSuspects', function (album, overTime) {
    var suspects = pickSuspects(listMedia_(album.getId())), moved = 0;
    if (!suspects.length) return { moved: 0, done: true };
    var dest = checkFolder_(album) || album.createFolder(CHECK_FOLDER_NAME);
    for (; moved < suspects.length; moved++) {
      if (overTime()) return { moved: moved, done: false };
      DriveApp.getFileById(suspects[moved].id).moveTo(dest);
    }
    return { moved: moved, done: true };
  });
}

/**
 * Na het nakijken: zet alles wat nog in "Te controleren" staat terug in de map erboven.
 * De lege submap gaat naar de prullenbak; bestanden worden nooit verwijderd.
 */
function returnChecked() {
  return forEachAlbum_('returnChecked', function (album, overTime) {
    var sub = checkFolder_(album), files = [], moved = 0;
    if (!sub) return { moved: 0, done: true };
    var it = sub.getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (!f.isTrashed()) files.push(f);
    }
    for (; moved < files.length; moved++) {
      if (overTime()) return { moved: moved, done: false };
      files[moved].moveTo(album);
    }
    if (!hasContent_(sub)) sub.setTrashed(true);
    return { moved: moved, done: true };
  });
}

/* ------------------------------------------------------------------ */
/* Fotocontrole: voorbeelden klaarzetten en gevoelige foto's weghalen   */
/* ------------------------------------------------------------------ */

/** Map buiten de fotomap waar alleen de eigenaar bij kan. */
var PRIVATE_FOLDER_ID = '1YQrNK6_ETOTTukoYVZW_XK4fyXhZUX9w';

/** Submap van de privémap met de zips vol voorbeelden. Mag na de controle weg. */
var PREVIEW_FOLDER_NAME = 'Voorbeelden (tijdelijk)';

/** Een zip wordt weggeschreven zodra er zoveel bytes in zitten (de Drive-koppeling van Claude leest tot 10 MB). */
var PREVIEW_ZIP_BYTES = 7000000;

/** Zoveel voorbeelden tegelijk ophalen. */
var PREVIEW_BATCH = 30;

/** Zo lang kijkt movePrivate elke 10 minuten of er een nieuwe lijst in de privémap staat. */
var MOVE_PRIVATE_HOURS = 48;

/** Verwijdert de tijdtriggers van één functie. */
function dropTriggers_(handler) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === handler) ScriptApp.deleteTrigger(t);
  });
}

/**
 * Eén keer handmatig starten. Haalt eerst weg wat al op een lijst staat, zet daarna verkleinde voorbeelden van alle
 * foto's en video's klaar in de privémap en kijkt 48 uur lang elke 10 minuten of er een nieuwe lijst is.
 */
function startPhotoCheck() {
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('PREVIEW_CURSOR');
  props.setProperty('MOVE_PRIVATE_UNTIL', String(Date.now() + MOVE_PRIVATE_HOURS * 36e5));
  dropTriggers_('movePrivate');
  ScriptApp.newTrigger('movePrivate').timeBased().everyMinutes(10).create();
  return movePrivate() + ' ' + makePreviews();
}

/** Staat dit bestand ergens onder de fotomap? */
function isInPhotos_(file, rootId) {
  var level = [file];
  for (var depth = 0; depth < 4 && level.length; depth++) {
    var next = [];
    for (var i = 0; i < level.length; i++) {
      var it = level[i].getParents();
      while (it.hasNext()) {
        var p = it.next();
        if (p.getId() === rootId) return true;
        next.push(p);
      }
    }
    level = next;
  }
  return false;
}

/**
 * Verplaatst de bestanden uit "verplaats-….txt" (één bestands-ID per regel) in de privémap naar die privémap.
 * Alleen bestanden die nu in de fotomap staan; al het andere wordt overgeslagen. Verwijdert niets.
 * Een verwerkte lijst heet daarna "klaar-…".
 */
function movePrivate() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return 'overgeslagen (andere run bezig)';
  try {
    var until = Number(PropertiesService.getScriptProperties().getProperty('MOVE_PRIVATE_UNTIL') || 0);
    if (Date.now() > until) dropTriggers_('movePrivate');
    var rootId = getPhotosFolderId_(), dest = DriveApp.getFolderById(PRIVATE_FOLDER_ID);
    if (!rootId) throw new Error('PHOTOS_FOLDER_ID is leeg: er is geen fotomap');
    var lists = [], it = dest.getFiles(), moved = 0, skipped = 0;
    while (it.hasNext()) {
      var f = it.next();
      if (/^verplaats-.*\.txt$/.test(f.getName()) && !f.isTrashed()) lists.push(f);
    }
    lists.forEach(function (list) {
      list.getBlob().getDataAsString().split(/\s+/).filter(String).forEach(function (id) {
        try {
          var file = DriveApp.getFileById(id);
          if (!isInPhotos_(file, rootId)) { skipped++; return; }
          file.moveTo(dest);
          moved++;
        } catch (err) {
          skipped++;
          console.warn('Niet verplaatst: ' + id + ' (' + shortError_(err) + ')');
        }
      });
      list.setName(list.getName().replace(/^verplaats-/, 'klaar-'));
    });
    var summary = moved + ' gevoelige bestanden naar de privémap verplaatst, ' + skipped + ' overgeslagen.';
    if (lists.length) console.log(summary);
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/** Alle foto's en video's in de mappen en in "Te controleren", op id, zodat hervatten ook na verplaatsen klopt. */
function previewFiles_() {
  var out = [];
  albumFolders_().forEach(function (album) {
    [album, checkFolder_(album)].forEach(function (folder) {
      if (!folder) return;
      var token = null;
      do {
        var page = Drive.Files.list({
          q: "'" + folder.getId() + "' in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')",
          fields: 'nextPageToken, files(id, name, mimeType, thumbnailLink)',
          pageSize: 1000,
          pageToken: token
        });
        (page.files || []).forEach(function (f) {
          out.push({ id: f.id, name: f.name, type: f.mimeType, link: f.thumbnailLink || '', folder: album.getName(), check: folder !== album });
        });
        token = page.nextPageToken;
      } while (token);
    });
  });
  return out.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
}

/**
 * Zet van elk bestand een verkleind voorbeeld (van een video één beeld) in zips in de privémap, met index.json erbij.
 * Aan de foto's zelf verandert niets. Gaat na SORT_TIME_BUDGET_SECONDS vanzelf verder.
 */
function makePreviews() {
  if (typeof Drive === 'undefined') throw new Error('Drive-service ontbreekt: plak ook de nieuwe appsscript.json');
  var start = Date.now();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    dropTriggers_('makePreviews');
    ScriptApp.newTrigger('makePreviews').timeBased().after(60 * 1000).create();
    return 'overgeslagen (andere run bezig), gaat over een minuut vanzelf verder';
  }
  try {
    dropTriggers_('makePreviews');
    var props = PropertiesService.getScriptProperties();
    var cursor = props.getProperty('PREVIEW_CURSOR') || '';
    var parent = DriveApp.getFolderById(PRIVATE_FOLDER_ID), found = parent.getFoldersByName(PREVIEW_FOLDER_NAME);
    var dest = found.hasNext() ? found.next() : parent.createFolder(PREVIEW_FOLDER_NAME);
    var all = previewFiles_(), todo = all.filter(function (f) { return f.id > cursor; });
    var auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
    var blobs = [], index = [], bytes = 0, count = 0, i = 0;

    var flush = function () {
      if (!index.length) return;
      blobs.push(Utilities.newBlob(JSON.stringify(index), 'application/json', 'index.json'));
      dest.createFile(Utilities.zip(blobs, 'voorbeelden-' + index[0].id + '.zip'));
      props.setProperty('PREVIEW_CURSOR', index[index.length - 1].id);
      count += index.length;
      blobs = []; index = []; bytes = 0;
    };
    while (i < todo.length && (Date.now() - start) / 1000 < SORT_TIME_BUDGET_SECONDS) {
      var batch = todo.slice(i, i + PREVIEW_BATCH);
      var linked = batch.filter(function (f) { return f.link; });
      var replies = linked.length ? UrlFetchApp.fetchAll(linked.map(function (f) {
        return { url: f.link.replace(/=s\d+$/, '=s640'), headers: auth, muteHttpExceptions: true };
      })) : [];
      linked.forEach(function (f, k) {
        if (replies[k].getResponseCode() !== 200) return;
        var blob = replies[k].getBlob().setName(f.id + '.jpg');
        bytes += blob.getBytes().length;
        blobs.push(blob);
        f.ok = true;
      });
      batch.forEach(function (f) {
        index.push({ id: f.id, name: f.name, type: f.type, folder: f.folder, check: f.check, ok: !!f.ok });
      });
      i += batch.length;
      if (bytes >= PREVIEW_ZIP_BYTES) flush();
    }
    flush();
    var done = i >= todo.length;
    if (!done) ScriptApp.newTrigger('makePreviews').timeBased().after(60 * 1000).create();
    var summary = 'Voorbeelden klaargezet: ' + count + ', nog te doen: ' + (todo.length - i) + ' van ' + all.length + '. ' +
      (done ? 'Klaar.' : 'Gaat over een minuut vanzelf verder.');
    console.log(summary);
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* Markeren: label voor de bestandsnaam, zodat je zelf kunt beoordelen  */
/* ------------------------------------------------------------------ */

/** Submap van de privémap: wat je hierin sleept, zet returnPrivate terug in de map die in het label staat. */
var RETURN_FOLDER_NAME = 'Terugzetten';

/** Bestandsnaam zonder label: "[KIND] 0001-PHOTO-….jpg" → "0001-PHOTO-….jpg". Alleen labels van markPhotos (hoofdletters). */
function stripMark_(name) {
  return String(name).replace(/^\[[A-Z][^\]a-z]*(?: \| [^\]]*)?\] /, '');
}

/** De map uit het label: "[NAAKT | 2025-05-10 · Editie 17] …" → "2025-05-10 · Editie 17", anders ''. */
function markOrigin_(name) {
  var m = /^\[[A-Z][^\]a-z]*? \| ([^\]]*)\] /.exec(String(name));
  return m ? m[1] : '';
}

/**
 * Zet een label voor de naam van de bestanden uit "markeer-….txt" in de privémap (per regel: bestands-ID, tab, label).
 * Alleen bestanden in de fotomap of in de privémap; er wordt niets verplaatst of verwijderd. Nog eens draaien kan geen kwaad.
 * Een verwerkte lijst heet daarna "klaar-…". Gaat na SORT_TIME_BUDGET_SECONDS vanzelf verder.
 */
function markPhotos() {
  var start = Date.now();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return 'overgeslagen (andere run bezig), probeer het over een paar minuten opnieuw';
  try {
    dropTriggers_('markPhotos');
    var props = PropertiesService.getScriptProperties();
    var rootId = getPhotosFolderId_(), priv = DriveApp.getFolderById(PRIVATE_FOLDER_ID);
    if (!rootId) throw new Error('PHOTOS_FOLDER_ID is leeg: er is geen fotomap');
    var lists = [], it = priv.getFiles(), marked = 0, skipped = 0, left = 0;
    while (it.hasNext()) {
      var f = it.next();
      if (/^markeer-.*\.txt$/.test(f.getName()) && !f.isTrashed()) lists.push(f);
    }
    lists.forEach(function (list) {
      var rows = list.getBlob().getDataAsString().split(/\r?\n/).filter(String);
      var cursor = String(props.getProperty('MARK_CURSOR') || '').split(':');
      var i = cursor[0] === list.getId() ? Number(cursor[1]) : 0;
      for (; i < rows.length && (Date.now() - start) / 1000 < SORT_TIME_BUDGET_SECONDS; i++) {
        var row = rows[i].split('\t');
        try {
          var file = DriveApp.getFileById(row[0]);
          if (!row[1] || !(isInPhotos_(file, rootId) || isInPhotos_(file, PRIVATE_FOLDER_ID))) { skipped++; continue; }
          var name = '[' + row[1] + '] ' + stripMark_(file.getName());
          if (file.getName() !== name) file.setName(name);
          marked++;
        } catch (err) {
          skipped++;
          console.warn('Niet gemarkeerd: ' + row[0] + ' (' + shortError_(err) + ')');
        }
      }
      if (i < rows.length) {
        left += rows.length - i;
        if (i) props.setProperty('MARK_CURSOR', list.getId() + ':' + i);
      } else {
        props.deleteProperty('MARK_CURSOR');
        list.setName(list.getName().replace(/^markeer-/, 'klaar-markeer-'));
      }
    });
    if (left) ScriptApp.newTrigger('markPhotos').timeBased().after(60 * 1000).create();
    var summary = marked + ' bestanden gemarkeerd, ' + skipped + ' overgeslagen. ' +
      (left ? 'Nog ' + left + ' te doen: gaat over een minuut vanzelf verder.' : 'Klaar.');
    console.log(summary);
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/** Haalt na het beoordelen alle labels weer weg uit de namen in de fotomap. De privémap houdt zijn labels. */
function unmarkPhotos() {
  return forEachAlbum_('unmarkPhotos', function (album, overTime) {
    var files = [], done = 0;
    [album, checkFolder_(album)].forEach(function (folder) {
      if (!folder) return;
      var it = folder.getFiles();
      while (it.hasNext()) {
        var f = it.next();
        if (!f.isTrashed() && stripMark_(f.getName()) !== f.getName()) files.push(f);
      }
    });
    for (; done < files.length; done++) {
      if (overTime()) return { moved: done, done: false };
      files[done].setName(stripMark_(files[done].getName()));
    }
    return { moved: done, done: true };
  }, 'labels verwijderd');
}

/**
 * Zet alles uit de submap "Terugzetten" van de privémap terug in de map die in het label staat, en haalt het label weg.
 * Een bestand zonder herkenbare map blijft staan.
 */
function returnPrivate() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return 'overgeslagen (andere run bezig), probeer het over een paar minuten opnieuw';
  try {
    var priv = DriveApp.getFolderById(PRIVATE_FOLDER_ID), found = priv.getFoldersByName(RETURN_FOLDER_NAME);
    if (!found.hasNext()) {
      priv.createFolder(RETURN_FOLDER_NAME);
      return 'Map "' + RETURN_FOLDER_NAME + '" aangemaakt. Sleep er de bestanden in en voer returnPrivate nog eens uit.';
    }
    var albums = {}, files = [], it = found.next().getFiles(), moved = 0;
    albumFolders_().forEach(function (a) { albums[a.getName()] = a; });
    while (it.hasNext()) {
      var f = it.next();
      if (!f.isTrashed()) files.push(f);
    }
    files.forEach(function (file) {
      var album = albums[markOrigin_(file.getName())];
      if (!album) return;
      file.moveTo(album);
      file.setName(stripMark_(file.getName()));
      moved++;
    });
    var summary = moved + ' bestanden teruggezet, ' + (files.length - moved) + ' blijven staan (map niet herkend).';
    console.log(summary);
    return summary;
  } finally {
    lock.releaseLock();
  }
}
