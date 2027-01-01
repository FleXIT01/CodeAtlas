// Einstiegspunkt: verdrahtet Eingabe, API, Mindmap, Panel, Suche und Hash-Links.

import {
  AppError,
  parseRepoInput,
  fetchRepoTree,
  fetchLanguages,
  fetchFileText,
  initGithubToken,
  setGithubToken,
  hasGithubToken,
} from './api.js';
import { buildTree } from './tree.js';
import { MindMap } from './mindmap.js';
import { Panel } from './panel.js';
import { colorOfLanguage } from './linguist.js';
import { formatBytes } from './format.js';
import { exportSvgFile, exportPngFile } from './export.js';

const $ = (id) => document.getElementById(id);

// Interne Fehler (z. B. auf Mobilgeräten) im Toast sichtbar machen,
// damit sie meldbar sind statt nur in der unzugänglichen Konsole zu landen.
window.addEventListener('error', (e) => {
  const toast = $('error-toast');
  if (toast) {
    toast.textContent = `Interner Fehler: ${e.message || e.type}`;
    toast.hidden = false;
  }
});
window.addEventListener('unhandledrejection', (e) => {
  const toast = $('error-toast');
  const reason = e.reason && e.reason.message ? e.reason.message : String(e.reason);
  if (toast) {
    toast.textContent = `Interner Fehler: ${reason}`;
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

let currentCtx = null; // { owner, repo } des aktuell geladenen Repos

const panel = new Panel($('panel'), $('panel-content'), $('panel-close'), {
  fetchText: fetchFileText,
  handleEl: $('panel-handle'),
});

const mindmap = new MindMap(els.svg, {
  onFileClick: (node) => {
    mindmap.select(node.path);
    panel.show(node, currentCtx);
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

async function loadRepo(rawInput) {
  let owner;
  let repo;
  try {
    ({ owner, repo } = parseRepoInput(rawInput));
  } catch (err) {
    showError(err.message);
    return;
  }

  const key = `${owner}/${repo}`;
  updateHash(key);

  const cached = cache.get(key.toLowerCase());
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    applyData(cached, owner, repo);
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
    applyData(entry, owner, repo);
  } catch (err) {
    showError(err instanceof AppError ? err.message : `Unbekannter Fehler: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

function applyData({ root, languages, truncated }, owner, repo) {
  currentCtx = { owner, repo };
  els.emptyState.hidden = true;
  els.toolbar.hidden = false;
  els.truncateNote.hidden = !truncated;
  els.copyLinkBtn.hidden = false;
  els.exportSvg.hidden = false;
  els.exportPng.hidden = false;
  els.input.value = `https://github.com/${owner}/${repo}`;
  els.repoStats.textContent = `${root.fileCount} Dateien · ${formatBytes(root.totalSize)}`;
  mindmap.setData(root);
  renderLangBar(languages);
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
    const item = document.createElement('span');
    item.className = 'lang-item';
    item.innerHTML = `<span class="lang-dot" style="background:${colorOfLanguage(lang)}"></span>${lang} ${pct} %`;
    els.langLegend.appendChild(item);
  }
}

// --- UI-Zustände ------------------------------------------------------------

function setLoading(loading) {
  els.loading.hidden = !loading;
  els.loadBtn.disabled = loading;
  els.loadBtn.textContent = loading ? 'Lädt…' : 'Laden';
}

let toastTimer = null;
function showError(message) {
  els.errorToast.textContent = message;
  els.errorToast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.errorToast.hidden = true;
  }, 8000);
}

// --- Hash-Links (#github.com/user/repo) --------------------------------------

function updateHash(ownerRepo) {
  const hash = `#github.com/${ownerRepo}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

function repoFromHash() {
  const m = location.hash.match(/^#github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
  return m ? m[1] : null;
}

async function copyShareLink() {
  if (!currentCtx) return;
  const url = `${location.origin}${location.pathname}#github.com/${currentCtx.owner}/${currentCtx.repo}`;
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
  loadRepo(els.input.value);
  els.input.blur();
});

els.search.addEventListener('input', () => {
  const count = mindmap.setQuery(els.search.value);
  els.searchCount.textContent = els.search.value.trim() ? `${count} Treffer` : '';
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
els.copyLinkBtn.addEventListener('click', copyShareLink);

// Beispiel-Chips im Empty State befüllen das Eingabefeld und laden direkt.
document.querySelectorAll('.example-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    loadRepo(chip.dataset.repo);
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
  if (fromHash) loadRepo(fromHash);
});

// Beim Start: geteilte Links (#github.com/user/repo) direkt laden.
const initial = repoFromHash();
if (initial) {
  els.input.value = `https://github.com/${initial}`;
  loadRepo(initial);
}
