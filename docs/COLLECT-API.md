# Collect API Contract (Standort, App-Nutzung, URLs, PC-Aktivität)

Vertrag für lokale Sammel-Endpunkte im Homelab Hub. Alle Daten werden ausschließlich lokal in der SQLite-Datenbank des Hubs gespeichert.

## Basis-URL

- Lokal / LAN: `http://<hub-host>:3000/api/collect`
- Zeitstempel (`ts`): **UTC Epoch-Millisekunden** (Epoch-Sekunden `< 1e11` oder ISO-8601-Strings werden ebenfalls normalisiert).
- Zeitzone für Tagesgrenzen (`day=YYYY-MM-DD`): `Europe/Berlin`.

## Authentifizierung (optional)

- Ist `COLLECT_TOKEN` nicht gesetzt (oder leer), sind alle Endpunkte im LAN ohne Token erreichbar.
- Ist `COLLECT_TOKEN` gesetzt, erfordern alle Schreib-Endpunkte (`POST /api/collect/*`) den Header:
  ```http
  Authorization: Bearer <COLLECT_TOKEN>
  ```
  Bei fehlendem oder falschem Token antwortet der Server mit `401 Unauthorized`.
- `GET`-Endpunkte werden für `/me`, Vault-Sync und Assistent im LAN genutzt und sind nicht Token-geschützt.

## Aufbewahrung (Retention)

- Standard: **unbegrenzt** (`COLLECT_RETENTION_DAYS=0` bzw. `collect.retentionDays: 0` in `config/site.json`).
- Wird `COLLECT_RETENTION_DAYS` (oder `collect.retentionDays`) auf eine positive Ganzzahl gesetzt (z. B. `90`), werden ältere Einträge beim nächsten Schreibvorgang automatisch bereinigt.

## Größenlimit

- Maximal **5 MB** (`5242880` Bytes UTF-8) pro Request; größere Payloads liefern `413 Payload Too Large`.

---

## Endpunkte

### 1. Standort-Batch speichern (idempotent)

```http
POST /api/collect/location
Content-Type: application/json
Authorization: Bearer <COLLECT_TOKEN>   # nur wenn COLLECT_TOKEN gesetzt
```

Body:
```json
{
  "points": [
    {
      "ts": 1797066000000,
      "lat": 48.13715,
      "lon": 11.57612,
      "acc": 12.5,
      "alt": 519.0,
      "speed": 1.2,
      "src": "phone-gps"
    }
  ]
}
```

- **Idempotenz:** Eindeutig über `(ts, src)`. Wiederholtes Senden desselben Punkts aktualisiert den Eintrag statt Duplikate anzulegen.
- **Pflichtfelder pro Punkt:** `ts`, `lat` (`-90..90`), `lon` (`-180..180`). Optional: `acc` (`>= 0`), `alt`, `speed`, `src` (Default `"unknown"`).
- **Antwort `200 OK`:** `{"stored": 1, "received": 1}`

### 2. Standort-Verlauf und letzte Position lesen

```http
GET /api/collect/location?from=2026-12-12&to=2026-12-12&src=phone-gps&limit=5000
```
- `from` / `to`: optional, akzeptiert Epoch-Millisekunden, `YYYY-MM-DD` (Europe/Berlin) oder ISO-8601.
- **Antwort `200 OK`:** `{"points": [...], "count": 1}`

```http
GET /api/collect/location/latest
GET /api/collect/location/latest?src=phone-gps
```
- **Antwort `200 OK`:**
  ```json
  {
    "point": { "ts": 1797066000000, "lat": 48.13715, "lon": 11.57612, "acc": 12.5, "alt": 519.0, "speed": 1.2, "src": "phone-gps" },
    "by_source": [...]
  }
  ```

---

### 3. App-Nutzung je Tag und Gerät speichern (ersetzt Tag + Gerät)

```http
POST /api/collect/usage
Content-Type: application/json
Authorization: Bearer <COLLECT_TOKEN>
```

Body:
```json
{
  "day": "2026-12-12",
  "device": "android-phone",
  "apps": [
    { "pkg": "org.mozilla.firefox", "label": "Firefox", "ms": 2400000, "launches": 14 },
    { "pkg": "com.example.notes", "label": "Notes", "ms": 900000, "launches": 5 }
  ]
}
```

- **Semantik:** Ersetzt atomar alle bisherigen App-Einträge für `(day, device)`.
- **Antwort `200 OK`:** `{"day": "2026-12-12", "device": "android-phone", "apps": 2}`
- Lesen: `GET /api/collect/usage?day=2026-12-12&device=android-phone`

---

### 4. Besuchte URLs speichern (idempotent)

