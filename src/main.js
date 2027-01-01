// Einstiegspunkt: verdrahtet Eingabe, API, Mindmap, Panel, Suche und Hash-Links.

import {
  AppError,
  parseRepoInput,
  parseLocationHash,
  parseWebTarget,
  fetchRepoTree,
  fetchLanguages,
  fetchFileText,
  fetchSitePages,
  fetchWebText,
  WEB_PROXIES,
  getSoftFailures,
  resetSoftFailures,
  initGithubToken,
  setGithubToken,
  hasGithubToken,
} from './api.js';
import { buildTree, buildWebTree } from './tree.js';
import { MindMap } from './mindmap.js';
import { Panel } from './panel.js';
import { colorOfLanguage, isTextFile } from './linguist.js';
import { formatBytes, estimateLines } from './format.js';
import { exportSvgFile, exportPngFile } from './export.js';

const $ = (id) => document.getElementById(id);

// Interne Fehler (z. B. auf Mobilgeräten) im Toast sichtbar machen,
// damit sie meldbar sind statt nur in der unzugänglichen Konsole zu landen.
// Harmlose Resource-Load-Fehler (img/script 404) und eigene Abort-Timeouts ignorieren.
window.addEventListener('error', (e) => {
  if (e.target && e.target !== window) return; // Resource-Error, kein JS-Fehler
  const toast = $('error-toast');
  if (toast) {
    toast.textContent = `Interner Fehler: ${e.message || e.type}`;
    toast.hidden = false;
  }
});
window.addEventListener('unhandledrejection', (e) => {
  const reason = e.reason;
  if (reason && (reason.name === 'AbortError' || /aborted/i.test(String(reason)))) return;
  const toast = $('error-toast');
  const msg = reason && reason.message ? reason.message : String(reason);
  if (toast) {
    toast.textContent = `Interner Fehler: ${msg}`;
    toast.hidden = false;
  }
});

const els = {
  form: $('repo-form'),
  input: $('repo-input'),
  loadBtn: $('load-btn'),
  copyLinkBtn: $('copy-link-btn'),
  langBarWrap: $('lang-bar-wrap'),
  langBar: $('lang-bar'),
  langLegend: $('lang-legend'),
  stage: $('stage'),
  svg: $('mindmap'),
  toolbar: $('toolbar'),
  search: $('search-input'),
  searchCount: $('search-count'),
  repoStats: $('repo-stats'),
  sortMode: $('sort-mode'),
  historyList: $('repo-history'),
  exportSvg: $('export-svg'),
  exportPng: $('export-png'),
  tokenBtn: $('token-btn'),
  tokenPop: $('token-pop'),
  tokenInput: $('token-input'),
  tokenSave: $('token-save'),
  tokenClear: $('token-clear'),
  zoomIn: $('zoom-in'),
  zoomOut: $('zoom-out'),
  zoomFit: $('zoom-fit'),
  expandAll: $('expand-all'),
  collapseAll: $('collapse-all'),
  breadcrumb: $('breadcrumb'),
  emptyState: $('empty-state'),
  loading: $('loading'),
  truncateNote: $('truncate-note'),
  errorToast: $('error-toast'),
};

// In-Memory-Cache: owner/repo -> { root, languages, truncated, at }
const cache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

let currentCtx = null; // { kind:'repo', owner, repo } oder { kind:'web', origin, host }

// Memo-Cache für Web-Vorschauen (2 min): wiederholtes Klicken auf dieselbe Seite
// hämmert nicht erneut dieselbe (evtl. CORS-blockierte) URL.
const webTextCache = new Map();
const WEB_TEXT_CACHE_TTL = 2 * 60 * 1000;

