// Seitenpanel (Desktop) bzw. Bottom Sheet (Mobil): zeigt Details zur
// angeklickten Datei – Pfad, Größe, Sprache und ggf. README-Vorschau.

import { languageOfFile, LINGUIST_COLORS } from './linguist.js';
import { formatBytes, escapeHtml } from './format.js';

const README_RE = /^readme(\.[a-z0-9]+)?$/i;
const PREVIEW_LINES = 30;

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

  /** Zeigt die Details zu einem Datei-Knoten an. */
  show(node, ctx) {
    const lang = languageOfFile(node.name);
    const color = (lang && LINGUIST_COLORS[lang]) || '#8b949e';
    const isReadme = README_RE.test(node.name);

    this.content.innerHTML = `
      <h2 class="panel-title">
        <span class="lang-dot" style="background:${color}"></span>
        ${escapeHtml(node.name)}
      </h2>
      <dl class="detail-list">
        <div><dt>Pfad</dt><dd class="mono">${escapeHtml(node.path)}</dd></div>
        <div><dt>Typ</dt><dd>Datei</dd></div>
        <div><dt>Größe</dt><dd>${formatBytes(node.size)}</dd></div>
        <div><dt>Sprache</dt><dd>${lang ? escapeHtml(lang) : 'unbekannt'}</dd></div>
      </dl>
      ${
        isReadme
          ? `<h3 class="preview-title">Vorschau (erste ${PREVIEW_LINES} Zeilen)</h3>
             <pre id="readme-preview" class="preview mono">Lade README…</pre>`
          : ''
      }
    `;

    this.aside.hidden = false;
    requestAnimationFrame(() => this.aside.classList.add('open'));

    if (isReadme) this._loadPreview(node, ctx);
  }

  async _loadPreview(node, ctx) {
    const pre = this.content.querySelector('#readme-preview');
    if (!pre || !ctx) return;
    try {
      const text = await this.fetchText(ctx.owner, ctx.repo, node.path);
      const lines = String(text).split('\n').slice(0, PREVIEW_LINES);
      pre.textContent = lines.join('\n') + (text.split('\n').length > PREVIEW_LINES ? '\n…' : '');
    } catch (err) {
      pre.textContent = `Vorschau nicht verfügbar: ${err.message || err}`;
    }
  }

  hide() {
    this.aside.classList.remove('open');
    this.aside.hidden = true;
  }
}
