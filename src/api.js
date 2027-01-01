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
 * Parst den Location-Hash: #github.com/owner/repo oder #github.com/owner/repo@pfad/zu/datei
 * Liefert { ownerRepo, path } oder null.
 */
export function parseLocationHash(hash) {
  const m = String(hash || '').match(
    /^#github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:@(.+))?$/i,
  );
  if (!m) return null;
  return { ownerRepo: m[1], path: m[2] ? decodeURIComponent(m[2]) : null };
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
