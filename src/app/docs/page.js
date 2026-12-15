'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookMarked, ExternalLink, FileText, Monitor, Search, Wrench } from 'lucide-react';
import { useSiteConfig } from '@/components/SiteConfigProvider';

function PcTelemetryDocSection({ thresholds }) {
  const th = {
    cpuTempWarn: 85,
    cpuTempCrit: 92,
    gpuHotspotWarn: 90,
    gpuHotspotCrit: 100,
    ssdTempWarn: 65,
    diskFreePctWarn: 10,
    ...(thresholds || {}),
  };

  return (
    <section id="pc-telemetry" className="lx-panel acc mt-6" aria-label="PC-Telemetrie Dokumentation">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <span className="lx-label acc mb-1">Hub-Dokumentation</span>
          <h2>PC-Telemetrie: OhmGraphite-Dienst auf Windows, Prometheus-Job, Schwellen</h2>
        </div>
        <Link href="/pc" className="lx-link">
          Zur PC-Telemetrie (/pc) →
        </Link>
      </div>

      <p className="text-[14px] text-[var(--txt2)] max-w-3xl mb-5">
        Die Seite <code className="text-[var(--txt)]">/pc</code> (sowie die PC-Karte auf{' '}
        <code className="text-[var(--txt)]">/lab</code> und die Statuszeile auf{' '}
        <code className="text-[var(--txt)]">/</code>) kombiniert{' '}
        <code className="text-[var(--txt)]">windows_exporter</code> (:9182) mit{' '}
        <code className="text-[var(--txt)]">OhmGraphite</code> (:4445, LibreHardwareMonitor) über Prometheus.
        Hardware-Namen werden dynamisch aus den Prometheus-Labels gelesen.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        <div className="bg-[var(--n1)] border border-[var(--line)] p-4">
          <span className="lx-label mb-2">1. OhmGraphite-Dienst auf Windows</span>
          <ol className="text-[13px] text-[var(--txt2)] space-y-1.5 pl-4 list-decimal mb-3">
            <li>OhmGraphite mit LibreHardwareMonitor entpacken (z. B. <code className="text-[var(--txt)]">C:\Program Files\OhmGraphite</code>).</li>
            <li>In <code className="text-[var(--txt)]">OhmGraphite.exe.config</code> Prometheus auf Port <code className="text-[var(--txt)]">4445</code> aktivieren.</li>
            <li>Als Administrator installieren &amp; starten (<code className="text-[var(--txt)]">.\OhmGraphite.exe install &amp;&amp; .\OhmGraphite.exe start</code>).</li>
            <li>Firewall-Port <code className="text-[var(--txt)]">4445/TCP</code> nur für den Prometheus-Host freigeben.</li>
          </ol>
          <pre className="lx-num text-[12px] text-[var(--txt2)] m-0 overflow-x-auto leading-relaxed">{`<appSettings>
  <add key="type" value="prometheus" />
  <add key="prometheus_host" value="*" />
  <add key="prometheus_port" value="4445" />
  <add key="interval" value="5" />
</appSettings>`}</pre>
        </div>

        <div className="bg-[var(--n1)] border border-[var(--line)] p-4">
          <span className="lx-label mb-2">2. Prometheus-Jobs (prometheus.yml)</span>
          <p className="text-[13px] text-[var(--txt2)] mb-3">
            Beide Jobs nutzen dasselbe <code className="text-[var(--txt)]">host</code>-Label wie{' '}
            <code className="text-[var(--txt)]">pc.promHost</code> in{' '}
            <code className="text-[var(--txt)]">config/site.json</code>:
          </p>
          <pre className="lx-num text-[12px] text-[var(--txt2)] m-0 overflow-x-auto leading-relaxed">{`- job_name: desktop_pc
  static_configs:
    - targets: ['198.51.100.10:9182']
      labels: { host: desktop-pc, role: workstation }

- job_name: desktop_pc_hw
  static_configs:
    - targets: ['198.51.100.10:4445']
      labels: { host: desktop-pc, role: workstation }`}</pre>
        </div>
      </div>

      <div className="bg-[var(--n1)] border border-[var(--line)] p-4">
        <span className="lx-label mb-2">3. Schwellen (config/site.json → pc.thresholds)</span>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[var(--line2)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--dim)]">
                <th className="py-2 pr-4 font-medium">Schlüssel</th>
                <th className="py-2 px-3 font-medium">Aktiv</th>
                <th className="py-2 pl-3 font-medium">Bedeutung</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 pr-4 lx-num text-[var(--txt)]">cpuTempWarn / cpuTempCrit</td>
                <td className="py-2 px-3 lx-num text-[var(--warn)]">{th.cpuTempWarn} / {th.cpuTempCrit} °C</td>
                <td className="py-2 pl-3 text-[var(--txt2)]">CPU-Temperatur (Core Tctl/Tdie bzw. Package)</td>
              </tr>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 pr-4 lx-num text-[var(--txt)]">gpuHotspotWarn / gpuHotspotCrit</td>
                <td className="py-2 px-3 lx-num text-[var(--warn)]">{th.gpuHotspotWarn} / {th.gpuHotspotCrit} °C</td>
                <td className="py-2 pl-3 text-[var(--txt2)]">GPU-Hotspot-Temperatur</td>
              </tr>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 pr-4 lx-num text-[var(--txt)]">ssdTempWarn</td>
                <td className="py-2 px-3 lx-num text-[var(--warn)]">{th.ssdTempWarn} °C</td>
                <td className="py-2 pl-3 text-[var(--txt2)]">SSD-/Datenträger-Temperatur</td>
              </tr>
              <tr>
                <td className="py-2 pr-4 lx-num text-[var(--txt)]">diskFreePctWarn</td>
                <td className="py-2 px-3 lx-num text-[var(--warn)]">&lt; {th.diskFreePctWarn} %</td>
                <td className="py-2 pl-3 text-[var(--txt2)]">Freier Speicherplatz auf Laufwerken (&lt; 3 % kritisch)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function ReportsDocSection() {
  return (
    <section id="reports" className="lx-panel acc mt-6" aria-label="Reports Dokumentation">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <span className="lx-label acc mb-1">Hub-Dokumentation</span>
          <h2>Reports: JSON-Feed, Export-Skript, Lesestatus &amp; API</h2>
        </div>
        <Link href="/reports" className="lx-link">
          Zu den Reports (/reports) →
        </Link>
      </div>

      <p className="text-[14px] text-[var(--txt2)] max-w-3xl mb-5">
        Die Seite <code className="text-[var(--txt)]">/reports</code> bündelt Markdown-Reports von Agents über{' '}
        <code className="text-[var(--txt)]">{'${HUB_BASE}/reports.json'}</code> (60 s Cache), speichert den
        Lesestatus lokal in SQLite (<code className="text-[var(--txt)]">report_reads</code>) und zeigt auf der
        Startseite eine kompakte Hinweiszeile, solange ungelesene Reports vorhanden sind.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        <div className="bg-[var(--n1)] border border-[var(--line)] p-4">
          <span className="lx-label mb-2">1. Export-Skript &amp; Cron</span>
          <ol className="text-[13px] text-[var(--txt2)] space-y-1.5 pl-4 list-decimal mb-3">
            <li>Liest konfigurierte Markdown-Quellen read-only und filtert Secret-Zeilen (<code className="text-[var(--txt)]">[entfernt]</code>).</li>
            <li>Extrahiert stabile SHA-1-ID, Titel (<code className="text-[var(--txt)]"># </code>), Datum (<code className="text-[var(--txt)]">JJJJ-MM-TT</code>), Kurzfassung und Markdown (max. 200 KB).</li>
            <li>Schreibt atomar (Temp + Rename) nach <code className="text-[var(--txt)]">/var/www/home/reports.json</code>, neueste zuerst.</li>
          </ol>
          <pre className="lx-num text-[12px] text-[var(--txt2)] m-0 overflow-x-auto leading-relaxed">{`*/10 * * * * /usr/bin/python3 /opt/hub-reports/export_reports.py \\
  /var/www/home/reports.json >> /var/log/reports_export.log 2>&1`}</pre>
        </div>

        <div className="bg-[var(--n1)] border border-[var(--line)] p-4">
          <span className="lx-label mb-2">2. Hub-API &amp; Lesestatus</span>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--line2)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--dim)]">
                  <th className="py-1.5 pr-3 font-medium">Endpunkt</th>
                  <th className="py-1.5 pl-2 font-medium">Funktion</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[var(--line)]">
                  <td className="py-1.5 pr-3 lx-num text-[var(--txt)] whitespace-nowrap">GET /api/reports</td>
                  <td className="py-1.5 pl-2 text-[var(--txt2)]">Liste ohne Markdown + Quellen-Zähler (60 s Cache)</td>
                </tr>
                <tr className="border-b border-[var(--line)]">
                  <td className="py-1.5 pr-3 lx-num text-[var(--txt)] whitespace-nowrap">GET /api/reports/[id]</td>
                  <td className="py-1.5 pl-2 text-[var(--txt2)]">Einzelner Report inkl. Markdown &amp; Lesestatus</td>
                </tr>
                <tr className="border-b border-[var(--line)]">
                  <td className="py-1.5 pr-3 lx-num text-[var(--txt)] whitespace-nowrap">POST /api/reports/[id]/read</td>
                  <td className="py-1.5 pl-2 text-[var(--txt2)]">Als gelesen markieren (<code className="text-[var(--txt)]">report_reads</code>)</td>
                </tr>
                <tr>
                  <td className="py-1.5 pr-3 lx-num text-[var(--txt)] whitespace-nowrap">DELETE /api/reports/[id]/read</td>
                  <td className="py-1.5 pl-2 text-[var(--txt2)]">Als ungelesen markieren</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="bg-[var(--n1)] border border-[var(--line)] p-4">
        <span className="lx-label mb-2">3. Feed-Schema (reports.json)</span>
        <pre className="lx-num text-[12px] text-[var(--txt2)] m-0 overflow-x-auto leading-relaxed">{`{
  "generated": "2026-12-15T01:00:00Z",
  "sources": [{ "id": "upgrade-scout", "label": "Upgrade-Scout", "author": "Agent", "count": 1 }],
  "reports": [{ "id": "…", "source": "upgrade-scout", "label": "Upgrade-Scout", "author": "Agent", "title": "…", "date": "2026-12-15", "mtime": "…", "summary": "…", "markdown": "…" }]
}`}</pre>
      </div>
    </section>
  );
}