const panel = new Panel($('panel'), $('panel-content'), $('panel-close'), {
  fetchText: (ctx, path) => {
    if (ctx && ctx.kind === 'web') {
      const u = `${ctx.origin}/${path}`;
      const hit = webTextCache.get(u);
      if (hit && Date.now() - hit.at < WEB_TEXT_CACHE_TTL) {
        return hit.error ? Promise.reject(hit.error) : Promise.resolve(hit.text);
      }
      return fetchWebText(u, { proxies: [WEB_PROXIES[0]] }) // Vorschau: nur 1 Proxy, Rest ist Cooldown-geschützt
        .then((text) => {
          webTextCache.set(u, { at: Date.now(), text });
          return text;
        })
        .catch((error) => {
          webTextCache.set(u, { at: Date.now(), error });
          throw error;
        });
    }
    return fetchFileText(ctx.owner, ctx.repo, path);
  },
  handleEl: $('panel-handle'),
});

const mindmap = new MindMap(els.svg, {
  onFileClick: (node) => {
    mindmap.select(node.path);
    panel.show(node, currentCtx);
    // Deep-Link auf die ausgewählte Datei/Seite im Hash aktualisieren (teilbar).
    updateHashForCurrent(node.path);
  },
  onBackgroundClick: () => panel.hide(),
  onSelect: (node) => renderBreadcrumb(node),
});

// Breadcrumb: Pfad des aktuell ausgewählten Knotens, klickbar.
function renderBreadcrumb(node) {
  const bc = els.breadcrumb;
  bc.textContent = '';
  if (!node || !node.path) {
    bc.hidden = true;
    return;
  }
  // Kette inkl. Repo-Wurzel (path '') – Klick auf die Wurzel verlässt den Fokus-Modus.
  const chain = [];
  let p = node;
  while (p) {
    chain.unshift(p);
    p = p.parent;
  }
  if (chain.length < 2) {
    bc.hidden = true;
    return;
  }
  bc.hidden = false;
  chain.forEach((n, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'crumb';
    btn.textContent = n.name;
    btn.addEventListener('click', () => mindmap.focusNode(n.path));
    bc.appendChild(btn);
    if (i < chain.length - 1) {
      const sep = document.createElement('span');
      sep.className = 'crumb-sep';
      sep.textContent = '/';
      bc.appendChild(sep);
    }
  });
}

// --- Laden ---------------------------------------------------------------

// Erkennt, ob die Eingabe ein GitHub-Repo (URL/Kurzform) oder eine Webseite ist.
function detectInput(raw) {
  const s = String(raw || '').trim();
  const firstSeg = s.split('/')[0];
  const looksLikeHost =
    /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || firstSeg.includes('.') || firstSeg.includes(':');
  if (looksLikeHost && !/github\.com/i.test(s)) return { type: 'web', value: s };
  return { type: 'repo', value: s };
}

function loadSource(rawInput, focusPath = null) {
  const det = detectInput(rawInput);
  if (det.type === 'repo') return loadRepo(det.value, focusPath);
  let url;
  try {
    url = parseWebTarget(det.value);
  } catch (err) {
    showError(err.message);
    return;
  }
  return loadWebsite(url, focusPath);
}

