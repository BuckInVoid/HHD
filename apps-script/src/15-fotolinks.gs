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

