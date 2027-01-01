# CodeAtlas

CodeAtlas visualisiert **jedes öffentliche GitHub-Repository als interaktive Mindmap / Baumstruktur** – komplett **regelbasiert und deterministisch, ohne jegliche KI oder LLM-APIs**. Die App läuft als reine Single-Page-App im Browser und ruft die öffentliche GitHub-API direkt aus dem Frontend auf (kein Backend nötig).

## Features

- **Zwei Modi:** GitHub-Repositories **und** normale Webseiten.
  - **GitHub-Modus:** URL (z. B. `https://github.com/vitejs/vite`), `git@github.com:user/repo.git` oder `user/repo` → Baum über `GET /repos/{owner}/{repo}/git/trees/HEAD?recursive=1`.
  - **Website-Modus:** beliebige URL (z. B. `https://nodejs.org`) → Seitenstruktur **deterministisch aus `robots.txt` / `sitemap.xml`**. Das Sitemap-Parsing ist tolerant (Regex statt striktem XML: BOM/Leerzeichen, kaputte Entities, relative `<loc>` und HTML-Sitemaps via Link-Fallback werden verkraftet). **CORS-Fallback:** Sendet der Server keine CORS-Header, wird der Abruf automatisch über öffentliche Reader-Proxys versucht (Direkt → `api.allorigins.win` → `corsproxy.io` → `r.jina.ai`, jeweils mit 15 s Timeout). *Datenschutz-Hinweis:* Beim Proxy-Fallback wird die abgerufene URL an den jeweiligen externen Dienst übertragen.
- **Mindmap:** Wurzel = Repo/Host, Äste = Ordner, Blätter = Dateien/Seiten. Klick klappt Ordner ein/aus.
- **Farbcodierung** der Dateien nach Sprache mit den GitHub-Linguist-Farben (`.js` gelb, `.py` blau, `.md`, `.json` …).
- **Größenkodierung:** Ordner-Dreieck und Datei-Punkte wachsen logarithmisch mit (aggregierter) Größe – große Brocken sind sofort sichtbar.
- **Fokus-Modus:** Doppelklick auf einen Ordner (oder Taste `f` auf ausgewähltem Ordner) zeigt nur dessen Teilbaum als neue Wurzel; Klick auf den Repo-Namen in der Breadcrumb oder `Esc` kehrt zurück.
- **Metadaten:** Dateigröße neben jeder Datei; Ordner zeigen aggregierte Größe + Anzahl Dateien.
- **Zoom & Pan:** Mausrad-Zoom, Drag zum Verschieben; auf Touch-Geräten Tippen zum Aufklappen und Pinch zum Zoomen.
- **Suche/Filter:** hebt passende Dateien/Ordner hervor und klappt deren Elternordner automatisch auf; **Enter** springt zyklisch zum nächsten Treffer.
- **Große Repos:** ab ~150 Dateien startet die Ansicht mit eingeklappten Unterordnern; **Minimap** (unten rechts) zeigt den Gesamtbaum mit Viewport-Rechteck – Klick/Drag springt direkt zur Stelle; **„Alle auf“ / „Alle zu“** in der Toolbar; **Breadcrumb** oben zeigt den Pfad des ausgewählten Knotens und erlaubt Zurückspringen per Klick.
- **Seitenpanel:** Klick auf eine Datei/Seite zeigt Pfad, URL (Web-Modus), Größe, Sprache, Zeilenzahl und – bei Text – die ersten ~30 Zeilen.
- **Sprach-Statistikbalken** über `GET /repos/{owner}/{repo}/languages` – **klickbar**: hebt nur Dateien der gewählten Sprache in der Mindmap hervor.
- **Zeilen-Schätzung** in der Toolbar (≈ Zeilen aller Textdateien); exakte Zeilenzahl je Datei in der Vorschau.
- **Sortierung** nach Name oder Größe (Toolbar).
- **Verlauf** zuletzt geöffneter Repos als Autovervollständigung im Eingabefeld (localStorage).
- **Deep-Links:** `#github.com/user/repo@src/main.js` (Repo) bzw. `#nodejs.org/en/about@en/docs/... (Web) – „Link kopieren“ hängt die ausgewählte Datei/Seite an.
- **PWA:** installierbar auf dem Homescreen (Manifest + Service Worker, App-Shell offline verfügbar).
- **Vorschau für alle Textdateien** (erste 30 Zeilen, ≤ 256 kB), nicht nur README.
- **Teilbare Links:** „Link kopieren“ kodiert das Repo im Hash, z. B. `#github.com/user/repo` – beim Öffnen wird die Mindmap automatisch geladen.
- **Optionaler GitHub-Token:** Über „🔑 Token“ kann ein Personal Access Token hinterlegt werden (nur lokal in `localStorage`). Damit gelten 5.000 statt 60 API-Anfragen pro Stunde.
- **Export:** Die aktuelle Ansicht lässt sich als **SVG** oder **PNG** (2× Auflösung) herunterladen.
- **Tastatur-Navigation:** `↑`/`↓` zwischen sichtbaren Knoten wechseln, `→` Ordner aufklappen / zum ersten Kind springen, `←` einklappen / zum Elternordner, `Enter` Knoten aktivieren (Ordner toggeln / Datei öffnen; in der Suche: nächster Treffer), `f` Fokus-Modus auf ausgewähltem Ordner, `+`/`-` zoomen, `Esc` Fokus verlassen / Panel schließen / Suche zurücksetzen.
- **Fehlerbehandlung:** freundliche Meldungen bei „Repo nicht gefunden (404)“, Rate-Limit (403 mit Reset-Zeit), ungültigem Token (401) und privaten Repos.
- **Ladezustand** während des Abrufs; Ergebnisse werden 5 Minuten im Speicher gecacht.
- **Responsiv:** Mobile-First-CSS; auf kleinen Bildschirmen wird das Seitenpanel zum Bottom Sheet.