async function loadRepo(rawInput, focusPath = null) {
  let owner;
  let repo;
  try {
    ({ owner, repo } = parseRepoInput(rawInput));
  } catch (err) {
    showError(err.message);
    return;
  }

  const key = `${owner}/${repo}`;
  updateHash(key, focusPath);

  const cached = cache.get(key.toLowerCase());
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    applyData(cached, owner, repo, focusPath);
    return;
  }

  setLoading(true);
  try {
    const [treeData, languages] = await Promise.all([
      fetchRepoTree(owner, repo),
      fetchLanguages(owner, repo),
    ]);
    const root = buildTree(treeData.tree || []);
    root.name = repo;
    const entry = { root, languages, truncated: !!treeData.truncated, at: Date.now() };
    cache.set(key.toLowerCase(), entry);
    applyData(entry, owner, repo, focusPath);
  } catch (err) {
    showError(err instanceof AppError ? err.message : `Unbekannter Fehler: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

// Summiert die Bytes aller Textdateien (Basis für die Zeilen-Schätzung).
function countTextBytes(node) {
  let sum = 0;
  const walk = (n) => {
    if (n.type === 'blob') {
      if (isTextFile(n.name)) sum += n.size;
    } else if (n.children) {
      n.children.forEach(walk);
    }
  };
  walk(node);
  return sum;
}

function applyData({ root, languages, truncated }, owner, repo, focusPath = null) {
  currentCtx = { kind: 'repo', owner, repo };
  els.emptyState.hidden = true;
  els.toolbar.hidden = false;
  els.truncateNote.hidden = !truncated;
  els.copyLinkBtn.hidden = false;
  els.exportSvg.hidden = false;
  els.exportPng.hidden = false;
  els.input.value = `https://github.com/${owner}/${repo}`;
  els.repoStats.textContent = `${root.fileCount} Dateien · ${formatBytes(root.totalSize)} · ≈ ${estimateLines(countTextBytes(root))} Zeilen`;
  mindmap.setData(root);
  renderLangBar(languages);
  addToHistory(`https://github.com/${owner}/${repo}`);
  if (focusPath && mindmap.byPath.has(focusPath)) mindmap.focusNode(focusPath);
}

// --- Website-Modus: normale Webseiten als Mindmap (via sitemap.xml) -----------

async function loadWebsite(url, focusPath = null) {
  resetSoftFailures();
  const key = `web:${url.host}${url.pathname}`;
  updateHashWeb(url, focusPath);

  const cached = cache.get(key.toLowerCase());
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    applyWebData(cached, url, focusPath);
    return;
  }

  setLoading(true);
  try {
    const pages = await fetchSitePages(url);
    const root = buildWebTree(url.host, pages);
    const entry = { root, pagesCount: pages.length, at: Date.now() };
    cache.set(key.toLowerCase(), entry);
    applyWebData(entry, url, focusPath);
    // Optionale Abrufe (robots.txt, Sub-Sitemaps, Startseite) dürfen fehlschlagen:
    // eine kompakte Info statt vieler Einzelfehler.
    const fails = getSoftFailures();
    if (fails > 0) showInfo(`${fails} optionale Abrufe fehlgeschlagen (CORS/Proxy/Limit) – Ergebnis evtl. unvollständig.`);
  } catch (err) {
    showError(err instanceof AppError ? err.message : `Unbekannter Fehler: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

function applyWebData({ root, pagesCount }, url, focusPath = null) {
  currentCtx = { kind: 'web', origin: url.origin, host: url.host };
  els.emptyState.hidden = true;
  els.toolbar.hidden = false;
  els.truncateNote.hidden = true;
  els.langBarWrap.hidden = true; // Sprachbalken nur im Repo-Modus
  els.copyLinkBtn.hidden = false;
  els.exportSvg.hidden = false;
  els.exportPng.hidden = false;
  els.input.value = url.href;
  els.repoStats.textContent = `${pagesCount} Seiten`;
  mindmap.setData(root);
  addToHistory(url.href);
  if (focusPath && mindmap.byPath.has(focusPath)) mindmap.focusNode(focusPath);
}

// --- Sprach-Statistikbalken ------------------------------------------------

function renderLangBar(languages) {
  els.langBarWrap.hidden = !languages || Object.keys(languages).length === 0;
  if (!languages || Object.keys(languages).length === 0) return;

  const entries = Object.entries(languages).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0) || 1;

  els.langBar.textContent = '';
  for (const [lang, bytes] of entries) {
    const seg = document.createElement('div');
    seg.className = 'lang-seg';
    seg.style.width = `${(bytes / total) * 100}%`;
    seg.style.background = colorOfLanguage(lang);
    seg.title = `${lang}: ${((bytes / total) * 100).toFixed(1)} %`;
    els.langBar.appendChild(seg);
  }

  els.langLegend.textContent = '';
  for (const [lang, bytes] of entries.slice(0, 6)) {
    const pct = ((bytes / total) * 100).toFixed(1).replace('.', ',');
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'lang-item';
    item.dataset.lang = lang;
    item.title = `Nur ${lang}-Dateien hervorheben (nochmal klicken zum Aufheben)`;
    item.innerHTML = `<span class="lang-dot" style="background:${colorOfLanguage(lang)}"></span>${lang} ${pct} %`;
    item.addEventListener('click', () => toggleLangFilter(lang));
    els.langLegend.appendChild(item);
  }
}

// Sprach-Filter über die Legende: Klick hebt nur diese Sprache hervor, erneuter Klick hebt auf.
let activeLang = null;
function toggleLangFilter(lang) {
  activeLang = activeLang === lang ? null : lang;
  document.querySelectorAll('.lang-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.lang === activeLang);
  });
  mindmap.setLanguageFilter(activeLang);
}

// --- UI-Zustände ------------------------------------------------------------

function setLoading(loading) {
  els.loading.hidden = !loading;
  els.loadBtn.disabled = loading;
  els.loadBtn.textContent = loading ? 'Lädt…' : 'Laden';
}

let toastTimer = null;
function showError(message) {
  showToast(message, false);
}

// Info-Meldung (neutral blau) für weiche Hinweise, z. B. teilweise fehlgeschlagene Abrufe.
function showInfo(message) {
  showToast(message, true);
}

function showToast(message, info) {
  els.errorToast.textContent = message;
  els.errorToast.classList.toggle('info', !!info);
  els.errorToast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.errorToast.hidden = true;
  }, info ? 6000 : 8000);
}

// --- Hash-Links (#github.com/user/repo[@pfad] oder #example.com/pfad[@seite]) --

function updateHash(ownerRepo, path = null) {
  const hash = `#github.com/${ownerRepo}${path ? `@${encodeURIComponent(path)}` : ''}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

// Website-Hash: #host/pfad (ohne Schema), optional @seiten-pfad für Deep-Links.
function updateHashWeb(url, path = null) {
  const base = `${url.host}${url.pathname === '/' ? '' : url.pathname}`;
  const hash = `#${base}${path ? `@${encodeURIComponent(path)}` : ''}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

// Aktualisiert den Hash passend zur aktuellen Quelle (Repo oder Website).
function updateHashForCurrent(path = null) {
  if (!currentCtx) return;
  if (currentCtx.kind === 'web') {
    updateHashWeb(new URL(`${currentCtx.origin}/`), path);
  } else {
    updateHash(`${currentCtx.owner}/${currentCtx.repo}`, path);
  }
}

function repoFromHash() {
  return parseLocationHash(location.hash);
}

// --- Verlauf zuletzt geöffneter Repos (Datalist im Eingabefeld) --------------

const HISTORY_KEY = 'codeatlas:history';

function loadHistoryList() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function addToHistory(ownerRepo) {
  const list = [ownerRepo, ...loadHistoryList().filter((x) => x.toLowerCase() !== ownerRepo.toLowerCase())].slice(0, 8);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // localStorage nicht verfügbar – Verlauf bleibt flüchtig
  }
  renderHistoryDatalist();
}

function renderHistoryDatalist() {
  els.historyList.textContent = '';
  for (const item of loadHistoryList()) {
    const opt = document.createElement('option');
    opt.value = item; // kompletter Eintrag (https://github.com/... oder https://host/...)
    els.historyList.appendChild(opt);
  }
}

async function copyShareLink() {
  if (!currentCtx) return;
  // Ausgewählte Datei/Seite mit in den Link aufnehmen (Deep-Link).
  const sel = mindmap.getSelectedPath();
  const selNode = sel ? mindmap.byPath.get(sel) : null;
  const suffix = selNode && selNode.type === 'blob' ? `@${encodeURIComponent(sel)}` : '';
  const base =
    currentCtx.kind === 'web'
      ? `#${currentCtx.host}${sel ? '' : ''}`
      : `#github.com/${currentCtx.owner}/${currentCtx.repo}`;
  const url = `${location.origin}${location.pathname}${base}${suffix}`;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    // Fallback für ältere Browser ohne Clipboard-API
    const tmp = document.createElement('textarea');
    tmp.value = url;
    document.body.appendChild(tmp);
    tmp.select();
    document.execCommand('copy');
    tmp.remove();
  }
  const original = els.copyLinkBtn.innerHTML;
  els.copyLinkBtn.innerHTML = '&#10003; Kopiert!';
  setTimeout(() => {
    els.copyLinkBtn.innerHTML = original;
  }, 1500);
}

// --- Events -----------------------------------------------------------------

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  panel.hide();
  loadSource(els.input.value);
  els.input.blur();
});

