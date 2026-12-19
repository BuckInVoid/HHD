/**
 * HHD — Google Doc "Overzicht evenementen" als JSON-bron voor het dashboard.
 *
 * De doc blijft privé. Dit script draait als de eigenaar en geeft ALLEEN de
 * inhoud van twee tabellen terug: "Alle evenementen" en "Geplande edities".
 * Andere tekst of tabellen uit de doc worden nooit meegestuurd.
 *
 * JSON-contract (version 1):
 * {"ok":true,"version":1,"generated":"<ISO>","docModified":"<ISO|null>",
 *  "events":[{"n":1,"date":"2018-11-10","orgs":["Youp","Renee"],"dag":"...","avond":"...","type":"..."}],
 *  "planned":[{"n":22,"when":"...","orgs":["Dick","Bruno"],"thema":"...","status":"Gepland"}],
 *  "warnings":["..."]}
 * Bij fout: {"ok":false,"error":"<korte melding>"}
 */

/** Standaard doc-id. Overschrijfbaar via Script Properties met sleutel DOC_ID. */
var DOC_ID = '1LFWarRifjg8zQ3d9AHoHcw9mGuT-SrhRXeVSyZ5_j94';

/** Hoe lang (seconden) een antwoord gecachet wordt. 0 = geen cache. Bewust kort gehouden zodat wijzigingen snel zichtbaar zijn. */
var CACHE_SECONDS = 15;

/** Versie van het JSON-contract. */
var CONTRACT_VERSION = 1;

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

function doGet(e) {
  var body;
  try {
    body = getPayloadCached_();
  } catch (err) {
    body = JSON.stringify({ ok: false, error: shortError_(err) });
  }
  return ContentService.createTextOutput(body)
    .setMimeType(ContentService.MimeType.JSON);
}

function getPayloadCached_() {
  var docId = getDocId_();
  var cache = null;
  var key = 'hhd-json-v' + CONTRACT_VERSION + '-' + docId;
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
  return {
    ok: true,
    version: CONTRACT_VERSION,
    generated: result.generated,
    docModified: result.docModified,
    events: result.events,
    planned: result.planned,
    warnings: result.warnings
  };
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

function collectTableGrids_(doc) {
  var bodies = [];
  if (typeof doc.getTabs === 'function') {
    var walk = function (tabs) {
      for (var i = 0; i < tabs.length; i++) {
        var tab = tabs[i];
        try {
          bodies.push(tab.asDocumentTab().getBody());
        } catch (e) { /* geen documenttab */ }
        if (typeof tab.getChildTabs === 'function') walk(tab.getChildTabs());
      }
    };
    walk(doc.getTabs());
  }
  if (!bodies.length) bodies.push(doc.getBody());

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

/**
 * Zoek in een lijst tabellen (2D-arrays) de twee juiste tabellen op koprij.
 * Geeft {ok:true, events, planned, warnings} of {ok:false, error}.
 */
function extractFromGrids(grids) {
  var events = null, planned = null;
  var warnings = [];
  for (var i = 0; i < grids.length; i++) {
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
  return {
    ok: true,
    events: events.records,
    planned: planned.records,
    warnings: events.warnings.concat(planned.warnings, warnings)
  };
}