## Tech-Stack

- Vanilla HTML/CSS/JS + [Vite](https://vitejs.dev) als Dev-Server/Build-Tool
- Eigenes leichtgewichtiges SVG-Rendering für den Baum (kein D3, keine weiteren Abhängigkeiten)
- Dunkles, modernes UI

## Setup & Start

```bash
npm install
npm run dev
```

Die App ist dann unter der angezeigten Adresse erreichbar (Standard: <http://localhost:5173>).

Weitere Kommandos:

```bash
npm run build     # Produktions-Build nach dist/
npm run preview   # Build lokal testen
npm test          # Unit-Tests der Kernlogik (node --test, ohne Browser)
npm run icons     # PWA-Icons neu generieren (public/icon-*.png)
```

**CI:** `.github/workflows/ci.yml` führt bei jedem Push/PR `npm ci`, `npm test` und `npm run build` aus. **Pages:** `.github/workflows/deploy.yml` deployt `dist/` nach GitHub Pages.

## Am Handy testen (wichtig: nicht localhost!)

`localhost` am Handy meint das Handy selbst – deshalb **nicht** `http://localhost:5173` am Smartphone öffnen. Stattdessen:

1. Dev-Server starten: `npm install && npm run dev` – dank `host: true` in `vite.config.js` lauscht Vite automatisch im lokalen Netz (Port 5173).
2. IP des Entwicklungsrechners ermitteln, z. B. `ipconfig` (Windows) oder `ifconfig` / `ip addr` (Mac/Linux).
3. Am Handy im **gleichen WLAN** öffnen: `http://<IP-des-Rechners>:5173` (z. B. `http://192.168.1.23:5173`).
4. Im mobilen Browser **Hard-Reload** (Cache leeren), damit das aktuelle JS-Bundle geladen wird.

Alternative ohne Dev-Server: `npm run build && npm run preview` → am Handy `http://<IP>:4173`.

**Öffentliche URL:** Der Workflow `.github/workflows/deploy.yml` deployt jeden Push auf `main` nach GitHub Pages. Dafür in den Repo-Einstellungen unter *Settings → Pages → Build and deployment → Source* auf **„GitHub Actions“** stellen. Danach ist die App erreichbar unter: <https://FleXIT01.github.io/CodeAtlas/>

## Projektstruktur

```
index.html          # App-Shell (Header, Bühne, Panel, Overlays)
src/
  main.js           # Wiring: Eingabe, Cache, Hash-Links, Sprachbalken, Events
  api.js            # GitHub-API-Zugriff + freundliche Fehlermeldungen
  tree.js           # Flacher API-Baum -> verschachtelte Struktur + Aggregation
  mindmap.js        # SVG-Mindmap: Layout, Zoom/Pan/Pinch, Kollaps, Suche
  panel.js          # Seitenpanel / Bottom Sheet mit Datei-Details + README-Vorschau
  linguist.js       # Linguist-Farben + regelbasierte Spracherkennung
  format.js         # Byte-Formatierung, HTML-Escaping
  export.js         # SVG/PNG-Export der Mindmap
  styles.css        # Dark UI, Mobile-First, Bottom Sheet < 768 px
public/             # PWA-Manifest, Service Worker, Icons
scripts/make-icons.mjs  # generiert die PWA-Icons (npm run icons)
test/               # Unit-Tests (npm test)
```

## Mobile Bedienung

- **Tippen** klappt Ordner auf/zu bzw. öffnet Datei-Details (Bottom Sheet); der Griff oben am Sheet oder Tippen außerhalb schließt es wieder (Swipe nach unten ebenfalls).
- **Pinch** zoomt, **Ziehen** verschiebt die Karte.
- **PWA installieren:** Im mobilen Browser das Menü öffnen → **„Zum Homescreen hinzufügen“** (iOS Safari: Teilen → „Zum Home-Bildschirm“). Danach startet CodeAtlas wie eine native App im Vollbild – die App-Shell ist offline verfügbar.
- **Hard-Reload** nach Updates machen (Cache leeren), sonst sieht man ggf. eine alte Version.

## Hinweise

- Ohne GitHub-Token gelten **60 API-Anfragen pro Stunde und IP** (mit Token 5.000/h). Bei Überschreitung zeigt die App den Reset-Zeitpunkt an.
- Sehr große Repos liefert GitHub ggf. gekürzt (`truncated: true`) – darauf weist ein Banner hin.
- Private Repos sind ohne Token nicht erreichbar und erzeugen eine entsprechende Fehlermeldung.
