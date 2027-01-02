/* ------------------------------------------------------------------ */
/* Overzicht: zuivere berekening (geen Google-services; getest)         */
/* ------------------------------------------------------------------ */

var MONTH_ABBR = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
var WEEKDAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
var WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // ma..zo, voor gelijke aantallen

/** "YYYY-MM-DD" → dagnummer (UTC, dus geen zomertijdgedoe). */
function isoToDayNumber_(iso: string) {
  var p = String(iso).split('-');
  return Math.round(Date.UTC(+p[0]!, +p[1]! - 1, +p[2]!) / 86400000);
}
function isoWeekday_(iso: string) {
  var p = String(iso).split('-');
  return new Date(Date.UTC(+p[0]!, +p[1]! - 1, +p[2]!)).getUTCDay();
}
/** "2020-03-14" → "14 mrt 2020" */
function formatDayMonthYear(iso: string) {
  var p = String(iso).split('-');
  return (+p[2]!) + ' ' + MONTH_ABBR[+p[1]! - 1] + ' ' + p[0]!;
}
/** "2021-11-06" → "nov 2021" */
function formatMonthYear(iso: string) {
  var p = String(iso).split('-');
  return MONTH_ABBR[+p[1]! - 1] + ' ' + p[0]!;
}
/** ["a"] → "a"; ["a","b"] → "a en b"; ["a","b","c"] → "a, b en c" */
function joinNl(list: (string | number)[]) {
  if (!list.length) return '';
  if (list.length === 1) return String(list[0]);
  return list.slice(0, -1).join(', ') + ' en ' + list[list.length - 1];
}
function plural_(n: number, one: string, many: string) { return n + ' ' + (n === 1 ? one : many); }
/** Getal met 1 decimaal en komma: 2.3157 → "2,3" */
function formatDecimal1(x: number) { return (Math.round(x * 10) / 10).toFixed(1).replace('.', ','); }

/**
 * Bereken alle overzichtscijfers uit de records van extractFromGrids.
 * events: [{n, date:'YYYY-MM-DD', orgs:[...]}], planned: [{n, orgs:[...]}].
 */
function computeOverview(events: EventRij[], planned: PlanRij[]): Overzicht {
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
  var orgs: Record<string, Organisator> = {};
  var orgList: Organisator[] = [];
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
  var firstDate = count ? byDate[0]!.date : null;
  var lastDate = count ? byDate[count - 1]!.date : null;
  var spanDays = count ? isoToDayNumber_(lastDate!) - isoToDayNumber_(firstDate!) : 0;
  var gaps: Pauze[] = [];
  for (var i = 1; i < byDate.length; i++) {
    gaps.push({
      days: isoToDayNumber_(byDate[i]!.date) - isoToDayNumber_(byDate[i - 1]!.date),
      from: byDate[i - 1]!.date, to: byDate[i]!.date,
      fromN: byDate[i - 1]!.n, toN: byDate[i]!.n
    });
  }
  var longest = null as Pauze | null, shortest = null as Pauze | null;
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
  var perYear: Overzicht['perYear'] = [];
  if (count) {
    var y0 = +firstDate!.slice(0, 4), y1 = +lastDate!.slice(0, 4);
    var perYearMap: Record<number, number> = {};
    events.forEach(function (e) { var y = +e.date.slice(0, 4); perYearMap[y] = (perYearMap[y] || 0) + 1; });
    for (var y = y0; y <= y1; y++) perYear.push({ year: y, count: perYearMap[y] || 0 });
  }

  // Weetjes
  var facts: string[] = [];
  if (shortest) {
    facts.push('Snelste opvolging: ' + plural_(shortest.days, 'dag', 'dagen') +
      ' tussen editie ' + shortest.fromN + ' en ' + shortest.toN + '.');
    facts.push('Gemiddeld ' + plural_(Math.round(spanDays / gaps.length), 'dag', 'dagen') + ' tussen twee edities.');
  }
  if (count) {
    var wd = [0, 0, 0, 0, 0, 0, 0];
    events.forEach(function (e) { wd[isoWeekday_(e.date)]!++; });
    var days = WEEKDAY_ORDER.filter(function (d) { return wd[d]! > 0; })
      .sort(function (a, b) { return (wd[b]! - wd[a]!) || (WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b)); });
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
function formatStamp(now?: Date | string) {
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
function buildOverviewBlocks(ov: Overzicht, now?: Date | string): Blok[] {
  var B: Blok[] = [];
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
function bytesToHex_(bytes: number[]) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i]! + 256) % 256;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

