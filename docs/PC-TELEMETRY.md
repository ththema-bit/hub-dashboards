# PC-Telemetrie

Live-Hardware-Telemetrie für eine Windows-Workstation im Hub (`/pc`), zusätzlich zusammengefasst auf `/lab` (PC-Karte) und `/` (kompakte Statuszeile, sobald der PC online ist).

## Architektur & Datenquellen

Die Seite kombiniert zwei Prometheus-Exporter auf dem Windows-PC (über `urls.prometheusUrl` bzw. `PROMETHEUS_URL`):

1. **`windows_exporter` (Standard-Port `:9182`)**
   - OS-Metriken: Uptime, CPU-Auslastung (Fallback), RAM, logische Laufwerke (`C:`, `D:`, …), Netzwerk-Fallback.
2. **`OhmGraphite` mit LibreHardwareMonitor (Standard-Port `:4445`)**
   - Hardware-Sensoren: CPU-Temperaturen (`Core (Tctl/Tdie)` / `CPU Package`, `CCD1`), CPU-Leistung (Package Watt), Kerntakte und Pro-Kern-Last, GPU-Temperaturen (`GPU Core`, `GPU Hot Spot`, `GPU Memory Junction`), GPU-Last, VRAM, GPU-Leistung, GPU-Lüfter, Board-Lüfter (`ohm_superio_revolutions_per_minute` > 0), DIMM-Temperaturen, SSD-Temperaturen/Lebensdauer/Raten und aktive Netzwerkadapter.
   - Hardware-Namen werden niemals hart im Code gefiltert, sondern dynamisch aus dem Prometheus-Label `hardware` gelesen.

## OhmGraphite-Dienst auf Windows einrichten

1. **OhmGraphite** herunterladen (Release mit LibreHardwareMonitor-Backend) und z. B. nach `C:\Program Files\OhmGraphite\` entpacken.
2. In `OhmGraphite.exe.config` den Prometheus-Endpoint aktivieren:

```xml
<appSettings>
  <add key="type" value="prometheus" />
  <add key="prometheus_host" value="*" />
  <add key="prometheus_port" value="4445" />
  <add key="interval" value="5" />
</appSettings>
```

3. Windows-Dienst mit Admin-Rechten installieren und starten (Admin-Rechte sind erforderlich, damit LibreHardwareMonitor auf CPU-, GPU-, SuperIO- und SMART-Sensoren zugreifen kann):

```powershell
.\OhmGraphite.exe install
.\OhmGraphite.exe start
```

4. Windows-Firewall-Regel für das lokale Monitoring-Subnetz anlegen (Port `4445/TCP` nur vom Prometheus-Host erlauben):

```powershell
New-NetFirewallRule -DisplayName "OhmGraphite Prometheus" `
  -Direction Inbound -Protocol TCP -LocalPort 4445 `
  -RemoteAddress 192.0.2.10 -Action Allow
```

5. Lokal prüfen: `http://<pc-ip>:4445/metrics` muss `ohm_cpu_*`, `ohm_gpu*`, `ohm_hdd_*` usw. liefern.

## Prometheus-Job konfigurieren

In `prometheus.yml` beide Exporter unter demselben `host`-Label scrapen (muss zu `pc.promHost` in `config/site.json` passen):

```yaml
scrape_configs:
  - job_name: desktop_pc
    scrape_interval: 15s
    static_configs:
      - targets: ['198.51.100.10:9182']
        labels:
          host: desktop-pc
          role: workstation

  - job_name: desktop_pc_hw
    scrape_interval: 15s
    static_configs:
      - targets: ['198.51.100.10:4445']
        labels:
          host: desktop-pc
          role: workstation
```

Ist der PC ausgeschaltet (`up == 0`), zeigt `/pc` ohne Fehlerseite den Zustand **„PC aus, zuletzt gesehen vor …“** (über `max_over_time(timestamp(up{host="..."}==1)[7d:2m])`).

## Konfiguration & Schwellen (`config/site.json`)

Im Abschnitt `pc` von `config/site.json` werden Anzeigename, Prometheus-Host/-Jobs und Warnschwellen konfiguriert (Beispiele in `config/site.example.json`):

```json
{
  "pc": {
    "name": "Desktop-PC",
    "promHost": "desktop-pc",
    "promJob": "desktop_pc",
    "hwJob": "desktop_pc_hw",
    "thresholds": {
      "cpuTempWarn": 85,
      "cpuTempCrit": 92,
      "gpuHotspotWarn": 90,
      "gpuHotspotCrit": 100,
      "ssdTempWarn": 65,
      "diskFreePctWarn": 10
    }
  }
}
```

### Standard-Schwellen

| Schlüssel | Standard | Bedeutung |
|---|---|---|
| `cpuTempWarn` | `85` °C | Warnung für CPU-Temperatur (`Core (Tctl/Tdie)` / `Package`) |
| `cpuTempCrit` | `92` °C | Kritische Warnung für CPU-Temperatur |
| `gpuHotspotWarn` | `90` °C | Warnung für GPU-Hotspot-Temperatur |
| `gpuHotspotCrit` | `100` °C | Kritische Warnung für GPU-Hotspot-Temperatur |
| `ssdTempWarn` | `65` °C | Warnung für SSD-/Datenträger-Temperatur |
| `diskFreePctWarn` | `10` % | Warnung, wenn weniger als 10 % Speicherplatz frei sind (`< 3 %` kritisch) |

## API-Endpunkte

- `GET /api/pc` (`?refresh=1` umgeht den 10-Sekunden-Cache) — Aktueller Zustand (`online`, `uptimeSec`, `lastSeenAgoSec`, `totalPowerW`, `cpu`, `gpu`, `ram`, `storage`, `network`, `fans`, `warnings`, `thresholds`).
- `GET /api/pc/history?range=1h|6h|24h|7d` (Cache 15 s) — Zeitreihen für CPU-Temp, GPU-Temp, GPU-Hotspot, CPU-Watt, GPU-Watt, Gesamt-Watt, CPU-Last, GPU-Last und VRAM.
