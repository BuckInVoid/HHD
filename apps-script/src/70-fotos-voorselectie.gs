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

