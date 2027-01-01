/**
 * Slot voor het HHD-dashboard: één gedeeld wachtwoord, daarna onthoudt een cookie het toestel.
 *
 * - Zonder geldige cookie: alleen het inlogscherm en de twee plaatjes voor de linkvoorvertoning.
 * - /api/data haalt de gegevens bij het Apps Script op met een sleutel die de browser nooit ziet.
 * - Ontbreekt een secret, dan blijft alles dicht (503).
 *
 * Secrets: SITE_PASSWORD, FEED_KEY. Variabelen: FEED_URL, BUILD_TIME. Zie README.md in deze map.
 */
import { loginHtml } from './inlogscherm.js';

const COOKIE = '__Host-hhd';
const DAY = 86400; // seconden
const MAX_AGE = 400 * DAY; // langer bewaart een browser een cookie niet
const RENEW_AFTER = 30 * DAY; // daarna krijgt een terugkerende bezoeker een verse cookie
const PUBLIC_FILES = new Set(['/og.jpg', '/icon.png']);
const MAX_LOGIN = 4096; // bytes; een inlogformulier is nooit groter
const FEED_TIMEOUT = 7500; // net onder de 8 seconden die het dashboard zelf wacht

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Vergelijkt zonder via de rekentijd iets over het wachtwoord prijs te geven. */
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

/** Het wachtwoord zit in de handtekening: een nieuw wachtwoord maakt alle oude cookies ongeldig. */
async function sign(env, expires) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.FEED_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`cookie\n${expires}\n${env.SITE_PASSWORD}`)));
}

async function newCookie(env) {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${COOKIE}=${expires}.${await sign(env, expires)}; Path=/; Max-Age=${MAX_AGE}; Secure; HttpOnly; SameSite=Lax`;
}

/** Geeft het verloopmoment (seconden) van een geldige cookie, anders 0. */
async function readCookie(request, env) {
  const m = /(?:^|;\s*)__Host-hhd=(\d{1,12})\.([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('cookie') || '');
  if (!m || Number(m[1]) * 1000 < Date.now()) return 0;
  return (await same(m[2], await sign(env, m[1]))) ? Number(m[1]) : 0;
}

/** Waarop inlogpogingen geteld worden. Bij IPv6 heeft één aansluiting een heel blok (/64) adressen: dat telt als één. */
function visitor(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'onbekend';
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? [] : Array(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

/** Kopregels die op elk antwoord horen. */
function secure(response, extra = {}) {
  const r = new Response(response.body, response);
  const headers = { 'strict-transport-security': 'max-age=31536000', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', ...extra };
  for (const [k, v] of Object.entries(headers)) r.headers.set(k, v);
  return r;
}
const json = (status, body) => secure(Response.json(body, { status }), { 'cache-control': 'no-store' });
const text = (status, body) => secure(new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } }), { 'cache-control': 'no-store' });

function loginPage(origin, status = 200, message = '') {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  return secure(new Response(loginHtml({ origin, nonce, message }), { status, headers: { 'content-type': 'text/html; charset=utf-8' } }), {
    'cache-control': 'no-store',
    'content-security-policy': `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`
  });
}

/** Leest het inlogformulier tot hooguit MAX_LOGIN bytes, ook als de afzender de grootte niet opgeeft. Te groot geeft null. */
async function readForm(request) {
  if (Number(request.headers.get('content-length')) > MAX_LOGIN) return null;
  const parts = [];
  let size = 0;
  const reader = request.body && request.body.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_LOGIN) { await reader.cancel(); return null; }
    parts.push(value);
  }
  return new Response(new Blob(parts), { headers: { 'content-type': request.headers.get('content-type') || '' } }).formData();
}

async function login(request, env, origin) {
  const { success } = await env.LOGIN_LIMIT.limit({ key: visitor(request) });
  if (!success) return loginPage(origin, 429, 'Te veel pogingen. Wacht een minuut en probeer het opnieuw.');
  let given = '';
  try {
    const form = await readForm(request);
    if (!form) return text(413, 'Te groot.');
    given = String(form.get('password') || '');
  } catch { /* geen geldig formulier: telt als fout wachtwoord */ }
  if (!(await same(given.trim(), env.SITE_PASSWORD.trim()))) return loginPage(origin, 401, 'Dat wachtwoord klopt niet.');
  return secure(new Response(null, { status: 303, headers: { location: '/', 'set-cookie': await newCookie(env) } }), { 'cache-control': 'no-store' });
}

/** Haalt de gegevens op bij het Apps Script. Fouten bereiken de bezoeker zonder details. */
async function data(env) {
  try {
    // Apps Script antwoordt met een doorverwijzing; fetch volgt die vanzelf als GET.
    const r = await fetch(env.FEED_URL, { method: 'POST', body: JSON.stringify({ key: env.FEED_KEY }), signal: AbortSignal.timeout(FEED_TIMEOUT) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return json(200, await r.json());
  } catch (err) {
    console.error('Apps Script niet bereikbaar:', err && err.message);
    return json(502, { ok: false, error: 'bron niet bereikbaar' });
  }
}

export default {
  async fetch(request, env) {
    if (!(env.SITE_PASSWORD || '').trim() || !(env.FEED_KEY || '').trim()) return text(503, 'HHD is nog niet ingesteld.');
    const { pathname, origin } = new URL(request.url);
    const reading = request.method === 'GET' || request.method === 'HEAD';

    if (pathname === '/login') {
      if (request.method === 'POST') return login(request, env, origin);
      return secure(new Response(null, { status: 303, headers: { location: '/' } }), { 'cache-control': 'no-store' });
    }
    if (!reading) return text(405, 'Niet toegestaan.');
    if (PUBLIC_FILES.has(pathname)) return secure(await env.ASSETS.fetch(request));

    const expires = await readCookie(request, env);
    if (!expires) {
      if (pathname === '/') return loginPage(origin);
      return pathname.startsWith('/api/') ? json(401, { ok: false, error: 'niet ingelogd' }) : text(404, 'Niet gevonden.');
    }
    if (pathname === '/api/data') return data(env);

    const page = await env.ASSETS.fetch(request);
    // Altijd eerst navragen of het nog mag; ongewijzigd antwoord is dan klein (304).
    const extra = { 'cache-control': 'private, no-cache' };
    // index.html ziet aan deze datum of er een nieuwe versie online staat (checkVersion).
    if (page.status < 400 && env.BUILD_TIME) extra['last-modified'] = env.BUILD_TIME;
    if (expires - Date.now() / 1000 < MAX_AGE - RENEW_AFTER) extra['set-cookie'] = await newCookie(env);
    return secure(page, extra);
  }
};
