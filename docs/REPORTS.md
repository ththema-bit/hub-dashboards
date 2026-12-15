# Reports (`/reports`)

Zentrale Ansicht im Hub für Markdown-Reports von Agents und wiederkehrenden Analysen (z. B. Upgrade-Scouts, Homelab-Ideen, Reviews, Nutzungs-Vorschläge) mit Filterung, Suche, Lesestatus und direktem Kontext-Übergang zum Assistenten.

## Architektur & Datenweg

Der Hub liest eine statische JSON-Datei (`reports.json`, konfigurierbar über `reports.file` in `config/site.json`) vom konfigurierten Host (`urls.hubBase` bzw. Umgebungsvariable `HUB_BASE`) — analog zu `vk.json` und `calendar.json`.

1. **Export-Skript auf dem Host** (Python stdlib, read-only auf den Quellen):
   - Sammelt Markdown-Dateien aus einer konfigurierbaren Quellenliste (`id`, `label`, `glob`, `author`).
   - Filtert potenziell sensible Zeilen (z. B. `sk-…`, `ghp_…`, `api_key=…`, `password:`) und ersetzt sie vor dem Export durch `[entfernt]`.
   - Extrahiert stabile ID (SHA-1 aus Quelle + Dateiname), Titel (erste `# `-Überschrift oder Dateiname), Datum (`JJJJ-MM-TT` aus Dateiname oder `mtime`), Kurzfassung (Abschnitt `Kurzfassung`, sonst erste 300 Zeichen) und Markdown-Inhalt (max. 200 KB).
   - Schreibt atomar (Temp-Datei + `fsync` + `0644` + Rename) nach `/var/www/home/reports.json`, neueste zuerst.
2. **Hub-API**:
   - Cached den Feed 60 Sekunden im Speicher (`?refresh=1` umgeht den Cache).
   - Verknüpft jeden Eintrag mit dem lokalen Lesestatus aus der SQLite-Tabelle `report_reads`.
3. **Hub-UI (`/reports` & `/reports/[id]`)**:
   - Quellen-Filterchips mit Anzahl, Suche über Titel & Kurzfassung, Filter „Nur ungelesene“.
   - Kontextmenü (Rechtsklick, Lange drücken, ⋯-Button) für Öffnen, Gelesen/Ungelesen und Assistent fragen.
   - Detailseite rendert Markdown mit `MarkdownView` (inkl. klickbarer Links mit `target="_blank"`), markiert beim Öffnen automatisch als gelesen und bietet „Als ungelesen markieren“ sowie „Assistent fragen“ (Kontexttyp `report`).
   - Auf der Startseite (`/`) erscheint eine kompakte Hinweiszeile „Reports: N neu“, solange ungelesene Reports vorliegen.

## Feed-Format (`reports.json`)

```json
{
  "generated": "2026-12-15T01:00:00Z",
  "sources": [
    { "id": "upgrade-scout", "label": "Upgrade-Scout", "author": "Agent 1", "count": 1 }
  ],
  "reports": [
    {
      "id": "0ddac865103bb807",
      "source": "upgrade-scout",
      "label": "Upgrade-Scout",
      "author": "Agent 1",
      "title": "Upgrade-Scout 2026-12-15",
      "date": "2026-12-15",
      "mtime": "2026-12-15T00:45:00Z",
      "summary": "Kurze Zusammenfassung der wichtigsten Ergebnisse …",
      "markdown": "# Upgrade-Scout 2026-12-15\n\n…"
    }
  ]
}
```

## Cron-Beispiel auf dem Export-Host

```cron
*/10 * * * * /usr/bin/python3 /opt/hub-reports/export_reports.py /var/www/home/reports.json >> /var/log/reports_export.log 2>&1
```

## Konfiguration (`config/site.json`)

Standardmäßig wird `${HUB_BASE}/reports.json` geladen. Optional lässt sich der Dateiname überschreiben:

```json
{
  "urls": {
    "hubBase": "http://192.0.2.10"
  },
  "reports": {
    "file": "reports.json"
  }
}
```

## SQLite-Schema

Tabelle `report_reads` in `data/dashboard.db` (automatisch erstellt beim Start und via `npm run db:init`):

```sql
CREATE TABLE IF NOT EXISTS report_reads (
  report_id TEXT PRIMARY KEY,
  read_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

## API-Endpunkte

| Methode & Pfad | Beschreibung |
|---|---|
| `GET /api/reports` | Liefert `{ generated, total, unread_count, sources, reports }` (ohne `markdown`, 60 s Cache, `?refresh=1` lädt frisch) |
| `GET /api/reports/[id]` | Liefert einen einzelnen Report inkl. `markdown`, `read` und `read_at` (`404` wenn unbekannt) |
| `POST /api/reports/[id]/read` | Markiert den Report als gelesen (`INSERT OR UPDATE` in `report_reads`) |
| `DELETE /api/reports/[id]/read` | Markiert den Report wieder als ungelesen (`DELETE` aus `report_reads`) |
