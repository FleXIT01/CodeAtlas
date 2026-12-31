// Interaktive Mindmap als eigenes SVG-Rendering (kein Framework, keine KI).
// Layout: horizontaler Baum (Wurzel links), Klick klappt Ordner auf/zu,
// Mausrad = Zoom, Ziehen = Pan, Pinch auf Touch-Geräten = Zoom.

import { colorOfFile } from './linguist.js';
import { formatBytes } from './format.js';
import { countFiles } from './tree.js';

const NS = 'http://www.w3.org/2000/svg';
const ROW_H = 36; // Zeilenhöhe pro Blatt
const INDENT = 210; // Einrückung pro Ebene
const LABEL_MAX = 34; // max. Zeichen des Namens in der Anzeige
const MIN_K = 0.08;
const MAX_K = 4;

function el(name, attrs = {}) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function truncate(str, max) {
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

export class MindMap {
  constructor(svg, { onFileClick, onBackgroundClick } = {}) {
    this.svg = svg;
    this.onFileClick = onFileClick || (() => {});
    this.onBackgroundClick = onBackgroundClick || (() => {});
    this.root = null;
    this.byPath = new Map();
    this.collapsed = new Set();
    this.query = '';
    this.hasMatch = new Map(); // path -> true, wenn im Teilbaum ein Treffer liegt
    this._selectedPath = null;
    this.view = { x: 24, y: 24, k: 1 };
    this.pointers = new Map(); // aktive Touch-/Maus-Pointer
    this.pinch = null;
    this._downTarget = null; // Event-Target des pointerdown (für Tap-Erkennung)
    this._moved = 0; // akkumulierte Bewegung seit pointerdown

    this.viewport = el('g', { class: 'viewport' });
    this.linkLayer = el('g', { class: 'links' });
    this.nodeLayer = el('g', { class: 'nodes' });
    this.viewport.append(this.linkLayer, this.nodeLayer);
    this.svg.appendChild(this.viewport);

    this._bindEvents();
  }

  /** Setzt den neuen Wurzelknoten und rendert die Mindmap. */
  setData(root) {
    this.root = root;
    this.byPath = new Map();
    this.collapsed = new Set();
    this._selectedPath = root ? root.path : null;
    const index = (n) => {
      this.byPath.set(n.path, n);
      if (n.children) n.children.forEach(index);
    };
    if (root) index(root);

    // Sehr große Repos: tiefe Ordner initial einklappen, damit die erste Ansicht flüssig bleibt.
    if (root && countFiles(root) > 400) {
      const walk = (n, depth) => {
        if (n.type !== 'tree') return;
        if (depth >= 3) this.collapsed.add(n.path);
        n.children.forEach((c) => walk(c, depth + 1));
      };
      walk(root, 0);
    }

    this.setQuery(this.query);
    this.render();
    this.fit();
  }

  /** Sucht im gesamten Baum; liefert die Anzahl der Treffer. */
  setQuery(rawQuery) {
    this.query = String(rawQuery || '').trim().toLowerCase();
    this.hasMatch = new Map();
    let directMatches = 0;
    if (this.root && this.query) {
      // Post-Order: hasMatch[node] = eigener Treffer ODER Treffer in einem Kind.
      const walk = (n) => {
        let match = n.name.toLowerCase().includes(this.query);
        if (match) directMatches += 1;
        if (n.children) {
          for (const child of n.children) match = walk(child) || match;
        }
        this.hasMatch.set(n.path, match);
        return match;
      };
      walk(this.root);
    } else if (this.root) {
      const walk = (n) => {
        this.hasMatch.set(n.path, false);
        if (n.children) n.children.forEach(walk);
      };
      walk(this.root);
    }
    if (this.root) this.render();
    return directMatches;
  }

  /** Ist ein Ordner aktuell aufgeklappt? (Bei aktiver Suche: Ordner mit Treffer immer offen.) */
  _isOpen(node) {
    if (this.collapsed.has(node.path)) return !!(this.query && this.hasMatch.get(node.path));
    return true;
  }

  // --- Layout ---------------------------------------------------------------

  _layout() {
    const nodes = [];
    let row = 0;
    const walk = (node, depth) => {
      node._x = 16 + depth * INDENT;
      nodes.push(node);
      if (node.type === 'tree' && node.children && node.children.length && this._isOpen(node)) {
        const childYs = node.children.map((child) => walk(child, depth + 1));
        // Ordner wird vertikal zentriert zwischen seinen Kindern platziert.
        node._y = (childYs[0] + childYs[childYs.length - 1]) / 2;
      } else {
        node._y = row * ROW_H + ROW_H / 2;
        row += 1;
      }
      return node._y;
    };
    if (this.root) walk(this.root, 0);
    this._nodes = nodes;
    this._rowCount = row;
  }

  // --- Rendering ------------------------------------------------------------

  render() {
    this._layout();
    this.linkLayer.textContent = '';
    this.nodeLayer.textContent = '';

    for (const node of this._nodes) {
      if (node.parent) {
        const x1 = node.parent._x;
        const y1 = node.parent._y;
        const x2 = node._x;
        const y2 = node._y;
        const dx = Math.max(40, (x2 - x1) / 2);
        this.linkLayer.appendChild(
          el('path', { d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}` }),
        );
      }

      const g = el('g', {
        class: `node ${node.type === 'tree' ? 'folder' : 'file'}`,
        transform: `translate(${node._x}, ${node._y})`,
        'data-path': node.path,
      });

      // Native Tooltip mit vollständigem Pfad + Größe.
      const title = el('title');
      title.textContent =
        node.type === 'tree'
          ? `${node.path || node.name} · ${node.fileCount} Dateien · ${formatBytes(node.totalSize)}`
          : `${node.path} · ${formatBytes(node.size)}`;
      g.appendChild(title);

      // Unsichtbare Hitfläche vergrößert das Touch-Ziel (wichtig auf dem Handy).
      const labelLen = truncate(node.name || 'repo', LABEL_MAX).length;
      const hitWidth = Math.min(430, 24 + labelLen * 7.2 + (node.type === 'tree' ? 150 : 60));
      g.appendChild(
        el('rect', {
          class: 'hit-area',
          x: -12,
          y: -ROW_H / 2 + 4,
          width: hitWidth,
          height: ROW_H - 8,
          fill: '#ffffff',
          'fill-opacity': '0',
          'pointer-events': 'all',
        }),
      );

      if (node.type === 'tree') {
        const open = this._isOpen(node);
        const icon = el('polygon', {
          class: 'folder-icon',
          points: '0,-5 0,5 9,0',
          transform: open ? 'rotate(90 4.5 0)' : '',
        });
        g.appendChild(icon);
        const label = el('text', { x: 18, y: 4 });
        label.appendChild(document.createTextNode(truncate(node.name || 'repo', LABEL_MAX)));
        const meta = el('tspan', { class: 'meta' });
        meta.textContent = `  · ${node.fileCount} Dateien · ${formatBytes(node.totalSize)}`;
        label.appendChild(meta);
        g.appendChild(label);
      } else {
        g.appendChild(el('circle', { class: 'dot', r: 5, fill: colorOfFile(node.name) }));
        const label = el('text', { x: 14, y: 4 });
        label.appendChild(document.createTextNode(truncate(node.name, LABEL_MAX)));
        const meta = el('tspan', { class: 'meta' });
        meta.textContent = `  · ${formatBytes(node.size)}`;
        label.appendChild(meta);
        g.appendChild(label);
      }

      // Such-Hervorhebung: Treffer gelb, Nicht-Treffer abgedunkelt.
      if (this.query) {
        if (this.hasMatch.get(node.path)) g.classList.add('match');
        else g.classList.add('dim');
      }

      // Tastatur-Auswahl übernehmen.
      if (node.path === this._selectedPath) g.classList.add('selected');

      this.nodeLayer.appendChild(g);
    }
    this._applyView();
  }

  /** Markiert einen Knoten als ausgewählt (Maus-Klick oder Tastatur). */
  select(path) {
    this._selectedPath = path || null;
    for (const g of this.nodeLayer.querySelectorAll('g.node.selected')) {
      g.classList.remove('selected');
    }
    if (path) {
      const g = this.nodeLayer.querySelector(`g.node[data-path="${CSS.escape(path)}"]`);
      if (g) g.classList.add('selected');
    }
  }

  // --- Tastatur-Navigation ----------------------------------------------------

  /**
   * Behandelt Pfeiltasten/Enter/+/- für die Baum-Navigation.
   * Gibt true zurück, wenn die Taste verarbeitet wurde.
   */
  handleKey(e) {
    if (!this.root || !this._nodes || this._nodes.length === 0) return false;
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter', '+', '-', '='];
    if (!keys.includes(e.key)) return false;
    e.preventDefault();

    const nodes = this._nodes;
    const idx = nodes.findIndex((n) => n.path === this._selectedPath);
    let node = idx >= 0 ? nodes[idx] : null;

    switch (e.key) {
      case 'ArrowDown':
        node = node ? nodes[Math.min(idx + 1, nodes.length - 1)] : nodes[0];
        break;
      case 'ArrowUp':
        node = node ? nodes[Math.max(idx - 1, 0)] : nodes[nodes.length - 1];
        break;
      case 'ArrowRight':
        if (node && node.type === 'tree' && !this._isOpen(node)) {
          this.collapsed.delete(node.path);
          this.render();
        } else if (node && node.type === 'tree' && node.children && node.children.length) {
          node = node.children[0]; // erstes Kind ist der nächste sichtbare Knoten
        }
        break;
      case 'ArrowLeft':
        if (node && node.type === 'tree' && this._isOpen(node)) {
          this.collapsed.add(node.path);
          this.render();
        } else if (node && node.parent && node.parent.path) {
          node = node.parent;
        }
        break;
      case 'Enter':
        if (node) this._activate(node);
        return true;
      case '+':
      case '=':
        this.zoomBy(1.3);
        return true;
      case '-':
        this.zoomBy(1 / 1.3);
        return true;
    }

    if (node) {
      this.select(node.path);
      this._ensureVisible(node);
    }
    return true;
  }

  /** Aktiviert einen Knoten wie ein Klick: Ordner toggeln, Datei öffnen. */
  _activate(node) {
    if (node.type === 'tree') {
      if (this.collapsed.has(node.path)) this.collapsed.delete(node.path);
      else this.collapsed.add(node.path);
      this.render();
      this.select(node.path);
    } else {
      this.select(node.path);
      this.onFileClick(node);
    }
  }

  /** Scrollt/Pannt die Ansicht minimal, sodass der Knoten sichtbar ist. */
  _ensureVisible(node) {
    const rect = this.svg.getBoundingClientRect();
    const sx = node._x * this.view.k + this.view.x;
    const sy = node._y * this.view.k + this.view.y;
    const marginL = 40;
    const marginR = 120;
    const marginT = 70;
    const marginB = 40;
    if (sx < rect.left + marginL) this.view.x += rect.left + marginL - sx;
    else if (sx > rect.right - marginR) this.view.x -= sx - (rect.right - marginR);
    if (sy < rect.top + marginT) this.view.y += rect.top + marginT - sy;
    else if (sy > rect.bottom - marginB) this.view.y -= sy - (rect.bottom - marginB);
    this._applyView();
  }

  /** Inhaltliche Ausdehnung des sichtbaren Baums (für SVG/PNG-Export). */
  getContentBounds() {
    if (!this._nodes || this._nodes.length === 0) {
      return { minX: 0, minY: 0, maxX: 200, maxY: 100 };
    }
    const xs = this._nodes.map((n) => n._x);
    const ys = this._nodes.map((n) => n._y);
    return {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs) + 340, // Platz für Labels
      maxY: Math.max(...ys),
    };
  }

  // --- Zoom & Pan -----------------------------------------------------------

  _applyView() {
    const { x, y, k } = this.view;
    this.viewport.setAttribute('transform', `translate(${x} ${y}) scale(${k})`);
  }

  /** Zoomt um den angegebenen Punkt (in Client-Koordinaten). */
  _zoomAt(clientX, clientY, factor) {
    const rect = this.svg.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const k = clamp(this.view.k * factor, MIN_K, MAX_K);
    const worldX = (px - this.view.x) / this.view.k;
    const worldY = (py - this.view.y) / this.view.k;
    this.view = { k, x: px - worldX * k, y: py - worldY * k };
    this._applyView();
  }

  _center() {
    const rect = this.svg.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  zoomBy(factor) {
    const c = this._center();
    this._zoomAt(c.x, c.y, factor);
  }

  /** Passt die Ansicht so an, dass der gesamte sichtbare Baum in den Viewport passt. */
  fit() {
    if (!this._nodes || this._nodes.length === 0) return;
    const rect = this.svg.getBoundingClientRect();
    const w = rect.width || 800;
    const h = rect.height || 600;
    // Oben Platz für die Toolbar lassen (auf Mobile höher).
    const topPad = window.innerWidth <= 768 ? 130 : 70;
    const availH = Math.max(80, h - topPad);
    const xs = this._nodes.map((n) => n._x);
    const ys = this._nodes.map((n) => n._y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs) + 280;
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const k = clamp(Math.min(w / (maxX - minX + 60), availH / (maxY - minY + 40)), 0.12, 1.2);
    this.view = {
      k,
      x: (w - (maxX - minX) * k) / 2 - minX * k,
      y: topPad + (availH - (maxY - minY) * k) / 2 - minY * k,
    };
    this._applyView();
  }

  // --- Events (Maus + Touch) -------------------------------------------------

  _bindEvents() {
    const svg = this.svg;

    // Long-Press-Kontextmenü auf Touch-Geräten unterdrücken.
    svg.addEventListener('contextmenu', (e) => e.preventDefault());

    // Scroll-Zoom mit der Maus (nicht passiv, damit die Seite nicht scrollt).
    svg.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this._zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );

    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        // Tap-Erkennung: Target und Bewegungsstrecke merken.
        // (Das click-Event landet wegen setPointerCapture auf dem SVG,
        //  deshalb werten wir den Tap selbst in pointerup aus.)
        this._downTarget = e.target;
        this._moved = 0;
      }
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = {
          dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          cx: (a.x + b.x) / 2,
          cy: (a.y + b.y) / 2,
          view: { ...this.view },
        };
      }
    });

    svg.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const prev = this.pointers.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        this._moved += Math.abs(dx) + Math.abs(dy);
        this.view.x += dx;
        this.view.y += dy;
        this._applyView();
      } else if (this.pointers.size === 2 && this.pinch) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        const rect = svg.getBoundingClientRect();
        const k = clamp((this.pinch.view.k * dist) / this.pinch.dist, MIN_K, MAX_K);
        // Weltkoordinaten des ursprünglichen Pinch-Mittelpunkts bestimmen ...
        const startPx = this.pinch.cx - rect.left;
        const startPy = this.pinch.cy - rect.top;
        const worldX = (startPx - this.pinch.view.x) / this.pinch.view.k;
        const worldY = (startPy - this.pinch.view.y) / this.pinch.view.k;
        // ... und unter dem aktuellen Mittelpunkt verankern.
        this.view = {
          k,
          x: cx - rect.left - worldX * k,
          y: cy - rect.top - worldY * k,
        };
        this._applyView();
      }
    });

    const endPointer = (e) => {
      // Tap = wenig Bewegung seit pointerdown → wie ein Klick behandeln.
      if (this.pointers.size === 1 && this._moved < 8 && this._downTarget) {
        this._handleTap(this._downTarget);
      }
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        this._downTarget = null;
        this._moved = 0;
      }
    };
    svg.addEventListener('pointerup', endPointer);
    svg.addEventListener('pointercancel', endPointer);
  }

  /** Tap auf einen Knoten: Ordner toggeln / Datei öffnen; sonst Hintergrund-Tap. */
  _handleTap(target) {
    const g = target.closest ? target.closest('g.node') : null;
    if (!g) {
      this.onBackgroundClick();
      return;
    }
    const node = this.byPath.get(g.getAttribute('data-path'));
    if (!node) return;
    this._activate(node);
  }
}