```http
POST /api/collect/urls
Content-Type: application/json
Authorization: Bearer <COLLECT_TOKEN>
```

Body:
```json
{
  "entries": [
    {
      "ts": 1797066300000,
      "url": "https://docs.example.org/guide",
      "title": "Documentation Guide",
      "app": "Firefox",
      "device": "android-phone"
    }
  ]
}
```

- **Idempotenz:** Eindeutig über `(ts, url, device)`. Domain wird serverseitig normalisiert (ohne `www.`).
- **Antwort `200 OK`:** `{"stored": 1, "received": 1}`
- Lesen: `GET /api/collect/urls?from=2026-12-12&to=2026-12-12&device=android-phone`

---

### 5. PC-Aktivität speichern (ActivityWatch-ähnlich, idempotent)

```http
POST /api/collect/activity
Content-Type: application/json
Authorization: Bearer <COLLECT_TOKEN>
```

Body:
```json
{
  "device": "desktop-pc",
  "events": [
    {
      "ts": 1797066600000,
      "duration": 420.5,
      "app": "Code",
      "title": "hub-dashboard — Editor",
      "url": ""
    },
    {
      "ts": 1797067100000,
      "duration": 180,
      "app": "Chromium",
      "title": "API Reference",
      "url": "https://developer.example.org/api"
    }
  ]
}
```

- `duration`: Dauer in **Sekunden** (wie ActivityWatch).
- **Idempotenz:** Eindeutig über `(device, ts, app)`.
- **Antwort `200 OK`:** `{"device": "desktop-pc", "stored": 2, "received": 2}`
- Lesen: `GET /api/collect/activity?from=2026-12-12&to=2026-12-12&device=desktop-pc`

---

### 6. Tageszusammenfassung (für Vault, Assistent und `/me`)

```http
GET /api/collect/summary?day=2026-12-12
```

- `day`: optional (Default: heutiger Tag in `Europe/Berlin`).
- **Antwort `200 OK`:**
  ```json
  {
    "day": "2026-12-12",
    "range": { "start_ms": 1797030000000, "end_ms": 1797116399999 },
    "places": [
      {
        "index": 1,
        "label": "48.137, 11.576",
        "named": false,
        "lat": 48.13715,
        "lon": 11.57612,
        "start_ts": 1797066000000,
        "end_ts": 1797069600000,
        "duration_ms": 3600000,
        "count": 3,
        "avg_acc": 12,
        "sources": ["phone-gps"]
      }
    ],
    "point_count": 3,
    "top_apps": [
      { "name": "Firefox", "pkg": "org.mozilla.firefox", "ms": 2400000, "launches": 14, "devices": ["android-phone"], "sources": ["usage"] }
    ],
    "total_app_ms": 3900500,
    "top_domains": [
      { "domain": "docs.example.org", "visits": 2, "duration_ms": 0, "devices": ["android-phone"], "sample_titles": ["Documentation Guide"] }
    ],
    "devices": [
      { "device": "android-phone", "last_sync_at": "2026-12-12 12:00:00", "kinds": {} }
    ],
    "counts": { "locations": 3, "usage_apps": 2, "urls": 1, "activity_events": 2 }
  }
  ```

---

## Beispiele (`curl`)

```bash
# 1. Standort senden
curl -X POST http://192.0.2.10:3000/api/collect/location \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $COLLECT_TOKEN" \
  -d '{"points":[{"ts":1797066000000,"lat":48.13715,"lon":11.57612,"acc":15,"src":"phone-gps"}]}'

# 2. Letzten Standort abrufen
curl http://192.0.2.10:3000/api/collect/location/latest

# 3. App-Nutzung für einen Tag senden
curl -X POST http://192.0.2.10:3000/api/collect/usage \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $COLLECT_TOKEN" \
  -d '{"day":"2026-12-12","device":"android-phone","apps":[{"pkg":"org.mozilla.firefox","label":"Firefox","ms":1800000,"launches":8}]}'

# 4. Besuchte URLs senden
curl -X POST http://192.0.2.10:3000/api/collect/urls \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $COLLECT_TOKEN" \
  -d '{"entries":[{"ts":1797066300000,"url":"https://docs.example.org/start","title":"Start","app":"Firefox","device":"android-phone"}]}'

# 5. PC-Aktivität senden
curl -X POST http://192.0.2.10:3000/api/collect/activity \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $COLLECT_TOKEN" \
  -d '{"device":"desktop-pc","events":[{"ts":1797066600000,"duration":300,"app":"Code","title":"README.md"}]}'

# 6. Tageszusammenfassung abrufen
curl "http://192.0.2.10:3000/api/collect/summary?day=2026-12-12"
```
