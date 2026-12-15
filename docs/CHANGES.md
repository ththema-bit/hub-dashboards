# UI Changes Log

## 2026-12-14 · PC-Telemetrie (`/pc`, `/lab`, `/`)

Neue Hardware-Telemetrie für die Windows-Workstation auf Basis von `windows_exporter` (:9182) und `OhmGraphite` / LibreHardwareMonitor (:4445) über Prometheus. Details in [`PC-TELEMETRY.md`](PC-TELEMETRY.md).
- **Neu:** `src/lib/pcTelemetry.js`, `GET /api/pc` (10 s Cache, Offline-Zustand „PC aus, zuletzt gesehen vor …“ über `max_over_time`), `GET /api/pc/history?range=1h|6h|24h|7d` (15 s Cache)
- **Neu:** Seite `/pc` in `SystemSubnav` neben Lab mit Kopfzeile (Status, Uptime, Gesamtleistung CPU+GPU), 6 Kacheln (CPU inkl. einklappbarer Kerne-Ansicht, GPU, RAM inkl. DIMM-Temps, Speicher inkl. SSD-Temp/Life + Windows-Laufwerke, aktive Netzwerkadapter, Lüfter > 0 RPM), Verlaufs-Charts (`1h`/`6h`/`24h`/`7d`) und Auto-Refresh alle 10 s bei sichtbarem Tab
- **Geändert:** `/lab` PC-Karte zeigt CPU-Temp, GPU-Last/Temp, Gesamt-Watt und verlinkt auf `/pc`; Startseite (`/`) zeigt kompakte PC-Zeile nur wenn der PC online ist; `/docs` ergänzt den Abschnitt „PC-Telemetrie“; `config/site.example.json` erhält den Block `pc` (`name`, `promHost`, `thresholds`)

## 2026-12-14 · Kontextmenü: Rechtsklick, lange drücken oder ⋯

Projekte und Todos ließen sich am Handy kaum bearbeiten, ein Kontextmenü fehlte. Jetzt hat jeder Eintrag mit Aktionen ein Menü
(Rechtsklick, Long-Press 0,7 s oder ⋯-Button), Details in [`CONTEXT-MENU.md`](CONTEXT-MENU.md).
- **Neu:** `src/components/ItemMenu.js` (`ItemMenu`, `ItemMenuButton`, Helfer `copyText`, `dueShortcuts`) auf Basis von
  `@radix-ui/react-context-menu` und `@radix-ui/react-dropdown-menu`; Styles `lx-menu*` in `globals.css`
- **Neu:** Todo-Titel und -Beschreibung bearbeiten (Menü „Bearbeiten“ oder Knopf im aufgeklappten Todo; API konnte das schon)
- **Geändert:** `/projects` (Projekt-Karte: ⋯ ersetzt den Stift; Todo-Zeile: ⋯ ersetzt den Pfeil), `/` (offene Todos, Termine),
  `/goals` (⋯ ersetzt den Stift), `/calendar` (Termine), `/widget` (Todos)
- **Tracking:** neue Bereiche `projects-menu`, `projects-todo-menu`, `home-todo-menu`, `goals-menu`

## 2026-12-13 · Kanban-Kachel zeigt Vibe Kanban

Die Kanban-Kachel auf `/`, `/ai` und `/server` zeigt jetzt Vibe Kanban statt des Agent-Kanbans aus `/api/ops` (`ops.kanban` wird ignoriert).
- **Neu:** `src/app/api/vk/route.js` (Proxy auf `${HUB_BASE}/vk.json`, 30 s Cache, `stale` nach 5 min, nur bekannte Felder)
- **Geändert:** `KanbanTile` in `src/components/OpsPanels.js` (Zahlen To do / In progress / In review / Done, Liste "Wartet auf dich",
  laufende Agents, auf `/ai` und `/server` zusätzlich "Erledigt (24 h)", Link "Board öffnen"), Config-Block `kanban`
  (`name`, `url`, `file`, `needsInputLabel`), `ops.kanbanNeedsInputLabel` entfällt, Track-ID `kanban-board-open` statt `server-kanban-link`.

## 2026-11-22 · Hub: Start-/Neustart-Knöpfe pro Dienst (cockpit-svc, Claude Code)

Anlass: Dienste sollen bei Bedarf direkt aus dem Hub gestartet oder neu gestartet werden können. Jetzt hat jede Hub-Kachel, deren host:port in der
Allowlist steht, einen kleinen Knopf: rot/aus = **Starten** (Power-Icon), grün = Neustart-Icon mit Doppeltipp
(erster Tipp zeigt 3 s "Nochmal tippen", kein confirm()). Ergebnis erscheint kurz auf der Kachel, Hub lädt nach 6 s und 20 s neu.

