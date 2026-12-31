# CodeAtlas

CodeAtlas visualisiert **jedes öffentliche GitHub-Repository als interaktive Mindmap / Baumstruktur** – komplett **regelbasiert und deterministisch, ohne jegliche KI oder LLM-APIs**. Die App läuft als reine Single-Page-App im Browser und ruft die öffentliche GitHub-API direkt aus dem Frontend auf (kein Backend nötig).

## Features

- **Eingabe:** GitHub-URL (z. B. `https://github.com/vitejs/vite`), `git@github.com:user/repo.git` oder `user/repo` einfügen → `owner/repo` wird geparst und der Baum über `GET /repos/{owner}/{repo}/git/trees/HEAD?recursive=1` geladen.
- **Mindmap:** Wurzel = Repo-Name, Äste = Ordner, Blätter = Dateien. Klick auf einen Ordner klappt ihn ein/aus.
- **Farbcodierung** der Dateien nach Sprache mit den GitHub-Linguist-Farben (`.js` gelb, `.py` blau, `.md`, `.json` …).
- **Metadaten:** Dateigröße neben jeder Datei; Ordner zeigen aggregierte Größe + Anzahl Dateien.
- **Zoom & Pan:** Mausrad-Zoom, Drag zum Verschieben; auf Touch-Geräten Tippen zum Aufklappen und Pinch zum Zoomen.
- **Suche/Filter:** hebt passende Dateien/Ordner hervor und klappt deren Elternordner automatisch auf.
- **Seitenpanel:** Klick auf eine Datei zeigt Pfad, Größe, Sprache und – falls es die README ist – die ersten ~30 Zeilen.
- **Sprach-Statistikbalken** über `GET /repos/{owner}/{repo}/languages`.
- **Teilbare Links:** „Link kopieren“ kodiert das Repo im Hash, z. B. `#github.com/user/repo` – beim Öffnen wird die Mindmap automatisch geladen.
- **Optionaler GitHub-Token:** Über „🔑 Token“ kann ein Personal Access Token hinterlegt werden (nur lokal in `localStorage`). Damit gelten 5.000 statt 60 API-Anfragen pro Stunde.
- **Export:** Die aktuelle Ansicht lässt sich als **SVG** oder **PNG** (2× Auflösung) herunterladen.
- **Tastatur-Navigation:** `↑`/`↓` zwischen sichtbaren Knoten wechseln, `→` Ordner aufklappen / zum ersten Kind springen, `←` einklappen / zum Elternordner, `Enter` Knoten aktivieren (Ordner toggeln / Datei öffnen), `+`/`-` zoomen, `Esc` schließt Panel und Suche.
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
```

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
```

## Mobile Bedienung

- **Tippen** klappt Ordner auf/zu bzw. öffnet Datei-Details (Bottom Sheet); der Griff oben am Sheet oder Tippen außerhalb schließt es wieder (Swipe nach unten ebenfalls).
- **Pinch** zoomt, **Ziehen** verschiebt die Karte.
- Die App ist als Web-App auf dem Homescreen installierbar (Viewport `viewport-fit=cover`, `theme-color`).

## Hinweise

- Ohne GitHub-Token gelten **60 API-Anfragen pro Stunde und IP** (mit Token 5.000/h). Bei Überschreitung zeigt die App den Reset-Zeitpunkt an.
- Sehr große Repos liefert GitHub ggf. gekürzt (`truncated: true`) – darauf weist ein Banner hin.
- Private Repos sind ohne Token nicht erreichbar und erzeugen eine entsprechende Fehlermeldung.