export default function DocsPage() {
  const site = useSiteConfig();
  const docsUrl = (site.docsUrl || site.urls?.docsUrl || '').trim();
  const docsLabel = site.nav?.docsLabel || 'Docs';
  const docsMeta = site.nav?.docsMeta || 'Lab-Doku & Bibliothek';
  const [view, setView] = useState('library');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'pc-telemetry' || window.location.hash === '#pc-telemetry') {
      setView('pc-telemetry');
    } else if (tab === 'reports' || window.location.hash === '#reports') {
      setView('reports');
    }
  }, []);

  if (!docsUrl) {
    return (
      <div className="lx-wrap overflow-y-auto">
        <header className="lx-head">
          <div>
            <h1>{docsLabel}</h1>
            <span className="lx-sub">{docsMeta}</span>
          </div>
        </header>

        <section className="lx-panel acc" aria-label="Docs konfigurieren">
          <span className="lx-label acc mb-2">Konfiguration fehlt</span>
          <h2 className="mb-2">Keine Dokumentations-URL hinterlegt</h2>
          <p className="text-[14px] text-[var(--txt2)] max-w-2xl mb-4">
            Hinterlege die Adresse deiner MkDocs- oder Markdown-Bibliothek in{' '}
            <code className="text-[var(--txt)]">config/site.json</code> unter dem Schlüssel{' '}
            <code className="text-[var(--txt)]">docsUrl</code>. Danach wird die Dokumentation hier direkt über die volle Höhe eingebettet.
          </p>

          <div className="bg-[var(--n1)] border border-[var(--line)] p-4 mb-4 overflow-x-auto">
            <pre className="lx-num text-[13px] text-[var(--txt2)] m-0 leading-relaxed">{`{
  "docsUrl": "http://docs.example.internal:8070/"
}`}</pre>
          </div>

          <div className="lx-note">
            <Wrench size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Falls <code className="text-[var(--txt)]">config/site.json</code> noch nicht existiert, kopiere zuerst{' '}
              <code className="text-[var(--txt)]">config/site.example.json</code> nach{' '}
              <code className="text-[var(--txt)]">config/site.json</code> (oder setze die Umgebungsvariable{' '}
              <code className="text-[var(--txt)]">SITE_CONFIG</code>).
            </span>
          </div>
        </section>

        <PcTelemetryDocSection thresholds={site.pc?.thresholds} />
        <ReportsDocSection />
      </div>
    );
  }

  const hostLabel = docsUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="bg-[var(--n2)] border-b border-[var(--line)] px-4 sm:px-6 min-h-12 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <BookMarked size={16} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
          <h1 className="text-[15px] font-semibold tracking-normal text-[var(--txt)] truncate">
            {docsLabel}
          </h1>
          <div className="flex items-center gap-1 ml-1" role="tablist" aria-label="Dokumentations-Ansicht">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'library'}
              onClick={() => setView('library')}
              className={`lx-chip !min-h-[30px] !px-2.5 text-[12px] ${view === 'library' ? 'on' : ''}`}
            >
              <span>Bibliothek</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'pc-telemetry'}
              onClick={() => setView('pc-telemetry')}
              className={`lx-chip !min-h-[30px] !px-2.5 text-[12px] ${view === 'pc-telemetry' ? 'on' : ''}`}
            >
              <Monitor size={13} strokeWidth={1.6} aria-hidden="true" />
              <span>PC-Telemetrie</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'reports'}
              onClick={() => setView('reports')}
              className={`lx-chip !min-h-[30px] !px-2.5 text-[12px] ${view === 'reports' ? 'on' : ''}`}
            >
              <FileText size={13} strokeWidth={1.6} aria-hidden="true" />
              <span>Reports</span>
            </button>
          </div>
          {view === 'library' && (
            <>
              <span className="hidden lg:inline text-[var(--dim)]" aria-hidden="true">·</span>
              <span className="hidden lg:inline lx-num text-[12px] text-[var(--dim)] truncate">
                {hostLabel}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {view === 'library' && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] text-[var(--dim)]">
              <Search size={13} strokeWidth={1.6} aria-hidden="true" />
              <span>Suche in der Doku:</span>
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--n3)] border border-[var(--line2)] text-[var(--txt2)]">S</kbd>
              <span>oder</span>
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--n3)] border border-[var(--line2)] text-[var(--txt2)]">/</kbd>
              <span>im Dokument</span>
            </span>
          )}

          <a
            href={docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-track="docs-open-external"
            className="lx-btn !min-h-[32px] !py-1 !px-3 text-[13px]"
          >
            <span>In neuem Tab öffnen</span>
            <ExternalLink size={13} strokeWidth={1.6} aria-hidden="true" />
          </a>
        </div>
      </div>

      {view === 'pc-telemetry' ? (
        <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--n1)]">
          <div className="lx-wrap !pt-4">
            <PcTelemetryDocSection thresholds={site.pc?.thresholds} />
          </div>
        </div>
      ) : view === 'reports' ? (
        <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--n1)]">
          <div className="lx-wrap !pt-4">
            <ReportsDocSection />
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 relative bg-[var(--n1)]">
          <iframe
            src={docsUrl}
            title={docsMeta}
            className="w-full h-full border-0 block"
            loading="eager"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
    </div>
  );
}