// Suche mit Debounce (150 ms), damit große Bäume nicht bei jedem Tastenanschlag neu rendern.
let searchTimer = null;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const count = mindmap.setQuery(els.search.value);
    els.searchCount.textContent = els.search.value.trim() ? `${count} Treffer` : '';
  }, 150);
});

// Enter in der Suche: zum nächsten Treffer springen (klappt Elternordner auf).
els.search.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    mindmap.focusNextMatch();
  }
});

els.zoomIn.addEventListener('click', () => mindmap.zoomBy(1.3));
els.zoomOut.addEventListener('click', () => mindmap.zoomBy(1 / 1.3));
els.zoomFit.addEventListener('click', () => mindmap.fit());
els.expandAll.addEventListener('click', () => mindmap.expandAll());
els.collapseAll.addEventListener('click', () => mindmap.collapseAll());
els.sortMode.addEventListener('change', () => mindmap.setSortMode(els.sortMode.value));
els.copyLinkBtn.addEventListener('click', copyShareLink);

// Beispiel-Chips im Empty State laden direkt (Repo- oder Web-Chips).
document.querySelectorAll('.example-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    loadSource(chip.dataset.repo || chip.dataset.web);
  });
});

// --- Optionaler GitHub-Token --------------------------------------------------

initGithubToken();

