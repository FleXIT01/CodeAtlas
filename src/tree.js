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
      size: item.type === 'blob' ? item.size || 0 : 0,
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
