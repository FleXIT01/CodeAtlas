// Unit-Tests für die regelbasierte Kernlogik (node --test, ohne Browser/DOM).
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseRepoInput, AppError } from '../src/api.js';
import { buildTree, countFiles } from '../src/tree.js';
import { languageOfFile, colorOfFile } from '../src/linguist.js';
import { formatBytes, escapeHtml } from '../src/format.js';

test('parseRepoInput akzeptiert URL, git@-URL und Kurzform', () => {
  assert.deepEqual(parseRepoInput('https://github.com/vitejs/vite'), { owner: 'vitejs', repo: 'vite' });
  assert.deepEqual(parseRepoInput('https://github.com/FleXIT01/CodeAtlas.git'), {
    owner: 'FleXIT01',
    repo: 'CodeAtlas',
  });
  assert.deepEqual(parseRepoInput('git@github.com:user/repo.git'), { owner: 'user', repo: 'repo' });
  assert.deepEqual(parseRepoInput('user/repo/'), { owner: 'user', repo: 'repo' });
});

test('parseRepoInput lehnt ungültige Eingaben mit AppError ab', () => {
  assert.throws(() => parseRepoInput(''), AppError);
  assert.throws(() => parseRepoInput('nur-ein-wort'), AppError);
  assert.throws(() => parseRepoInput('https://example.com/a/b'), AppError);
});

test('buildTree baut verschachtelte Struktur mit Aggregation', () => {
  const root = buildTree([
    { path: 'src', type: 'tree' },
    { path: 'src/a.js', type: 'blob', size: 1000 },
    { path: 'src/b.py', type: 'blob', size: 500 },
    { path: 'README.md', type: 'blob', size: 200 },
  ]);
  assert.equal(countFiles(root), 3);
  assert.equal(root.totalSize, 1700);
  const src = root.children.find((c) => c.name === 'src');
  assert.equal(src.fileCount, 2);
  assert.equal(src.totalSize, 1500);
  // Sortierung: Ordner zuerst, dann Dateien
  assert.deepEqual(root.children.map((c) => c.name), ['src', 'README.md']);
});

test('languageOfFile erkennt Endungen und Spezial-Dateinamen', () => {
  assert.equal(languageOfFile('app.TS'), 'TypeScript');
  assert.equal(languageOfFile('x.py'), 'Python');
  assert.equal(languageOfFile('Dockerfile'), 'Dockerfile');
  assert.equal(languageOfFile('README'), 'Markdown');
  assert.equal(languageOfFile('LICENSE'), null);
  assert.equal(colorOfFile('x.py'), '#3572A5');
  assert.match(colorOfFile('unbekannt.xyz'), /^#[0-9a-f]{6}$/i);
});

test('formatBytes formatiert menschenlesbar (deutsche Dezimalstellen)', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(999), '999 B');
  assert.equal(formatBytes(1536), '1,5 kB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5 MB');
});

test('escapeHtml escaped HTML-Sonderzeichen', () => {
  assert.equal(escapeHtml('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
});
