/* ------------------------------------------------------------------ */
/* Zuivere functies (geen Google-services; getest in test.js)           */
/* ------------------------------------------------------------------ */

/** Kopcel normaliseren: trim, lowercase, ’ ‘ ` → ', meervoudige spaties → één. */
function normalizeHeader(s: unknown) {
  return String(s == null ? '' : s)
    .replace(/[\u2018\u2019\u201B\u0060\u00B4]/g, "'")
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Celwaarde opschonen; "–", "—", "-" (alleen) = leeg. */
function cleanCell(s: unknown) {
  var v = String(s == null ? '' : s).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^[-\u2013\u2014]$/.test(v)) return '';
  return v;
}

/**
 * Nederlandse datum → "YYYY-MM-DD" of null.
 * Ondersteunt o.a. "10 nov 2018", "10 november 2018", "1 mrt. 2020",
 * "za 10 nov 2018", "21-4-2019", "21/4/2019", "2019-04-21".
 */
function parseDate(s: unknown) {
  var v = cleanCell(s).toLowerCase();
  if (!v) return null;
  var m, d, mo, y;

  m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) { y = +m[1]!; mo = +m[2]!; d = +m[3]!; return isoDate_(y, mo, d); }

  m = v.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
  if (m) { d = +m[1]!; mo = +m[2]!; y = +m[3]!; return isoDate_(y, mo, d); }

  // Optionele weekdag vooraan, dan dag, maandnaam (evt. met punt), jaar.
  m = v.match(/^(?:[a-z]+\.?,?\s+)?(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})$/);
  if (m) {
    mo = MONTHS[m[2]!];
    if (!mo) return null;
    d = +m[1]!; y = +m[3]!;
    return isoDate_(y, mo, d);
  }
  return null;
}

function isoDate_(y: number, mo: number, d: number) {
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1) return null;
  var dim = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]!;
  if (d > dim) return null;
  return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

/** Organisatoren splitsen op komma, " en ", "&", "+"; trimmen; leeg weg. */
function splitOrgs(s: unknown) {
  var v = cleanCell(s);
  if (!v) return [];
  return v.split(/\s*,\s*|\s+en\s+|\s*&\s*|\s*\+\s*/i)
    .map(function (x) { return cleanCell(x); })
    .filter(function (x) { return x !== ''; });
}

/** Volgnummer: "1", "1.", "#1", " 12 " → getal; anders null. */
function parseNumber(s: unknown) {
  var v = cleanCell(s).replace(/^#\s*/, '').replace(/\.$/, '');
  if (!/^\d+$/.test(v)) return null;
  var n = parseInt(v, 10);
  return n > 0 ? n : null;
}

/**
 * Bepaal kolomindexen aan de hand van de koprij. Geeft {veld: index} terug
 * als ALLE verwachte koppen aanwezig zijn (volgorde vrij), anders null.
 */
function mapHeaders<V extends string>(headerRow: string[], spec: Record<string, V>): Record<V, number> | null {
  var idx = {} as Record<V, number>;
  var norm = (headerRow || []).map(normalizeHeader);
  for (var key in spec) {
    var pos = norm.indexOf(key);
    if (pos < 0) return null;
    idx[spec[key]!] = pos;
  }
  return idx;
}

/**
 * 2D-array (eerste rij = kop) → records volgens spec.
 * kind: 'events' of 'planned'. Geeft {records, warnings} of null als de kop niet past.
 */
function tableToRecords<K extends 'events' | 'planned'>(grid: Raster, kind: K): Tabel<RijVan<K>> | null {
  var spec: Record<string, keyof EventRij | keyof PlanRij> = kind === 'events' ? EVENTS_HEADERS : PLANNED_HEADERS;
  var label = kind === 'events' ? 'Alle evenementen' : 'Geplande edities';
  if (!grid || !grid.length) return null;
  var idx = mapHeaders(grid[0]!, spec);
  if (!idx) return null;

  var records: (EventRij | PlanRij)[] = [];
  var warnings: string[] = [];
  var seen: Record<number, boolean> = {};
  var get = function (row: string[], field: keyof EventRij | keyof PlanRij) {
    var i = idx![field];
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
  return { records: records as RijVan<K>[], warnings: warnings };
}

/** Naam vergelijkbaar maken: kleine letters, zonder accenten en dubbele spaties. */
function foldName(s: unknown) {
  return cleanCell(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Tabel Leden (Naam | Ook geschreven als) → {map: {gevouwen naam: officiële naam}, count}
 * of null als de kop niet past. Schrijfwijzen in "Ook geschreven als" scheiden met komma's.
 * Varianten die alleen in accenten of hoofdletters verschillen, herkent het script zelf.
 */
function membersFromGrid(grid: Raster): Leden | null {
  if (!grid || !grid.length) return null;
  var idx = mapHeaders(grid[0]!, MEMBERS_HEADERS);
  if (!idx) return null;
  var map = Object.create(null), warnings: string[] = [], rows: { name: string; aliases: string }[] = [];
  var cell = function (row: string[], i: number) { return i < row.length ? cleanCell(row[i]) : ''; };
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

/**
 * Tabel Video's (Video | Link) → [{title, url}] of null als de kop niet past.
 * Rijen zonder link tellen niet mee; het dashboard controleert of het een Drive-link is.
 */
function videosFromGrid(grid: Raster): VideoRij[] | null {
  if (!grid || !grid.length) return null;
  var idx = mapHeaders(grid[0]!, VIDEOS_HEADERS);
  if (!idx) return null;
  return grid.slice(1).map(function (row) {
    return { title: cleanCell(row[idx!.title]), url: cleanCell(row[idx!.url]) };
  }).filter(function (v) { return v.url !== ''; });
}

/** Plaatshouders in Organisatoren die geen naam zijn. */
var NOT_A_NAME = /^(\?+|-+|nog niet bekend|onbekend|nnb|tbd|n\.?t\.?b\.?)$/i;

/** Zet organisatoren om naar de officiële naam uit Leden; onbekende namen blijven staan met één melding per naam. */
function applyMembers_(records: (EventRij | PlanRij)[], members: Leden, unknown: Record<string, number[]>) {
  records.forEach(function (rec) {
    var out: string[] = [];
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
 * Zoek in een lijst tabellen (2D-arrays) de juiste tabellen op koprij.
 * Geeft {ok:true, events, planned, videos, warnings} of {ok:false, error}.
 */
function extractFromGrids(grids: Raster[]): Uitkomst {
  var events = null, planned = null, members = null, videos = null;
  var warnings: string[] = [];
  for (var i = 0; i < grids.length; i++) {
    var mb = membersFromGrid(grids[i]!);
    if (mb) {
      if (members) { warnings.push('Meer dan één tabel "Leden" gevonden; alleen de eerste gebruikt'); }
      else members = mb;
      continue;
    }
    var vd = videosFromGrid(grids[i]!);
    if (vd) {
      if (videos) { warnings.push('Meer dan één tabel "Video\'s" gevonden; alleen de eerste gebruikt'); }
      else videos = vd;
      continue;
    }
    var ev = tableToRecords(grids[i]!, 'events');
    if (ev) {
      if (events) { warnings.push('Meer dan één tabel "Alle evenementen" gevonden; alleen de eerste gebruikt'); }
      else events = ev;
      continue;
    }
    var pl = tableToRecords(grids[i]!, 'planned');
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
  var extra: string[] = [];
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
    videos: videos || [],
    warnings: events.warnings.concat(planned.warnings, warnings, extra)
  };
}

