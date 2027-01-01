// Kleine Formatierungs-Helfer.

/** Bytes menschenlesbar formatieren, z. B. 1536 → „1,5 kB“. */
export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = -1;
  do {
    value /= 1024;
    i += 1;
  } while (value >= 1024 && i < units.length - 1);
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${String(rounded).replace('.', ',')} ${units[i]}`;
}

// Durchschnittliche Bytes pro Code-Zeile für die repo-weite LOC-Schätzung.
const AVG_BYTES_PER_LINE = 45;

/** Schätzt die Zeilenanzahl aus der Gesamtgröße der Textdateien (deterministisch). */
export function estimateLines(totalTextBytes) {
  const lines = Math.round((totalTextBytes || 0) / AVG_BYTES_PER_LINE);
  if (lines >= 1000) return `${(lines / 1000).toFixed(1).replace('.', ',')}k`;
  return String(lines);
}

/** HTML-sicher escapen für dynamisch erzeugte Panel-Inhalte. */
export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
