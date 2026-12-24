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
