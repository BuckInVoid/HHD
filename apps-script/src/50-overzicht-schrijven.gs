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

