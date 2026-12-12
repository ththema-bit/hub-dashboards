# Heard API Contract (Mitschriften / Minimal Launcher)

Vertrag zwischen der Android-App **Minimal Launcher** (`HeardDay`, Kotlin + `kotlinx.serialization`) und dem Dashboard-Hub.

## Basis-URL

- Lokal / LAN: `http://<hub-host>:3000/api/heard`
- Zeitzone für Darstellung im UI: `Europe/Berlin` (Timestamps in JSON sind immer **UTC Epoch-Millisekunden**).

## Authentifizierung (optional)

- Wenn die Umgebungsvariable `HEARD_TOKEN` auf dem Hub **nicht gesetzt** (oder leer) ist, sind alle Endpunkte im LAN offen.
- Wenn `HEARD_TOKEN` gesetzt ist, erfordert `PUT /api/heard/days/{day}` den Header:
  ```http
  Authorization: Bearer <HEARD_TOKEN>
  ```
  Fehlt der Header oder weicht der Token ab, antwortet der Server mit `401 Unauthorized` (`{"error": "Unauthorized"}`).
- `GET`- und `DELETE`-Endpunkte werden von der Web-Oberfläche (`/heard`) im LAN genutzt und sind nicht Token-geschützt.

---

## Datenmodell (`HeardDay`)

```json
{
  "day": "2026-12-12",
  "lines": [
    {
      "id": "l-1",
      "start": 1797066000000,
      "end": 1797066008000,
      "text": "Wir müssen am Montag noch den Zahnarzt anrufen."
    }
  ],
  "digests": [
    {
      "id": "d-1",
      "from": 1797066000000,
      "to": 1797066600000,
      "title": "Wochenplanung",
      "points": [
        "Zahnarzttermin telefonisch vereinbaren"
      ],
      "actions": [
        "Calendar: Zahnarzt anrufen (Montag 09:00)"
      ]
    }
  ],
  "digestedUpTo": 1797066600000
}
```

### Feldregeln

| Feld | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `day` | `string` | Ja | Datum im Format `YYYY-MM-DD`, muss gültiges Kalenderdatum sein und exakt dem `{day}` im Pfad entsprechen. |
| `lines` | `HeardLine[]` | Ja | Liste der transkribierten Zeilen (darf leer `[]` sein). |
| `lines[].id` | `string \| number` | Empfohlen | Stabile ID innerhalb des Tages (für Sprungmarken aus der Suche). |
| `lines[].start` | `number` | Ja | Startzeitpunkt in Epoch-Millisekunden. |
| `lines[].end` | `number` | Optional | Endzeitpunkt in Epoch-Millisekunden (Default: `start`). |
| `lines[].text` | `string` | Ja | Transkribierter Text. |
| `digests` | `Digest[]` | Ja | Liste der Zusammenfassungen (darf leer `[]` sein). |
| `digests[].id` | `string \| number` | Empfohlen | Stabile ID innerhalb des Tages. |
| `digests[].from` | `number` | Ja | Beginn des zusammengefassten Zeitraums (Epoch ms). |
| `digests[].to` | `number` | Ja | Ende des zusammengefassten Zeitraums (Epoch ms). Zeilen mit `from <= line.start <= to` werden im UI diesem Digest zugeordnet. |
| `digests[].title` | `string` | Ja | Titel der Zusammenfassung. |
| `digests[].points` | `string[]` | Optional | Stichpunkte (Default `[]`). |
| `digests[].actions` | `string[]` | Optional | Abgeleitete Aktionen, z. B. `"Calendar: …"` (Default `[]`). |
| `digestedUpTo` | `number \| null` | Optional | Epoch ms, bis wohin bereits zusammengefasst wurde. |

---

## Endpunkte

### 1. Tag speichern / ersetzen (idempotent)

```http
PUT /api/heard/days/{day}
Content-Type: application/json
Authorization: Bearer <HEARD_TOKEN>   # nur wenn HEARD_TOKEN gesetzt
```

