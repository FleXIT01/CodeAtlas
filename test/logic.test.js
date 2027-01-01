// Unit-Tests für die regelbasierte Kernlogik (node --test, ohne Browser/DOM).
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseRepoInput, parseLocationHash, parseWebTarget, parseSitemapText, WEB_PROXIES, AppError } from '../src/api.js';
import { buildTree, buildWebTree, countFiles } from '../src/tree.js';
import { languageOfFile, colorOfFile, isTextFile } from '../src/linguist.js';
import { formatBytes, escapeHtml, estimateLines } from '../src/format.js';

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

test('parseLocationHash parst Repo- und Web-Hashes', () => {
  assert.deepEqual(parseLocationHash('#github.com/vitejs/vite'), {
    kind: 'repo',
    ownerRepo: 'vitejs/vite',
    path: null,
  });
  assert.deepEqual(parseLocationHash('#github.com/vitejs/vite@src/main.js'), {
    kind: 'repo',
    ownerRepo: 'vitejs/vite',
    path: 'src/main.js',
  });
  assert.deepEqual(parseLocationHash('#nodejs.org/en/about'), {
    kind: 'web',
    target: 'nodejs.org/en/about',
  });
  assert.equal(parseLocationHash('#etwas-anderes?x'), null);
  assert.equal(parseLocationHash(''), null);
});

test('parseWebTarget akzeptiert Hosts mit/ ohne Schema und lehnt Ungültiges ab', () => {
  assert.equal(parseWebTarget('nodejs.org').href, 'https://nodejs.org/');
  assert.equal(parseWebTarget('https://example.com/docs/').href, 'https://example.com/docs');
  assert.throws(() => parseWebTarget(''), AppError);
  assert.throws(() => parseWebTarget('kein host'), AppError);
  assert.throws(() => parseWebTarget('ftp://example.com'), AppError);
});

test('buildWebTree baut aus Seiten-URLs einen Pfadbaum', () => {
  const root = buildWebTree('example.com', [
    'https://example.com/',
    'https://example.com/docs/guide.html',
    'https://example.com/docs/api.html',
    'https://example.com/about',
    'https://other.com/extern', // Fremd-Origin wird vom Aufrufer gefiltert; hier ignorieren wir nicht
  ]);
  assert.equal(root.name, 'example.com');
  const docs = root.children.find((c) => c.name === 'docs');
  assert.equal(docs.fileCount, 2);
  assert.equal(docs.children[0].size, null); // Webseiten haben keine Dateigröße
});

test('isTextFile erkennt Text- und Binärdateien', () => {
  assert.equal(isTextFile('main.py'), true);
  assert.equal(isTextFile('notes.txt'), true);
  assert.equal(isTextFile('data.csv'), true);
  assert.equal(isTextFile('logo.png'), false);
  assert.equal(isTextFile('archive.zip'), false);
});

test('parseSitemapText parst gültiges urlset-XML', () => {
  const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>https://example.com/</loc></url>
    <url><loc>https://example.com/docs/a</loc></url>
  </urlset>`;
  const r = parseSitemapText(xml);
  assert.deepEqual(r.sitemaps, []);
  assert.deepEqual(r.urls, ['https://example.com/', 'https://example.com/docs/a']);
});

test('parseSitemapText ist tolerant bei kaputtem XML (BOM, Leerzeichen, unescaped &)', () => {
  const broken = '﻿\n  <?xml version="1.0"?><urlset><url><loc>https://example.com/a?x=1&y=2</loc></url></urlset>';
  const r = parseSitemapText(broken);
  assert.deepEqual(r.urls, ['https://example.com/a?x=1&y=2']);
});

test('parseSitemapText erkennt Sitemap-Index und liest Kind-Sitemaps', () => {
  const xml = `<sitemapindex><sitemap><loc>https://example.com/sitemap-1.xml</loc></sitemap>
    <sitemap><loc>/sitemap-2.xml</loc></sitemap></sitemapindex>`;
  const r = parseSitemapText(xml);
  assert.deepEqual(r.sitemaps, ['https://example.com/sitemap-1.xml', '/sitemap-2.xml']);
  assert.deepEqual(r.urls, []);
});

test('parseSitemapText: HTML-Fallback liest href-Links (HTML-Sitemap/Soft-404)', () => {
  const html = '<html><body><a href="/docs">Docs</a><a href="https://other.com/x">ext</a></body></html>';
  const r = parseSitemapText(html);
  assert.deepEqual(r.urls, ['/docs', 'https://other.com/x']);
  assert.deepEqual(parseSitemapText('garbage ohne alles').urls, []);
});

test('WEB_PROXIES: Fallback-Kette baut Proxy-URLs korrekt', () => {
  assert.equal(WEB_PROXIES.length >= 2, true);
  assert.equal(
    WEB_PROXIES[0]('https://example.com/sitemap.xml'),
    'https://api.allorigins.win/raw?url=https%3A%2F%2Fexample.com%2Fsitemap.xml',
  );
  assert.match(WEB_PROXIES[1]('https://example.com/'), /^https:\/\/corsproxy\.io\/\?url=/);
  assert.match(WEB_PROXIES[WEB_PROXIES.length - 1]('https://example.com/'), /^https:\/\/r\.jina\.ai\//);
});

test('estimateLines skaliert mit k-Suffix', () => {
  assert.equal(estimateLines(0), '0');
  assert.equal(estimateLines(45), '1');
  assert.equal(estimateLines(45000), '1,0k');
});
