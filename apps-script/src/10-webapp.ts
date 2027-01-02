/* ------------------------------------------------------------------ */
/* Web-app ingang                                                       */
/* ------------------------------------------------------------------ */

/** Open weg zonder sleutel, voor het dashboard op GitHub Pages. Dicht zodra Script Property OPEN_LINK "nee" is. */
function doGet(e: GoogleAppsScript.Events.DoGet) {
  var open;
  try {
    open = String(PropertiesService.getScriptProperties().getProperty('OPEN_LINK') || 'ja').trim().toLowerCase() !== 'nee';
  } catch (err) {
    open = false; // instelling niet te lezen: liever dicht
  }
  return open ? respond_() : refuse_();
}

/** Weg met sleutel, voor het afgeschermde dashboard. Verwacht {"key":"..."}; zonder ingestelde FEED_KEY altijd dicht. */
function doPost(e: GoogleAppsScript.Events.DoPost) {
  var given: unknown, key;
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
    body = JSON.stringify({ ok: false, error: shortError_(err as Error) });
  }
  return json_(body);
}

function refuse_() {
  return json_(JSON.stringify({ ok: false, error: 'geen toegang' }));
}

function json_(body: string) {
  return ContentService.createTextOutput(body)
    .setMimeType(ContentService.MimeType.JSON);
}

function getPayloadCached_() {
  var docId = getDocId_();
  var cache: GoogleAppsScript.Cache.Cache | null = null;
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

function buildPayload_(docId: string) {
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
    videos: result.videos,
    warnings: result.warnings,
    build: SCRIPT_BUILD
  };
}

function getDocModified_(docId: string) {
  if (!USE_DRIVE_MODIFIED) return null;
  try {
    return DriveApp.getFileById(docId).getLastUpdated().toISOString();
  } catch (e) {
    return null;
  }
}

function shortError_(err: Error | null): string {
  var msg = (err && err.message) ? err.message : String(err);
  return msg.length > 200 ? msg.slice(0, 200) : msg;
}