- **Semantik:** Die App sendet immer den kompletten `HeardDay`. Der Server ersetzt den gespeicherten Tag sowie alle zugehörigen Sucheinträge atomar in einer Transaktion. Wiederholte Aufrufe mit demselben Tag erzeugen keine Dubletten.
- **Größenlimit:** maximal **5 MB** (`5242880` Bytes UTF-8).
- **Antwort `200 OK`:**
  ```json
  {
    "day": "2026-12-12",
    "lines": 14,
    "digests": 2
  }
  ```
- **Fehlercodes:**
  - `400 Bad Request`: ungültiges JSON, ungültiges Datum, `body.day !== path.day`, `lines` oder `digests` kein Array oder fehlerhafte Elementtypen.
  - `401 Unauthorized`: `HEARD_TOKEN` ist gesetzt, aber `Authorization: Bearer …` fehlt oder stimmt nicht.
  - `413 Payload Too Large`: Request-Body überschreitet 5 MB.

---

### 2. Liste aller Tage

```http
GET /api/heard/days
```

- **Antwort `200 OK`:** Array, sortiert nach `day DESC` (neuester Tag zuerst):
  ```json
  [
    {
      "day": "2026-12-12",
      "line_count": 14,
      "digest_count": 2,
      "first_ms": 1797066000000,
      "last_ms": 1797084000000,
      "updated_at": "2026-12-12 18:05:11",
      "digest_titles": ["Wochenplanung", "Projekt-Sync"]
    }
  ]
  ```

---

### 3. Einzelnen Tag laden

```http
GET /api/heard/days/{day}
```

- **Antwort `200 OK`:** Exaktes gespeichertes `HeardDay`-JSON.
- **Fehlercodes:**
  - `400 Bad Request`: `{day}` nicht im Format `YYYY-MM-DD`.
  - `404 Not Found`: Tag existiert nicht.

---

### 4. Volltextsuche über Zeilen & Digests

```http
GET /api/heard/search?q=<Suchbegriff>&limit=50
```

- Durchsucht sowohl `lines[].text` als auch `digests[]` (`title`, `points`, `actions`) über SQLite FTS5 (`unicode61`) mit Teilwort-Fallback (`LIKE`).
- `limit` optional, Standard `50`, Maximum `200`.
- **Antwort `200 OK`:**
  ```json
  {
    "q": "Zahnarzt",
    "results": [
      {
        "day": "2026-12-12",
        "type": "digest",
        "id": "d-1",
        "ts": 1797066000000,
        "end": 1797066600000,
        "title": "Wochenplanung",
        "snippet": "Wochenplanung — Zahnarzttermin telefonisch vereinbaren Calendar: Zahnarzt anrufen (Montag 09:00)"
      },
      {
        "day": "2026-12-12",
        "type": "line",
        "id": "l-1",
        "ts": 1797066000000,
        "end": 1797066008000,
        "title": null,
        "snippet": "Wir müssen am Montag noch den Zahnarzt anrufen."
      }
    ]
  }
  ```

---

### 5. Tag löschen

```http
DELETE /api/heard/days/{day}
```

- Löscht den Tag inklusive aller zugehörigen Sucheinträge atomar.
- **Antwort `200 OK`:**
  ```json
  {
    "deleted": true,
    "day": "2026-12-12"
  }
  ```
- **Fehlercodes:** `400` (ungültiges Datum), `404` (Tag nicht gefunden).

---

## Beispiel (`curl`)

```bash
curl -X PUT http://192.0.2.20:3000/api/heard/days/2026-12-12 \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $HEARD_TOKEN" \
  -d '{
    "day": "2026-12-12",
    "lines": [{"id":"l1","start":1797066000000,"end":1797066005000,"text":"Hallo Welt"}],
    "digests": [{"id":"d1","from":1797066000000,"to":1797066060000,"title":"Test","points":["Kurzer Test"],"actions":[]}],
    "digestedUpTo": 1797066060000
  }'
```