Muster wie GPU-2-Knopf: Container schreibt nur Anfrage-Dateien, ausgeführt wird auf dem Host.
- **Neu:** `src/app/api/svc/route.js` (POST {key, action} schreibt `data/svc-req/<id>.json`, GET ?id= liefert Ergebnis),
  `src/lib/svc-file.js` (Pfade, Allowlist lesen, host:port aus URL)
- **Geändert:** `src/app/api/hub/route.js` (jede Kachel bekommt `ctl: {key, actions}` oder null),
  `src/app/hub/page.js` (Komponente `SvcCtl`), `src/app/globals.css` (Abschnitt unter "Hub-Kacheln": `.svc-ctl`, `.svc-msg`)
- **Host:** `cockpit-svc.py`, Allowlist `cockpit-services.json` (root),
  `/etc/systemd/system/cockpit-svc.{path,service}`
- Sperren: nur start/restart, 1 Aktion pro Dienst alle 15 s, Anfragen älter als 2 min verworfen.

## 2026-10-11 — UI Refinement

### New Dependencies
- `recharts` — Charts for Aion Market & Server Stats

### New Components (`src/components/`)
- **Skeletons.js** — SkeletonCard, SkeletonRow, SkeletonGrid, SkeletonHeader, SkeletonSearch, SkeletonFilters
- **States.js** — EmptyState, ErrorState (reusable across all pages)
- **SearchBar.js** — Debounced search input with clear button
- **AionCharts.js** — SignalBarChart, TrendChart, VolumeChart (Recharts)
- **ServerCharts.js** — GpuChart, ServiceOverviewChart (Recharts)

### Enhanced `globals.css`
- Refined dark theme with better color tokens (darker bg, better contrast)
- Added CSS variables for all design tokens
- Animation keyframes: fadeIn, fadeInUp, slideInRight, slideInLeft, scaleIn, shimmer, skeleton-pulse
- Utility classes: `.card`, `.card-accent`, `.btn-primary`, `.btn-secondary`, `.input`, `.badge-*`, `.progress-bar`, `.empty-state`, `.error-state`, `.skeleton-*`
- Staggered children animations
- Touch-friendly tap targets (min 44px on mobile)
- Responsive table styles
- Glass effect for overlays
- Better scrollbar styling

### Enhanced `layout.js`
- Active nav state highlighting (purple accent)
- Backdrop blur on desktop header and mobile nav
- Improved mobile bottom nav with 5 main items + 2 secondary items
- Page transition animation (fadeInUp)
- Better safe area handling for mobile

### Page Improvements

#### Home (`/`)
- Skeleton loading state with grid + list skeletons
- Error state with retry button
- Recent todos loaded in parallel with overview
- Refresh button
- Staggered card animations
- Better stat cards with hover glow effect

#### Todos (`/todos`)
- SearchBar with debounced search
- Filter pills with active state
- Empty state with CTA
- Error state with retry
- Delete button per todo
- Improved form with close button
- Better badge styling for priority/status
- Skeleton loading state

#### Projects (`/projects`)
- SearchBar with client-side search
- Filter pills by status
- Empty state with CTA
- Error state with retry
- Delete button per project
- Improved form with close button
- Progress bar with color coding (green/purple/gray)
- Skeleton loading state

#### Logs (`/logs`)
- SearchBar with Enter-key search
- Filter pills by source (manual/openclaw/system)
- Empty state
- Error state with retry
- Delete button per log
- Improved form with close button
- Tag display
- Skeleton loading state

#### Aion (`/aion`)
- Summary stats bar (Buy/Sell/Hold/None counts)
- Charts toggle (SignalBarChart, TrendChart, VolumeChart)
- SearchBar with Enter-key search
- Filter pills by signal type
- Empty state with Sync CTA
- Error state with retry
- Skeleton loading state with chart placeholders
- Better item cards with badge styling

#### Server (`/server`)
- Summary stats bar (Online/Offline/Degraded/Total)
- Charts toggle (GpuChart, ServiceOverviewChart)
- GPU stats with mini cards (Temp/VRAM/Util) + progress bar
- Service details with key-value pairs
- Empty state with Check CTA
- Error state with retry
- Skeleton loading state

#### Reminders (`/reminders`)
- Improved form with close button
- Overdue section with red accent
- Upcoming section with badges
- Empty state with CTA
- Error state with retry
- Skeleton loading state

### Design System
- Consistent card styling across all pages
- Consistent button styling (primary/secondary)
- Consistent input styling with focus glow
- Consistent badge system (success/warning/danger/info/muted/accent)
- Consistent empty/error states
- Consistent skeleton loading patterns
- Better color contrast (darker backgrounds, lighter text)
- Smooth transitions on all interactive elements