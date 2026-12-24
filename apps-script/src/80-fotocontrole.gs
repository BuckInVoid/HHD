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

