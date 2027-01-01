// GitHub-Linguist-Farben und regelbasierte Sprach-Erkennung anhand von
// Dateiendung / Dateiname – komplett ohne KI.

export const LINGUIST_COLORS = {
  JavaScript: '#f1e05a',
  TypeScript: '#3178c6',
  Python: '#3572A5',
  Java: '#b07219',
  'C++': '#f34b7d',
  C: '#9c9c9c',
  'C#': '#178600',
  Go: '#00ADD8',
  Rust: '#dea584',
  Ruby: '#701516',
  PHP: '#4F5D95',
  Swift: '#F05138',
  Kotlin: '#A97BFF',
  Scala: '#c22d40',
  HTML: '#e34c26',
  CSS: '#563d7c',
  SCSS: '#c6538c',
  Sass: '#a53b70',
  Less: '#1d365d',
  Vue: '#41b883',
  Svelte: '#ff3e00',
  Astro: '#ff5a03',
  Shell: '#89e051',
  PowerShell: '#012456',
  Batchfile: '#C1F12E',
  Dockerfile: '#384d54',
  Markdown: '#6ea8fe',
  JSON: '#cbcb41',
  YAML: '#cb171e',
  TOML: '#9c4221',
  XML: '#0060ac',
  SQL: '#e38c00',
  GraphQL: '#e10098',
  'Jupyter Notebook': '#DA5B0B',
  R: '#198CE7',
  Dart: '#00B4AB',
  Lua: '#8a8aff',
  Perl: '#0298c3',
  Haskell: '#5e5086',
  Elixir: '#6e4a7e',
  Erlang: '#B83998',
  Clojure: '#db5855',
  Julia: '#a270ba',
  'Objective-C': '#438eff',
  Assembly: '#6E4C13',
  Makefile: '#427819',
  CMake: '#DA3434',
};

const EXT_TO_LANG = {
  js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript',
  ts: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript', tsx: 'TypeScript',
  py: 'Python', pyw: 'Python',
  java: 'Java',
  c: 'C', h: 'C',
  cpp: 'C++', cc: 'C++', cxx: 'C++', hpp: 'C++', hh: 'C++',
  cs: 'C#',
  go: 'Go',
  rs: 'Rust',
  rb: 'Ruby',
  php: 'PHP',
  swift: 'Swift',
  kt: 'Kotlin', kts: 'Kotlin',
  scala: 'Scala', sc: 'Scala',
  html: 'HTML', htm: 'HTML',
  css: 'CSS', scss: 'SCSS', sass: 'Sass', less: 'Less',
  vue: 'Vue', svelte: 'Svelte', astro: 'Astro',
  sh: 'Shell', bash: 'Shell', zsh: 'Shell', fish: 'Shell',
  ps1: 'PowerShell', psm1: 'PowerShell',
  bat: 'Batchfile', cmd: 'Batchfile',
  json: 'JSON', jsonc: 'JSON', json5: 'JSON',
  yml: 'YAML', yaml: 'YAML',
  toml: 'TOML',
  xml: 'XML', svg: 'XML',
  md: 'Markdown', markdown: 'Markdown', mdx: 'Markdown',
  sql: 'SQL',
  graphql: 'GraphQL', gql: 'GraphQL',
  ipynb: 'Jupyter Notebook',
  r: 'R', rmd: 'R',
  dart: 'Dart',
  lua: 'Lua',
  pl: 'Perl', pm: 'Perl',
  hs: 'Haskell',
  ex: 'Elixir', exs: 'Elixir',
  erl: 'Erlang',
  clj: 'Clojure', cljs: 'Clojure',
  jl: 'Julia',
  m: 'Objective-C', mm: 'Objective-C',
  asm: 'Assembly', s: 'Assembly',
  mk: 'Makefile',
  cmake: 'CMake',
  dockerfile: 'Dockerfile',
};

// Bekannte Dateinamen ohne Endung.
const FILENAME_TO_LANG = {
  dockerfile: 'Dockerfile',
  makefile: 'Makefile',
  'cmakelists.txt': 'CMake',
  'vagrantfile': 'Ruby',
  'gemfile': 'Ruby',
  'rakefile': 'Ruby',
  'go.mod': 'Go',
  'go.sum': 'Go',
};

/** Ermittelt die Sprache einer Datei anhand ihres Namens (deterministisch). */
export function languageOfFile(name) {
  const lower = String(name).toLowerCase();
  if (FILENAME_TO_LANG[lower]) return FILENAME_TO_LANG[lower];
  if (/^readme(\.[a-z0-9]+)?$/.test(lower)) return 'Markdown';
  const dot = lower.lastIndexOf('.');
  if (dot <= 0 || dot === lower.length - 1) return null;
  return EXT_TO_LANG[lower.slice(dot + 1)] || null;
}

/** Liefert die Linguist-Farbe einer Datei (Fallback: neutral grau). */
export function colorOfFile(name) {
  const lang = languageOfFile(name);
  return (lang && LINGUIST_COLORS[lang]) || '#8b949e';
}

/** Farbe für ein Sprach-Key aus /languages (Fallback: grau). */
export function colorOfLanguage(lang) {
  return LINGUIST_COLORS[lang] || '#8b949e';
}

// Endungen, die nicht über die Sprachliste abgedeckt sind, aber Text sind.
const TEXT_EXTRA = new Set(['txt', 'log', 'csv', 'ini', 'cfg', 'conf', 'env', 'patch', 'diff', 'properties', 'editorconfig', 'gitignore', 'npmrc']);

/** Deterministisch erkennen, ob eine Datei wahrscheinlich Text ist (für die Vorschau). */
export function isTextFile(name) {
  if (languageOfFile(name)) return true;
  const lower = String(name).toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot <= 0) return false;
  return TEXT_EXTRA.has(lower.slice(dot + 1));
}