function refreshTokenBtn() {
  els.tokenBtn.innerHTML = hasGithubToken() ? '&#128273; Token &#10003;' : '&#128273; Token';
}

els.tokenBtn.addEventListener('click', () => {
  els.tokenPop.hidden = !els.tokenPop.hidden;
  if (!els.tokenPop.hidden) els.tokenInput.focus();
});

els.tokenSave.addEventListener('click', () => {
  setGithubToken(els.tokenInput.value.trim());
  els.tokenInput.value = '';
  els.tokenPop.hidden = true;
  refreshTokenBtn();
});

els.tokenClear.addEventListener('click', () => {
  setGithubToken('');
  els.tokenInput.value = '';
  els.tokenPop.hidden = true;
  refreshTokenBtn();
});

refreshTokenBtn();

// --- Export (SVG / PNG der aktuellen Ansicht) ---------------------------------

function currentRepoName() {
  return currentCtx ? currentCtx.repo : 'repo';
}

els.exportSvg.addEventListener('click', () => {
  if (!mindmap.root) return;
  exportSvgFile(els.svg, mindmap.getContentBounds(), currentRepoName());
});

els.exportPng.addEventListener('click', async () => {
  if (!mindmap.root) return;
  try {
    await exportPngFile(els.svg, mindmap.getContentBounds(), currentRepoName());
  } catch (err) {
    showError(`PNG-Export fehlgeschlagen: ${err.message}`);
  }
});

// --- Tastatur: Escape schließt Panel/Suche, Pfeile navigieren im Baum ----------

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (mindmap.isFocused()) {
      mindmap.exitFocus();
      return;
    }
    panel.hide();
    if (els.search.value) {
      els.search.value = '';
      els.searchCount.textContent = '';
      mindmap.setQuery('');
    }
    return;
  }
  const target = e.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
  mindmap.handleKey(e);
});

window.addEventListener('hashchange', () => {
  const fromHash = repoFromHash();
  if (!fromHash) return;
  if (fromHash.kind === 'web') {
    loadSource(fromHash.target, fromHash.path || null);
  } else {
    loadRepo(fromHash.ownerRepo, fromHash.path);
  }
});

// Beim Start: geteilte Links direkt laden (#github.com/user/repo[@pfad] oder #host/pfad).
renderHistoryDatalist();
const initial = repoFromHash();
if (initial) {
  if (initial.kind === 'web') {
    els.input.value = `https://${initial.target}`;
    loadSource(initial.target, initial.path);
  } else {
    els.input.value = `https://github.com/${initial.ownerRepo}`;
    loadRepo(initial.ownerRepo, initial.path);
  }
}

// --- PWA: Service Worker registrieren (nur im Produktions-Build) ------------

if (!import.meta.env.DEV && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // SW optional – App funktioniert auch ohne
    });
  });
}
