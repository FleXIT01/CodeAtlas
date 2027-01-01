// Baut aus der flachen Liste der GitHub-Tree-API eine verschachtelte Baumstruktur
// und aggregiert pro Ordner Dateianzahl und Gesamtgröße.

export function buildTree(treeItems) {
  const root = {
    name: '',
    path: '',
    type: 'tree',
    size: 0,
    children: [],
    parent: null,
  };
  const byPath = new Map([['', root]]);

  for (const item of treeItems) {
    if (item.type !== 'tree' && item.type !== 'blob') continue;
    const parts = item.path.split('/');
    const name = parts[parts.length - 1];
    const parentPath = parts.slice(0, -1).join('/');

    const node = {
      name,
      path: item.path,
      type: item.type, // 'tree' = Ordner, 'blob' = Datei
      size: item.type === 'blob' ? (item.size ?? null) : 0, // null = unbekannt (Webseiten)
      children: item.type === 'tree' ? [] : undefined,
      parent: null,
    };

    const parent = byPath.get(parentPath) || root;
    node.parent = parent;
    parent.children.push(node);
    byPath.set(item.path, node);
  }

  sortRecursive(root);
  aggregate(root);
  return root;
}

// Ordner zuerst, dann Dateien – jeweils alphabetisch.
function sortRecursive(node) {
  if (!node.children) return;
  node.children.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'tree' ? -1 : 1;
    return a.name.localeCompare(b.name, 'de');
  });
  for (const child of node.children) sortRecursive(child);
}

// Aggregiert rekursiv: fileCount und totalSize eines Ordners = Summe seiner Kinder.
function aggregate(node) {
  if (node.type === 'blob') {
    node.fileCount = 1;
    node.totalSize = node.size;
    return;
  }
  let count = 0;
  let size = 0;
  for (const child of node.children) {
    aggregate(child);
    count += child.fileCount;
    size += child.totalSize;
  }
  node.fileCount = count;
  node.totalSize = size;
}

/** Zählt alle Dateien im Baum (für Performance-Entscheidungen). */
export function countFiles(node) {
  return node.fileCount || 0;
}

/**
 * Baut aus einer Liste von Seiten-URLs einer Website einen Baum:
 * Host = Wurzel, Pfad-Segmente = Ordner, Seite = Blatt (Größe unbekannt -> null).
 */
export function buildWebTree(host, pageUrls) {
  const items = [];
  const dirs = new Set();
  const filePaths = new Set();
  for (const p of pageUrls) {
    let path;
    try {
      path = decodeURIComponent(new URL(p).pathname).replace(/^\/+|\/+$/g, '');
    } catch {
      continue;
    }
    if (!path) path = '(Startseite)';
    filePaths.add(path);
    items.push({ path, type: 'blob', size: null });
    // Implizite Zwischenordner (im GitHub-Tree wären sie explizite Einträge).
    const segs = path.split('/');
    for (let i = 1; i < segs.length; i += 1) dirs.add(segs.slice(0, i).join('/'));
  }
  for (const d of dirs) {
    if (!filePaths.has(d)) items.unshift({ path: d, type: 'tree' }); // Ordner zuerst: buildTree erwartet Parents vor Kindern
  }
  const root = buildTree(items);
  root.name = host;
  return root;
}
