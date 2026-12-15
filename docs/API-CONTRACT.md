# Dashboard API Contract

> Für den UI Developer — alle Endpoints, Request/Response Formate.

## Base URL
`http://localhost:3000/api`

## Auth
Keine Auth (lokal). Für external: Reverse Proxy mit Basic Auth oder JWT.

---

## Health
```
GET /health
→ { status: "ok", uptime: 123, memory: { heapUsed: 66, heapTotal: 96 }, timestamp: "..." }
```

## Overview
```
GET /overview
→ {
    todos: { pending: 5, in_progress: 2, done: 10, urgent: 1, due_today: 2 },
    projects: { total: 3, active: 2 },
    logs: { total: 42, today: 3 },
    aion: { total: 150, buy_signals: 5, sell_signals: 2, last_updated: "..." },
    reminders: { upcoming: 3, overdue: 1 }
  }
```

## Todos
```
GET /todos?status=pending&project_id=1&priority=high
→ [{ id, title, description, status, priority, project_id, due_date, created_at, ... }]

POST /todos/create
Body: { title, description?, priority?, project_id?, due_date?, reminder_date? }
→ { id, title, ... } (201)

PATCH /todos/:id
Body: { status?, priority?, title?, description?, due_date? }
→ { id, title, ... } (updated)

DELETE /todos/:id
→ { deleted: true }
```

## Projects
```
GET /projects?status=active
→ [{ id, name, description, status, category, progress, todo_count, done_count, ... }]

GET /projects/overview?status=active&archived=1     (beide Parameter optional)
→ { projects: [{ ...project, link, sort_order,
                 todos: [{ id, title, status, priority, due_date, ... }],   // urgent > high > medium > low, dann due_date
                 todo_count, open_count, done_count, hot_count,             // hot = offene urgent/high
                 progress_auto,                                             // true, wenn das Projekt Todos hat
                 progress_effective }],                                     // erledigt/gesamt, sonst gespeicherter progress
    unassigned: [todos ohne Projekt],
    totals: { projects, active_projects, todos, open_todos, done_todos },
    generated_at }
  Projekte: aktive zuerst, dann nach hot_count, sort_order, Name. Archivierte Todos nur mit archived=1.

POST /projects/create
Body: { name, description?, category?, progress?, status?, link?, sort_order? }
→ { id, name, ... } (201)

PATCH /projects/:id
Body: { name?, status?, category?, progress?, description?, link?, sort_order? }
→ { id, name, ... }

DELETE /projects/:id
→ { deleted: true }      (Todos des Projekts bleiben, ihr project_id wird NULL)
```

## Session Logs
```
GET /session-logs?q=search&limit=50
→ [{ id, title, content, source, tags, created_at }]

POST /session-logs/create
Body: { title, content?, source?, tags? }
→ { id, title, ... } (201)

DELETE /session-logs/:id
→ { deleted: true }
```

## Aion Market
```
GET /aion-market?signal=buy&q=itemname
→ [{ id, item_name, buy_price, sell_price, volume, trend, signal, signal_strength, last_updated }]

POST /aion-market/sync
→ { total: 150, buy_signals: 5, sell_signals: 2, last_sync: "..." }
```

## Server Status
```
GET /server-status
→ [{ service_name: "vpn", status: "online", details: "{...}", checked_at: "..." }]

POST /server-status/check
→ [{ service: "vpn", status: "online" }, { service: "gpu", status: "online", data: [...] }, ...]
```

## Vibe Kanban
```
GET /api/vk            (?refresh=1 skips the 30 s cache)
→ { generated, url, stale,
    counts: { todo, inprogress, inreview, done, cancelled },
    projects: [{ name, counts: {...} }],
    needs_input: [{ title, project, status: "review"|"approval"|"failed", updated }],
    running: [{ title, project, agent, started }],
    recent_done: [{ title, project, finished }] }   (last 24 h)
→ 502 { error } when ${HUB_BASE}/<kanban.file> is missing or invalid
```
Proxy for a JSON file written by a host-side exporter (every minute). `stale` is true when `generated` is older than 5 min.
Only titles, project names, status, timestamps and agent names are passed through.

## Reminders
```
GET /reminders
→ [{ id, title, message, remind_at, type, active, created_at }]

POST /reminders/create
Body: { title, message?, remind_at, type? }
→ { id, title, ... } (201)
```

## Hub-Dienste starten (cockpit-svc)
```
POST /svc
Body: { key: "192.0.2.20:8097", action: "start" | "restart" }
→ { ok: true, id, key, action }            (Anfrage liegt in data/svc-req/<id>.json)
→ 400 bei falschem Format, 403 wenn key nicht in data/svc-allowlist.json

GET /svc?id=<id>
→ { ok: true, done: false, pending }       (Host arbeitet noch)
→ { ok: true, done: true, id, key, action, status: "ok" | "refused" | "error", text, at }
```
Ausgeführt wird auf dem Host (`cockpit-svc.path`), nur Dienste aus der root-Allowlist.
`GET /hub` liefert pro Kachel zusätzlich `ctl: { key, actions } | null`.

## PC-Telemetrie (Prometheus: windows_exporter + OhmGraphite)
```
GET /api/pc            (?refresh=1 umgeht den 10-s-Cache)
→ { fetchedAt, cached, name, promHost, online, status: "up" | "off",
    exporters: { windows, hw }, uptimeSec, lastSeenTs, lastSeenAt, lastSeenAgoSec,
    totalPowerW, thresholds, warnings: [{ key, level, kind, label, value, threshold, text }],
    cpu: { name, loadPct, tempC, ccdTempC, tempLevel, powerW, clockMhz, effectiveClockMhz, coreCount, cores: [...] },
    gpu: { name, shortName, loadPct, d3d3dPct, memLoadPct, videoEnginePct, tempC, hotspotC, hotspotLevel, memJunctionC, powerW, vramUsedBytes, vramTotalBytes, vramPct, fans: [...] },
    ram: { usedBytes, availBytes, totalBytes, usedPct, dimms: [...] },
    storage: { drives: [...], volumes: [...] },
    network: { rxBytesPerSec, txBytesPerSec, rxBps, txBps, adapters: [...] },
    fans: { board: [...], gpu: [...], all: [...], boardTemps: [...] } }
→ 200 mit online: false, status: "off", lastSeenAgoSec wenn der PC aus ist (kein Fehler)
→ 502 { error } wenn Prometheus nicht erreichbar ist

GET /api/pc/history?range=1h|6h|24h|7d     (?refresh=1 umgeht den 15-s-Cache)
→ { fetchedAt, cached, name, promHost, range, step, thresholds,
    points: [{ ts, cpuTemp, gpuTemp, gpuHotspot, cpuPower, gpuPower, totalPower, cpuLoad, gpuLoad, vramPct, vramUsedGb }],
    charts: { temps, power, load } }
→ 400 { error, allowedRanges } bei ungültigem range
```
Details in [`docs/PC-TELEMETRY.md`](PC-TELEMETRY.md).

## Data Types
- **status (todos):** `pending` | `in_progress` | `done` | `archived`
- **priority (todos):** `low` | `medium` | `high` | `urgent`
- **status (projects):** `active` | `paused` | `completed` | `archived`
- **category (projects):** `general` | `career` | `tech` | `gaming`
- **signal (aion):** `buy` | `sell` | `hold` | `none`
- **trend (aion):** `up` | `down` | `stable`
- **status (server):** `online` | `offline` | `degraded` | `unknown`
- **type (reminders):** `once` | `daily` | `weekly`