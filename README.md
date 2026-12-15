# Homelab Hub

A self-hosted homelab dashboard built with Next.js (App Router) and SQLite. It brings together daily planning, service discovery, Prometheus infrastructure telemetry, AI agent workflows, transcript search, and embedded documentation in a single fast dark-mode interface.

## Features

- **Unified Start Page (`/`)**: Greeting, live service health, today and tomorrow calendar preview, interactive open todos, quick-launch tiles, Docs shortcut, operational panels (cron jobs, Vibe Kanban board, GPU mode switch), compact Prometheus lab summary, GPU VRAM bars, and public endpoint status.
- **Projects & Todos (`/projects`, `/widget`)**: Project list with automatic progress calculation from todos, inline task creation, editing and completion, priority/status filtering, search, and a frameless compact `/widget` mode for desktop sidebars or app windows.
- **Context menus**: Right-click, long-press (touch) or the ⋯ button on projects, todos, goals and events opens the item's actions (status, priority, due date, move, edit, delete with confirmation). See [`docs/CONTEXT-MENU.md`](docs/CONTEXT-MENU.md).
- **Calendar (`/calendar`)**: Read-only CalDAV JSON view (Agenda, Week, and Month views) with per-calendar color toggles and staleness indicators.
- **Transcripts / Heard (`/heard`)**: Full-text search (SQLite FTS5) and daily digest viewer for voice transcripts pushed via HTTP API, plus Markdown export.
- **Reports (`/reports`, `/reports/[id]`)**: Central reader for Markdown agent reports exported to `reports.json` via `HUB_BASE` — source filter chips with counts, title/summary search, unread filter, SQLite read-state tracking (`neu` badge, automatic mark-as-read on open, toggle unread), context menu actions, assistant handoff (`AskButton`), and a compact Home banner when unread reports exist. See [`docs/REPORTS.md`](docs/REPORTS.md).
- **Services Hub (`/hub`)**: Public tunnel/DNS endpoints alongside LAN service groups with live reachability checks, instant keyboard search (`/`), status filters, and optional allowlisted start/restart controls.
- **Lab Monitoring (`/lab`)**: Live metrics and 1h / 24h / 7d history charts powered by Prometheus — Linux nodes, NVIDIA GPUs (utilization, VRAM, temperature, power, fan), OpenWrt routers (multi-WAN throughput, per-subnet traffic, NAT top talkers, DNS/Adblock metrics), and Windows workstations.
- **PC Telemetry (`/pc`)**: Detailed Windows workstation hardware telemetry from `windows_exporter` + `OhmGraphite` (LibreHardwareMonitor) via Prometheus — CPU load/temps/watts/clocks & collapsible per-core bars, GPU load/core/hotspot/VRAM/watts/fans, RAM & DIMM temps, SSD temps/life/free space, active NICs, active fans, threshold warnings, and 1h / 6h / 24h / 7d history charts. See [`docs/PC-TELEMETRY.md`](docs/PC-TELEMETRY.md).
- **AI Control Center (`/ai`)**: Agent cards with quick links to chat, sessions, and cron views, model status badges, Vibe Kanban tile + GPU switcher, web AI tools, and optional desktop URI launchers.
- **Embedded Documentation (`/docs`)**: Full-height iframe view for your MkDocs or Markdown documentation site with search shortcut hints and a one-click external tab button.
- **System Operations (`/server`, `/logs`, `/reminders`, `/usage`)**: Host-collected service checks, storage and backup panels, searchable session logs, reminders, and Hub UI usage analytics with Prometheus metrics exposition (`/api/usage/metrics`).

## Screens

| Route | View | Description |
|---|---|---|
| `/` | Home | Daily overview, calendar preview, open todos, quick links, Docs link, operations, and system status |
| `/projects` | Projects | Projects and todos with auto-progress, filtering, and inline editing |
| `/widget` | Widget | Frameless compact project/todo view (`?compact=1` for project rows only) |
| `/calendar` | Calendar | Agenda, week, and month views from a CalDAV JSON export |
| `/heard` | Transcripts | Daily transcripts, summaries, FTS5 full-text search, and Markdown export |
| `/reports` | Reports | Agent Markdown reports with source filters, search, read tracking, and assistant handoff |
| `/hub` | Services | Public endpoints and LAN services with status indicators and optional start/restart actions |
| `/ai` | AI Center | Agent shortcuts, GPU workload switcher, web tools, and optional desktop launchers |
| `/docs` | Docs | Embedded documentation library (MkDocs / static docs) over full viewport height |
| `/lab` | Lab | Live Prometheus metrics, sparklines, multi-series charts, and scrape targets |
| `/pc` | PC | Live Windows workstation hardware telemetry (CPU, GPU, RAM, SSDs, network, fans) and history charts |
| `/server` | Server | Service status checks, GPU overview, cron health, storage, and backup status |
| `/logs` | Logs | Searchable session logs with tags and source filters |
| `/reminders` | Reminders | Scheduled and overdue reminders |
| `/usage` | Usage | Hub UI click/page analytics and Prometheus per-service traffic |

