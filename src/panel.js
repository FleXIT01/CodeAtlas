// Seitenpanel (Desktop) bzw. Bottom Sheet (Mobil): zeigt Details zur
// angeklickten Datei – Pfad, Größe, Sprache und ggf. README-Vorschau.

import { languageOfFile, LINGUIST_COLORS, isTextFile } from './linguist.js';
import { formatBytes, escapeHtml } from './format.js';

const README_RE = /^readme(\.[a-z0-9]+)?$/i;
const PREVIEW_LINES = 30;
const MAX_PREVIEW_BYTES = 256 * 1024;

export class Panel {
  constructor(asideEl, contentEl, closeBtn, { fetchText, handleEl } = {}) {
    this.aside = asideEl;
    this.content = contentEl;
    this.fetchText = fetchText || (async () => null);
    closeBtn.addEventListener('click', () => this.hide());
    if (handleEl) this._bindSwipeDown(handleEl);
  }

  // Bottom Sheet per Griff nach unten schließen (nur auf schmalen Screens aktiv).
  _bindSwipeDown(handle) {
    let startY = 0;
    let dragging = false;

    handle.addEventListener('pointerdown', (e) => {
      if (!window.matchMedia('(max-width: 768px)').matches) return;
      dragging = true;
      startY = e.clientY;
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dy = Math.max(0, e.clientY - startY);
      this.aside.style.transform = `translateY(${dy}px)`;
    });
    const finish = (e) => {
      if (!dragging) return;
      dragging = false;
      const dy = Math.max(0, e.clientY - startY);
      this.aside.style.transform = '';
      if (dy > 90) this.hide();
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  }

  /** Zeigt die Details zu einem Knoten an. ctx: {kind:'repo',owner,repo} oder {kind:'web',origin,host}. */
  show(node, ctx) {
    const lang = languageOfFile(node.name);
    const color = (lang && LINGUIST_COLORS[lang]) || '#8b949e';
    const isReadme = README_RE.test(node.name);
    const isWeb = ctx && ctx.kind === 'web';
    const fullUrl = isWeb ? `${ctx.origin}/${node.path}` : null;
    // Vorschau: im Web-Modus immer versuchen (Quelltext), sonst nur für Textdateien <= 256 kB.
    const canPreview = isWeb || (isTextFile(node.name) && node.size <= MAX_PREVIEW_BYTES);

    this.content.innerHTML = `
      <h2 class="panel-title">
        <span class="lang-dot" style="background:${color}"></span>
        ${escapeHtml(node.name)}
      </h2>
      <dl class="detail-list">
        ${isWeb ? `<div><dt>URL</dt><dd class="mono">${escapeHtml(fullUrl)}</dd></div>` : ''}
        <div><dt>Pfad</dt><dd class="mono">${escapeHtml(node.path)}</dd></div>
        <div><dt>Typ</dt><dd>${isWeb ? 'Webseite' : 'Datei'}</dd></div>
        ${node.size == null ? '' : `<div><dt>Größe</dt><dd>${formatBytes(node.size)}</dd></div>`}
        <div><dt>Sprache</dt><dd>${lang ? escapeHtml(lang) : 'unbekannt'}</dd></div>
      </dl>
      ${
        canPreview
          ? `<h3 class="preview-title" id="preview-title">${isWeb ? 'Quelltext' : isReadme ? 'README-' : ''}Vorschau (erste ${PREVIEW_LINES} Zeilen)</h3>
             <pre id="file-preview" class="preview mono">Lade Inhalt…</pre>`
          : ''
      }
    `;

    this.aside.hidden = false;
    requestAnimationFrame(() => this.aside.classList.add('open'));

    if (canPreview) this._loadPreview(node, ctx, isReadme, isWeb);
  }

  async _loadPreview(node, ctx, isReadme, isWeb) {
    const pre = this.content.querySelector('#file-preview');
    const title = this.content.querySelector('#preview-title');
    if (!pre || !ctx) return;
    try {
      const text = await this.fetchText(ctx, node.path);
      const allLines = String(text).split('\n');
      const lines = allLines.slice(0, PREVIEW_LINES);
      pre.textContent = lines.join('\n') + (allLines.length > PREVIEW_LINES ? '\n…' : '');
      if (title) {
        const label = isWeb ? 'Quelltext' : isReadme ? 'README-Vorschau' : 'Vorschau';
        title.textContent = `${label}: erste ${PREVIEW_LINES} von ${allLines.length} Zeilen`;
      }
    } catch (err) {
      pre.textContent = `Vorschau nicht verfügbar: ${err.message || err}`;
    }
  }

  hide() {
    this.aside.classList.remove('open');
    this.aside.hidden = true;
  }
}
