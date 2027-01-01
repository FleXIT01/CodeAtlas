// GitHub-API-Layer: alle Netzwerkzugriffe kapseln hier.
// Es wird ausschließlich die öffentliche REST-API ohne Token verwendet.

const API_BASE = 'https://api.github.com';
const TOKEN_KEY = 'codeatlas:github-token';

// Eigenner Fehlertyp, damit die UI alle Fehlermeldungen freundlich anzeigen kann.
export class AppError extends Error {}

// Optionaler persönlicher GitHub-Token (nur lokal im Browser gespeichert).
let githubToken = '';

export function initGithubToken() {
  try {
    githubToken = localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    githubToken = '';
  }
}

export function setGithubToken(token) {
  githubToken = token || '';
  try {
    if (githubToken) localStorage.setItem(TOKEN_KEY, githubToken);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // localStorage nicht verfügbar – Token gilt nur für diese Sitzung
  }
}

export function hasGithubToken() {
  return !!githubToken;
}

/**
 * Parst verschiedene Eingabeformate zu { owner, repo }:
 *  - https://github.com/owner/repo(.git)(/...)
 *  - git@github.com:owner/repo.git
 *  - owner/repo
 */
export function parseRepoInput(input) {
  const cleaned = String(input || '')
    .trim()
    .replace(/\/+$/, '') // Trailing Slashes entfernen
    .replace(/\.git$/i, '');

  if (!cleaned) {
    throw new AppError('Bitte eine GitHub-Repository-URL eingeben.');
  }

  // Kurzform "owner/repo"
  let m = cleaned.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (m) return { owner: m[1], repo: m[2] };

  // URL-Formen (https://github.com/..., http://..., git@github.com:...)
  m = cleaned.match(/github\.com[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (m) return { owner: m[1], repo: m[2] };

  throw new AppError(
    'Ungültige Eingabe. Erlaubt: „https://github.com/user/repo“, „git@github.com:user/repo.git“ oder „user/repo“.',
  );
}

// Führt einen GET-Request gegen die GitHub-API aus und wandelt HTTP-Fehler
// in freundliche deutsche Meldungen um.
async function githubFetch(url) {
  let res;
  const headers = { Accept: 'application/vnd.github+json' };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
  try {
    res = await fetch(url, { headers });
  } catch {
    throw new AppError('Netzwerkfehler – bitte Internetverbindung prüfen.');
  }

  if (res.status === 401) {
    throw new AppError('GitHub-Token ungültig (401) – bitte Token in den Einstellungen prüfen.');
  }
  if (res.status === 404) {
    throw new AppError('Repository nicht gefunden (404). Prüfe die URL – oder das Repo ist privat.');
  }
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (res.status === 429 || remaining === '0') {
      const resetSec = Number(res.headers.get('x-ratelimit-reset'));
      const when = resetSec ? new Date(resetSec * 1000).toLocaleTimeString('de-DE') : 'in Kürze';
      throw new AppError(
        `GitHub-Rate-Limit erreicht (ohne Token: 60 Anfragen/Stunde). Nächster Reset: ${when}.`,
      );
    }
    throw new AppError('Zugriff verweigert (403). Das Repository ist vermutlich privat.');
  }
  if (!res.ok) {
    throw new AppError(`GitHub-API-Fehler: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

/**
 * Parst den Location-Hash:
 *  - #github.com/owner/repo oder #github.com/owner/repo@pfad/zu/datei  -> { kind: 'repo', ... }
 *  - #example.com/docs/... (Webseite)                                  -> { kind: 'web', target }
 */
export function parseLocationHash(hash) {
  const h = String(hash || '');
  let m = h.match(/^#github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:@(.+))?$/i);
  if (m) return { kind: 'repo', ownerRepo: m[1], path: m[2] ? decodeURIComponent(m[2]) : null };
  m = h.match(/^#([A-Za-z0-9.-]+(?::\d+)?(?:\/[^\s@]*)?)$/);
  if (m) return { kind: 'web', target: m[1] };
  return null;
}

// --- Website-Modus: Struktur normaler Webseiten (deterministisch via Sitemap) ---

/** Parst eine beliebige Webseiten-Adresse (mit oder ohne Schema) zu einem URL-Objekt. */
export function parseWebTarget(input) {
  let s = String(input || '').trim().replace(/\/+$/, '');
  if (!s) throw new AppError('Bitte eine URL eingeben, z. B. https://example.com');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  let url;
  try {
    url = new URL(s);
  } catch {
    throw new AppError(`Ungültige URL: „${input}“.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AppError('Nur http/https-Adressen sind erlaubt.');
  }
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') {
    throw new AppError('Ungültige Adresse – Host ohne Domain (z. B. „example.com“).');
  }
  return url;
}

/**
 * Generischer Text-Fetch (Webseiten-Modus).
 * - HTTP 4xx (außer 429) failen sofort ohne Proxy-Kette (z. B. 404: robots.txt fehlt – normal).
 * - CORS/Netzwerk/Timeout/5xx -> Proxy-Fallback (falls allowProxy).
 * - Sitemap/robots-Totalausfall -> Origin-Cooldown (5 min), damit nicht weitergehammert wird.
 */
export async function fetchWebText(url, { allowProxy = true, proxies = WEB_PROXIES } = {}) {
  if (urlCooldown.has(url) && Date.now() - urlCooldown.get(url) < URL_COOLDOWN_MS) {
    softFailures += 1;
    throw new AppError(`„${url}“ – kürzlich fehlgeschlagen, nächster Versuch in <5 min.`);
  }
  const origin = originOf(url);
  if (origin && originCooldown.has(origin)) {
    softFailures += 1;
    throw new AppError(`„${url}“ – Origin im Cooldown (zuletzt fehlgeschlagen, retry in <5 min).`);
  }
  try {
    return await fetchWithTimeout(url);
  } catch (err) {
    if (err instanceof AppError && /^HTTP 4(?!29)/.test(err.message)) {
      // 404/403/...: Proxy-Retry wäre zwecklos -> direkt fehlschlagen, leise zählen
      softFailures += 1;
      throw err;
    }
    // TypeError (CORS/Netzwerk), AbortError (Timeout), HTTP 5xx/429 -> Proxy-Kette
  }
  if (allowProxy) {
    for (const build of proxies) {
      try {
        return await fetchWithTimeout(build(url));
      } catch {
        // nächster Proxy
      }
    }
  }
  urlCooldown.set(url, Date.now());
  if (origin && /sitemap|robots/i.test(new URL(url).pathname)) {
    originCooldown.set(origin, Date.now());
  }
  softFailures += 1;
  throw new AppError(`„${url}“ nicht erreichbar (direkt + Proxy-Reader fehlgeschlagen).`);
}

const FETCH_TIMEOUT_MS = 8000;
// Circuit Breaker: nach Totalausfall eines Sitemap/robots-Abrufs pro Origin
// für 5 Minuten keine weiteren Netzwerkversuche für diese Origin.
const ORIGIN_COOLDOWN_MS = 5 * 60 * 1000;
const originCooldown = new Map();
// Pro-URL-Cooldown: jede einzelne URL, die komplett fehlschlägt (direkt + Proxys),
// wird für 5 Minuten nicht erneut angefasst.
const URL_COOLDOWN_MS = 5 * 60 * 1000;
const urlCooldown = new Map();

function originOf(u) {
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new AppError(`HTTP ${res.status} für ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// Öffentliche Reader-/CORS-Proxies als Fallback, wenn der Zielserver keinen
// CORS-Header sendet. Reihenfolge: Roh-HTML zuerst (für DOMParser/XML), Text zuletzt.
// Hinweis: Dabei wird die abgerufene URL an den jeweiligen Proxy-Dienst übertragen.
export const WEB_PROXIES = [
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
  (u) => `https://r.jina.ai/${u}`,
];

const MAX_PAGES = 5000;
const MAX_SITEMAPS = 50;

/**
 * Tolerantes Sitemap-Parsing per Regex (reine Funktion, ohne DOMParser):
 * - liest <loc>-Einträge auch aus leicht kaputtem XML (führendes BOM/Leerzeichen,
 *   unescaped &, fehlende Namespaces) – DOMParser würde hier "parsererror" werfen
 * - unterscheidet Sitemap-Index (<sitemapindex>) von URL-Set (<urlset>)
 * - Fallback: HTML-Seiten (z. B. HTML-Sitemap oder Soft-404) -> href-Links
 */
export function parseSitemapText(text) {
  const cleaned = String(text || '').replace(/^﻿/, '');
  const result = { sitemaps: [], urls: [] };
  const locs = [...cleaned.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => m[1].trim());
  const isIndex = /<sitemapindex[\s>]/i.test(cleaned);
  const isUrlset = /<urlset[\s>]/i.test(cleaned);
  for (const loc of locs) {
    if (isIndex && !isUrlset) result.sitemaps.push(loc);
    else result.urls.push(loc);
  }
  if (locs.length === 0) {
    // HTML-Fallback: alle href-Links einsammeln (HTML-Sitemap / Fehlerseite)
    for (const m of cleaned.matchAll(/<a\s[^>]*href=["']([^"']+)["']/gi)) {
      result.urls.push(m[1].trim());
    }
  }
  return result;
}

// --- Weiche Fehler zählen (für eine kompakte Sammel-Meldung in der UI) ------

let softFailures = 0;
export function getSoftFailures() {
  return softFailures;
}
export function resetSoftFailures() {
  softFailures = 0;
}

/**
 * Ermittelt die Seiten-Struktur einer Website – komplett regelbasiert:
 * robots.txt (Sitemap:-Zeilen) bzw. /sitemap.xml, rekursiv über Sitemap-Indizes,
 * plus (optional) interne Links der Startseite.
 * Optionale Abrufe werfen keine harten Fehler, sondern zählen als "soft failure".
 */
export async function fetchSitePages(url) {
  const origin = url.origin;
  const pages = new Set();
  // Request-Budget: begrenzt die Zahl der logischen Abrufe pro Lauf,
  // damit Proxy-Ketten nicht Dutzende Fehlversuche produzieren.
  let budget = 12;
  async function limitedFetch(target, opts) {
    if (budget <= 0) throw new AppError('Request-Budget erreicht');
    budget -= 1;
    return fetchWebText(target, opts);
  }

  async function readSitemap(sitemapUrl, depth) {
    const text = await limitedFetch(sitemapUrl);
    const { sitemaps, urls } = parseSitemapText(text);
    if (sitemaps.length > 0 && depth < 2) {
      for (const loc of sitemaps.slice(0, MAX_SITEMAPS)) {
        try {
          await readSitemap(new URL(loc, sitemapUrl).href, depth + 1);
        } catch {
          // einzelne Sub-Sitemaps dürfen scheitern (soft)
        }
      }
      return;
    }
    let added = 0;
    for (const u of urls) {
      try {
        const parsed = new URL(u, sitemapUrl); // relative <loc> erlauben
        if (parsed.origin === origin) {
          pages.add(parsed.href.split('#')[0]);
          added += 1;
        }
      } catch {
        // ungültige loc ignorieren
      }
      if (pages.size >= MAX_PAGES) return;
    }
    if (sitemaps.length === 0 && added === 0) {
      throw new AppError(
        `„${sitemapUrl}“ enthält keine verwertbaren URLs (weder <loc>-Einträge noch Links – kein gültiges Sitemap-XML).`,
      );
    }
  }

  const sitemapUrls = [];
  try {
    // robots.txt ist optional und 404 ist normal -> kein Proxy-Fallback nötig.
    const robots = await limitedFetch(`${origin}/robots.txt`, { allowProxy: false });
    for (const line of robots.split('\n')) {
      const m = line.match(/^sitemap:\s*(\S+)/i);
      if (m && /^https?:\/\//i.test(m[1])) sitemapUrls.push(m[1]);
    }
  } catch {
    // robots.txt ist optional (soft)
  }
  if (sitemapUrls.length === 0) sitemapUrls.push(`${origin}/sitemap.xml`);

  let anyOk = false;
  let lastErr = null;
  for (const sm of sitemapUrls.slice(0, 5)) {
    try {
      await readSitemap(sm, 0);
      anyOk = true;
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!anyOk) {
    throw new AppError(
      `Keine Sitemap erreichbar (direkt + Proxy-Reader allorigins/corsproxy/r.jina.ai, ${12 - budget} Abrufe versucht). ` +
        `Letzter Fehler: ${lastErr ? lastErr.message : 'unbekannt'}`,
    );
  }

  // Zusatz: interne Links der Startseite einsammeln – nur wenn noch Budget und
  // nicht schon genug Seiten gefunden wurden.
  if (budget > 0 && pages.size < 500) {
    try {
      const html = await limitedFetch(`${origin}/`);
      for (const href of parseSitemapText(html).urls) {
        try {
          const u = new URL(href, origin);
          if (u.origin === origin && u.pathname !== '/') pages.add(u.href.split('#')[0]);
        } catch {
          // ungültige hrefs ignorieren
        }
        if (pages.size >= MAX_PAGES) break;
      }
    } catch {
      // optional (soft) – Sitemap allein reicht
    }
  }

  if (pages.size === 0) throw new AppError('Sitemap gefunden, aber keine Seiten-URLs enthalten.');
  return [...pages];
}

/** Lädt den kompletten Dateibaum: GET /repos/{owner}/{repo}/git/trees/HEAD?recursive=1 */
export async function fetchRepoTree(owner, repo) {
  return githubFetch(`${API_BASE}/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`);
}

/** Lädt die Sprachstatistik: GET /repos/{owner}/{repo}/languages (optional, darf fehlschlagen) */
export async function fetchLanguages(owner, repo) {
  try {
    return await githubFetch(`${API_BASE}/repos/${owner}/${repo}/languages`);
  } catch {
    return null; // Sprachbalken ist ein Nice-to-have
  }
}

/** Lädt den Textinhalt einer Datei (für die README-Vorschau) und dekodiert Base64 → UTF-8. */
export async function fetchFileText(owner, repo, path) {
  const data = await githubFetch(`${API_BASE}/repos/${owner}/${repo}/contents/${path}`);
  if (!data || data.type !== 'file' || typeof data.content !== 'string') {
    throw new AppError('Dateiinhalt nicht verfügbar.');
  }
  if (data.size > 512 * 1024) {
    throw new AppError('Datei ist zu groß für eine Vorschau (> 512 kB).');
  }
  const binary = atob(data.content.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}