## Quick Start

### 1. Create your local configuration

All personal names, LAN addresses, service URLs, and Prometheus host definitions live in `config/site.json`, which is gitignored.

```bash
cp config/site.example.json config/site.json
```

Edit `config/site.json` to match your homelab hosts, URLs, labels, and optional `docsUrl`.

### 2. Run with Docker Compose

```bash
docker compose up -d --build
```

The dashboard listens on port `3000`. Persistent SQLite data is stored in `./data`, and your local configuration is mounted read-only from `./config`.

### 3. Local Development

Requires Node.js 20+ and build tools for `better-sqlite3`.

```bash
npm install
npm run dev
```

For production builds:

```bash
npm run build
npm start
```

## Configuration Reference

Configuration is loaded by [`src/lib/siteConfig.js`](src/lib/siteConfig.js) from:

1. The path in `SITE_CONFIG` (if set)
2. `<cwd>/config/site.json` (default)
3. `<cwd>/config/site.example.json` (fallback, logs a warning)

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `SITE_CONFIG` | `./config/site.json` | Path to the JSON configuration file |
| `DASHBOARD_DB` | `./data/dashboard.db` | Path to the SQLite database file |
| `HUB_BASE` | `urls.hubBase` from config | Override base URL for `services.json`, `status.json`, `calendar.json`, `reports.json`, and the public status JSON |
| `PROMETHEUS_URL` | `urls.prometheusUrl` from config | Override Prometheus base URL for `/api/lab`, `/api/lab/range`, and `/api/usage/summary` |
| `HEARD_TOKEN` | _(empty)_ | Optional Bearer token required for `PUT /api/heard/days/{day}` |

### Key `config/site.json` Sections

| Section | Purpose |
|---|---|
| `site` | Page `title`, `description`, topbar `brandName` / `brandBadge`, and optional `ownerName` for the home greeting |
| `docsUrl` | URL embedded on `/docs` (for example an MkDocs server). Leave empty to display setup instructions |
| `urls` | `hubBase`, `prometheusUrl`, `externalHubUrl` / `externalHubLabel`, `agentDashboardUrl`, `publicDomainLabel`, `publicStatusFile`, `calendarSubtitle` |
| `kanban` | Vibe Kanban tile: display `name`, board `url` ("Board öffnen" link), export `file` below `hubBase` (default `vk.json`), and the `needsInputLabel` for tasks in review |
| `reports` | Reports feed filename below `hubBase` (default `reports.json`) |
| `hub` | Optional `netmap` (IP rewrite map for LAN links) and `footerHostLabel` |
| `nav` | Subtitle metadata and labels for navigation items (`hubMeta`, `aiMeta`, `docsLabel`, `docsMeta`) |
| `home` | `quickLinks` tiles, `gpuSectionTitle`, and `serviceLabels` mapping |
| `ops` | Labels for host status, GPU switcher descriptions, and `logSources` |
| `ai` | `agents` list, optional `agentsNote`, `webTools` cards (each supports an optional free-text `note`), and optional `pcLauncher` desktop URI entries |
| `lab` | Warning `thresholds`, Prometheus `hosts` (`linux`, `gpu_server`, `router`, `windows`), `router` WAN/subnet interfaces and NAT source regex, and `knownIpNames` lookup table |
| `pc` | Desktop PC telemetry `name`, `promHost`, optional `promJob` / `hwJob`, and warning/critical `thresholds` (`cpuTempWarn`/`Crit`, `gpuHotspotWarn`/`Crit`, `ssdTempWarn`, `diskFreePctWarn`) |

## API & Integration Docs

- [`docs/API-CONTRACT.md`](docs/API-CONTRACT.md) — Core REST API endpoints
- [`docs/HEARD-API.md`](docs/HEARD-API.md) — Transcripts (`HeardDay`) ingestion and search API
- [`docs/CONTEXT-MENU.md`](docs/CONTEXT-MENU.md) — Kontextmenü (Rechtsklick, lange drücken, ⋯) and the `ItemMenu` component
- [`docs/PC-TELEMETRY.md`](docs/PC-TELEMETRY.md) — PC telemetry setup (OhmGraphite on Windows, Prometheus jobs, thresholds, API)
- [`docs/REPORTS.md`](docs/REPORTS.md) — Agent Markdown reports feed (`reports.json`), read-status API, and UI features

## License

MIT License — see [`LICENSE`](LICENSE).
