// Export der aktuell sichtbaren Mindmap als eigenständige SVG- oder PNG-Datei.
// Das SVG wird geklont, mit statischem CSS und Hintergrund versehen und serialisiert.

const NS = 'http://www.w3.org/2000/svg';
const BG = '#0d1117';
const MAX_DIM = 16000;
const SCALE_PNG = 2;

// Statische Styles für die exportierte Datei (unabhängig vom App-CSS).
const EXPORT_CSS = `
  .links path { fill: none; stroke: #30363d; stroke-width: 1.5; }
  .node text { fill: #e6edf3; font: 13px -apple-system, "Segoe UI", Roboto, Arial, sans-serif; paint-order: stroke; stroke: ${BG}; stroke-width: 3px; }
  .node .meta { fill: #8b949e; font-size: 11px; }
  .node .dot { stroke: ${BG}; stroke-width: 1.5; }
  .folder-icon { fill: #8b949e; }
  .node.match text, .node.match .meta { fill: #ffd33d; font-weight: 700; }
  .node.dim { opacity: 0.22; }
  .node.selected text { fill: #58a6ff; font-weight: 700; }
`;

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Baut eine standalone-fähige Kopie des SVG mit fester Größe und ViewBox.
function buildStandaloneSvg(svg, bounds) {
  const clone = svg.cloneNode(true);
  const pad = 24;
  const { minX, minY, maxX, maxY } = bounds;
  const w = Math.min(MAX_DIM, Math.ceil(maxX - minX + pad * 2));
  const h = Math.min(MAX_DIM, Math.ceil(maxY - minY + pad * 2));

  clone.setAttribute('xmlns', NS);
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
  clone.querySelector('.viewport').setAttribute('transform', `translate(${pad - minX} ${pad - minY})`);

  const style = document.createElementNS(NS, 'style');
  style.textContent = EXPORT_CSS;
  clone.insertBefore(style, clone.firstChild);

  const bg = document.createElementNS(NS, 'rect');
  bg.setAttribute('width', '100%');
  bg.setAttribute('height', '100%');
  bg.setAttribute('fill', BG);
  clone.insertBefore(bg, clone.firstChild.nextSibling);

  return { clone, w, h };
}

/** Exportiert die aktuelle Ansicht als SVG-Datei. */
export function exportSvgFile(svg, bounds, repoName) {
  const { clone } = buildStandaloneSvg(svg, bounds);
  const text = new XMLSerializer().serializeToString(clone);
  download(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }), `${repoName || 'codeatlas'}-mindmap.svg`);
}

/** Exportiert die aktuelle Ansicht als PNG-Datei (2x Auflösung). */
export async function exportPngFile(svg, bounds, repoName) {
  const { clone, w, h } = buildStandaloneSvg(svg, bounds);
  const text = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('SVG konnte nicht gerendert werden.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(MAX_DIM, w * SCALE_PNG);
    canvas.height = Math.min(MAX_DIM, h * SCALE_PNG);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG konnte nicht erzeugt werden.');
    download(blob, `${repoName || 'codeatlas'}-mindmap.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
