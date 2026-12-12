'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  RefreshCw,
  MousePointerClick,
  Eye,
  Network,
  AlertCircle,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { LoadingState, ErrorState } from '@/components/States';
import { SystemSubnav } from '@/components/SystemSubnav';
import { useSiteConfig } from '@/components/SiteConfigProvider';

const DAY_OPTIONS = [
  { key: 1, label: '1 Tag' },
  { key: 7, label: '7 Tage' },
  { key: 30, label: '30 Tage' },
];

const SRC_FILTERS = [
  { key: 'all', label: 'Alle Quellen' },
  { key: 'human', label: 'Mensch (LAN/CF/Extern)' },
  { key: 'unused', label: '0 LAN-Traffic' },
];

function fmtBytes(bytes) {
  if (bytes == null || !Number.isFinite(bytes)) return '0 B';
  const abs = Math.abs(bytes);
  if (abs >= 1024 ** 4) return `${(bytes / 1024 ** 4).toFixed(2).replace('.', ',')} TB`;
  if (abs >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (abs >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
  if (abs >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${Math.round(bytes)} B`;
}

function fmtRelTime(iso) {
  if (!iso) return '-';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return 'gerade';
  if (s < 3600) return `vor ${Math.round(s / 60)} min`;
  if (s < 172800) return `vor ${Math.round(s / 3600)} h`;
  return `vor ${Math.round(s / 86400)} T`;
}

export default function UsagePage() {
  const site = useSiteConfig();
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hostFilter, setHostFilter] = useState('all');
  const [srcFilter, setSrcFilter] = useState('all');

  const hostFilters = useMemo(() => {
    const serverHosts = (site.lab?.hosts || [])
      .filter((h) => h.type === 'gpu_server' || h.type === 'linux')
      .map((h) => ({ key: h.id, label: h.name }));
    return [{ key: 'all', label: 'Alle Hosts' }, ...serverHosts];
  }, [site]);

  const load = useCallback(async (d = days) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/usage/summary?days=${d}`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      setData(j);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, [days]);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const services = useMemo(() => {
    const list = data?.traffic?.services || [];
    return list.filter((s) => {
      if (hostFilter !== 'all' && s.host !== hostFilter) return false;
      if (srcFilter === 'human') return s.bytesHuman > 0 || s.connectionsHuman > 0;
      if (srcFilter === 'unused') return s.listening && s.bytesHuman === 0 && s.connectionsHuman === 0;
      return true;
    });
  }, [data, hostFilter, srcFilter]);

  const unusedByGroup = useMemo(() => {
    const map = new Map();
    for (const item of data?.unusedAreas || []) {
      const g = item.group || 'Sonstige';
      if (!map.has(g)) map.set(g, []);
      map.get(g).push(item);
    }
    return [...map.entries()];
  }, [data]);

  if (!data && !error) return <LoadingState title="Nutzung" label="Nutzungsdaten werden geladen …" />;
  if (error && !data) return <ErrorState error={error} onRetry={() => load(days)} />;

  const topAreas = data?.topAreas || [];
  const topPages = data?.topPages || [];
  const maxAreaCount = Math.max(...topAreas.map((a) => a.count), 1);
  const maxPageViews = Math.max(...topPages.map((p) => p.views + p.interactions), 1);
  const allServices = data?.traffic?.services || [];
  const activeServicesCount = allServices.filter((s) => s.bytesHuman > 0 || s.connectionsHuman > 0).length;
  const unusedServicesCount = (data?.traffic?.unusedServices || []).length;

  return (
    <div>
      <SystemSubnav />

      <header className="lx-head">
        <div>
          <h1>Nutzung</h1>
          <span className="lx-sub">
            Hub-Flächen &amp; Dienst-Traffic aus Prometheus · letzte{' '}
            <span className="lx-num">{days}</span> {days === 1 ? 'Tag' : 'Tage'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Zeitraum">
            {DAY_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                data-track="usage-range-select"
                aria-pressed={days === opt.key}
                onClick={() => setDays(opt.key)}
                className={`lx-chip ${days === opt.key ? 'on' : ''}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-track="usage-refresh"
            onClick={() => load(days)}
            disabled={busy}
            className="lx-btn icon"
            aria-label="Nutzung aktualisieren"
            title="Aktualisieren"
          >
            <RefreshCw size={15} strokeWidth={1.6} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Kennzahlen-Reihe */}
      <div className="lx-stat-row mb-6">
        <div className="lx-stat-item">
          <div className="lx-stat-val text-[var(--acc)]">{data.pageViews}</div>
          <span className="lx-meta inline-flex items-center gap-1">
            <Eye size={12} strokeWidth={1.6} aria-hidden="true" />
            <span>Seitenaufrufe</span>
          </span>
        </div>
        <div className="lx-stat-item">
          <div className="lx-stat-val text-[var(--acc2)]">{data.interactions}</div>
          <span className="lx-meta inline-flex items-center gap-1">
            <MousePointerClick size={12} strokeWidth={1.6} aria-hidden="true" />
            <span>Flächen-Klicks</span>
          </span>
        </div>
        <div className="lx-stat-item">
          <div className="lx-stat-val">
            {topAreas.length}
            <span className="text-[14px] text-[var(--dim)]">/{data.knownAreasCount}</span>
          </div>
          <span className="lx-meta">Aktive Flächen</span>
        </div>
        <div className="lx-stat-item">
          <div className="lx-stat-val">
            <span className="text-[var(--up)]">{activeServicesCount}</span>
            <span className="text-[14px] text-[var(--dim)]"> / {unusedServicesCount} still</span>
          </div>
          <span className="lx-meta">Dienste (LAN-Traffic)</span>
        </div>
      </div>

      {/* 01 Hub-Flächen & Seitenaufrufe */}
      <section aria-label="Hub-Flächen und Seiten">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">01</span>
            <span>Top-Flächen &amp; Seiten</span>
          </h2>
          <div className="flex items-center gap-3 text-[12px] text-[var(--dim)]">
            <span className="inline-flex items-center gap-1">
              <Monitor size={13} strokeWidth={1.6} aria-hidden="true" />
              <span className="lx-num">{data.byClient?.desktop ?? 0}</span> Desktop
            </span>
            <span className="inline-flex items-center gap-1">
              <Smartphone size={13} strokeWidth={1.6} aria-hidden="true" />
              <span className="lx-num">{data.byClient?.mobile ?? 0}</span> Mobil
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Top-Flächen */}
          <article className="lx-panel acc">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="flex items-center gap-2">
                <BarChart3 size={16} strokeWidth={1.6} className="text-[var(--acc)]" aria-hidden="true" />
                <span>Top-Flächen (Klicks)</span>
              </h3>
              <span className="lx-meta">{topAreas.length} genutzt</span>
            </div>

            {topAreas.length === 0 ? (
              <p className="text-[14px] text-[var(--dim)] py-2">
                Noch keine Flächen-Klicks im Zeitraum erfasst.
              </p>
            ) : (
              <ul className="lx-list">
                {topAreas.slice(0, 15).map((item) => (
                  <li key={item.area} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-2 text-[14px] mb-1">
                      <div className="min-w-0">
                        <span className="text-[var(--txt)] font-medium">{item.label}</span>
                        <span className="lx-meta ml-2">{item.area}</span>
                      </div>
                      <span className="lx-num text-[var(--txt)] shrink-0">
                        {item.count}
                        <span className="text-[11px] text-[var(--dim)] ml-2">{fmtRelTime(item.lastSeen)}</span>
                      </span>
                    </div>
                    <div className="lx-bar">
                      <i style={{ width: `${Math.max(4, Math.round((item.count / maxAreaCount) * 100))}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>

          {/* Seitenaufrufe */}
          <article className="lx-block">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="flex items-center gap-2">
                <Eye size={16} strokeWidth={1.6} className="text-[var(--txt2)]" aria-hidden="true" />
                <span>Seitenaufrufe</span>
              </h3>
              <span className="lx-meta">{topPages.length} Seiten</span>
            </div>

            {topPages.length === 0 ? (
              <p className="text-[14px] text-[var(--dim)] py-2">
                Noch keine Seitenaufrufe im Zeitraum erfasst.
              </p>
            ) : (
              <ul className="lx-list">
                {topPages.map((p) => {
                  const total = p.views + p.interactions;
                  return (
                    <li key={p.path} className="py-2.5">
                      <div className="flex items-baseline justify-between gap-2 text-[14px] mb-1">
                        <span className="lx-num text-[var(--txt)] font-medium">{p.path}</span>
                        <span className="lx-num text-[13px] text-[var(--txt2)] shrink-0">
                          {p.views} Aufrufe · {p.interactions} Klicks
                        </span>
                      </div>
                      <div className="lx-bar">
                        <i style={{ width: `${Math.max(4, Math.round((total / maxPageViews) * 100))}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        </div>
      </section>

      {/* 02 Ungenutzte Flächen */}
      <section className="lx-sec" aria-label="Ungenutzte Flächen">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">02</span>
            <span>Ungenutzte Flächen (0 Klicks in {days} {days === 1 ? 'Tag' : 'Tagen'})</span>
          </h2>
          <span className="lx-meta">{(data.unusedAreas || []).length} Flächen</span>
        </div>

        {unusedByGroup.length === 0 ? (
          <div className="lx-note">
            <span>Alle registrierten Flächen wurden im gewählten Zeitraum genutzt.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {unusedByGroup.map(([group, items]) => (
              <article key={group} className="lx-block">
                <div className="flex items-center justify-between mb-2">
                  <span className="lx-label">{group}</span>
                  <span className="lx-num text-[12px] text-[var(--dim)]">{items.length}</span>
                </div>
                <ul className="lx-list">
                  {items.map((item) => (
                    <li key={item.area} className="py-1.5 flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="text-[var(--txt2)] truncate">{item.label}</span>
                      <span className="lx-num text-[11px] text-[var(--dim)] shrink-0">{item.path}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 03 Traffic pro Dienst (Prometheus lab_port_*) */}
      <section className="lx-sec" aria-label="Traffic pro Dienst">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">03</span>
            <span>Traffic pro Dienst (Prometheus)</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {hostFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={hostFilter === f.key}
                onClick={() => setHostFilter(f.key)}
                className={`lx-chip ${hostFilter === f.key ? 'on' : ''}`}
              >
                {f.label}
              </button>
            ))}
            {SRC_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={srcFilter === f.key}
                onClick={() => setSrcFilter(f.key)}
                className={`lx-chip ${srcFilter === f.key ? 'on' : ''}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {data.trafficError ? (
          <div className="lx-note">
            <AlertCircle size={16} strokeWidth={1.6} className="text-[var(--down)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>Prometheus-Traffic nicht verfügbar: {data.trafficError}</span>
          </div>
        ) : services.length === 0 ? (
          <div className="lx-note">
            <Network size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>Keine Dienste für diesen Filter gefunden.</span>
          </div>
        ) : (
          <div className="lx-block overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--dim)] text-[11px] uppercase tracking-wider">
                  <th className="py-2 pr-3 font-medium">Dienst</th>
                  <th className="py-2 px-2 font-medium">Host : Port</th>
                  <th className="py-2 px-2 font-medium text-right">Aktiv</th>
                  <th className="py-2 px-2 font-medium text-right">Verb. (Mensch / Ges.)</th>
                  <th className="py-2 px-2 font-medium text-right">LAN / Extern</th>
                  <th className="py-2 px-2 font-medium text-right">Maschine</th>
                  <th className="py-2 pl-2 font-medium">Quellen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {services.map((s) => {
                  const srcEntries = Object.entries(s.bySrc || {}).filter(
                    ([, v]) => v.connections > 0 || v.bytesIn > 0 || v.bytesOut > 0 || v.active > 0
                  );
                  const isHumanActive = s.bytesHuman > 0 || s.connectionsHuman > 0;
                  return (
                    <tr key={`${s.host}-${s.port}-${s.service}`} className="hover:bg-[var(--raise)]/40">
                      <td className="py-2.5 pr-3 font-medium text-[var(--txt)]">
                        <span className="inline-flex items-center gap-2">
                          <span className={`lx-led ${s.up ? 'up' : 'down'}`} aria-hidden="true" />
                          <span>{s.service}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2 lx-num text-[var(--txt2)] whitespace-nowrap">
                        {s.host}:{s.port}
                      </td>
                      <td className="py-2.5 px-2 lx-num text-right text-[var(--txt2)]">
                        {s.activeConnections}
                      </td>
                      <td className="py-2.5 px-2 lx-num text-right whitespace-nowrap">
                        <span className={isHumanActive ? 'text-[var(--acc2)] font-medium' : 'text-[var(--dim)]'}>
                          {s.connectionsHuman}
                        </span>
                        <span className="text-[var(--dim)]"> / {s.connectionsTotal}</span>
                      </td>
                      <td className="py-2.5 px-2 lx-num text-right whitespace-nowrap">
                        <span className={isHumanActive ? 'text-[var(--txt)] font-medium' : 'text-[var(--dim)]'}>
                          {fmtBytes(s.bytesHuman)}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 lx-num text-right text-[var(--dim)] whitespace-nowrap">
                        {fmtBytes(s.bytesMachine)}
                      </td>
                      <td className="py-2.5 pl-2">
                        <div className="flex flex-wrap gap-1">
                          {srcEntries.length === 0 ? (
                            <span className="lx-tag">kein Traffic</span>
                          ) : (
                            srcEntries.map(([src, vals]) => (
                              <span
                                key={src}
                                className={`lx-tag ${['lan', 'cloudflare', 'extern'].includes(src) ? 'acc2' : ''}`}
                                title={`${src}: ${vals.connections} Verb., in ${fmtBytes(vals.bytesIn)}, out ${fmtBytes(vals.bytesOut)}`}
                              >
                                {src}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
