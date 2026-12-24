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

