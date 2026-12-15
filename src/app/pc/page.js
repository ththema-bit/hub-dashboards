'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cpu,
  Fan,
  Gauge,
  HardDrive,
  MemoryStick,
  Monitor,
  Network,
  Power,
  RefreshCw,
  Thermometer,
  Zap,
} from 'lucide-react';
import { LoadingState, ErrorState } from '@/components/States';
import { SystemSubnav } from '@/components/SystemSubnav';
import { LabDetailChart } from '@/components/LabCharts';
import { useSiteConfig } from '@/components/SiteConfigProvider';

const AUTO_REFRESH_MS = 10000;
const HISTORY_REFRESH_MS = 30000;

const RANGES = [
  { key: '1h', label: '1h' },
  { key: '6h', label: '6h' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
];

function fmtBytes(bytes) {
  if (bytes == null || !Number.isFinite(bytes)) return '–';
  const abs = Math.abs(bytes);
  if (abs >= 1024 ** 4) return `${(bytes / 1024 ** 4).toFixed(2).replace('.', ',')} TB`;
  if (abs >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (abs >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  if (abs >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${Math.round(bytes)} B`;
}

function fmtBytesPerSec(bps) {
  if (bps == null || !Number.isFinite(bps)) return '–';
  const abs = Math.abs(bps);
  if (abs >= 1024 ** 3) return `${(bps / 1024 ** 3).toFixed(2).replace('.', ',')} GB/s`;
  if (abs >= 1024 ** 2) return `${(bps / 1024 ** 2).toFixed(1).replace('.', ',')} MB/s`;
  if (abs >= 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${Math.round(bps)} B/s`;
}

function fmtBitrate(bps) {
  if (bps == null || !Number.isFinite(bps)) return '–';
  const mbps = bps / 1e6;
  if (mbps >= 100) return `${mbps.toFixed(0)} Mbit/s`;
  if (mbps >= 1) return `${mbps.toFixed(1).replace('.', ',')} Mbit/s`;
  const kbps = bps / 1e3;
  if (kbps >= 1) return `${kbps.toFixed(0)} kbit/s`;
  return `${Math.round(bps)} bit/s`;
}

function fmtUptime(sec) {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '–';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} m`;
  return `${m} min`;
}

function fmtAgo(sec) {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return null;
  if (sec < 60) return 'weniger als 1 Min.';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} ${d === 1 ? 'Tag' : 'Tagen'}${h > 0 ? ` ${h} Std.` : ''}`;
  if (h > 0) return `${h} Std.${m > 0 ? ` ${m} Min.` : ''}`;
  return `${m} Min.`;
}

function fmtTemp(v) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${v.toFixed(1).replace('.', ',')} °C`;
}

function fmtWatt(v) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${Math.round(v)} W`;
}

function fmtClockGhz(mhz) {
  if (mhz == null || !Number.isFinite(mhz)) return '–';
  return `${(mhz / 1000).toFixed(2).replace('.', ',')} GHz`;
}

function levelColor(level) {
  if (level === 'crit') return 'text-[var(--down)]';
  if (level === 'warn') return 'text-[var(--warn)]';
  return 'text-[var(--txt)]';
}

function levelBarClass(level) {
  if (level === 'crit') return 'down';
  if (level === 'warn') return 'warn';
  return '';
}

function levelCardState(level) {
  if (level === 'crit') return 'down';
  if (level === 'warn') return 'warn';
  return 'up';
}

function tempPct(tempC, min = 20, max = 105) {
  if (tempC == null || !Number.isFinite(tempC)) return 0;
  return Math.min(100, Math.max(0, ((tempC - min) / (max - min)) * 100));
}

export default function PcPage() {
  const site = useSiteConfig();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [range, setRange] = useState('1h');
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(null);
  const [coresOpen, setCoresOpen] = useState(false);

  const lastFetchRef = useRef(0);

  const loadSnapshot = useCallback(async ({ manual = false } = {}) => {
    if (manual) setRefreshing(true);
    try {
      const res = await fetch(`/api/pc${manual ? '?refresh=1' : ''}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
      setError(null);
      lastFetchRef.current = Date.now();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadHistory = useCallback(async (selectedRange, { manual = false } = {}) => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const params = new URLSearchParams({ range: selectedRange });
      if (manual) params.set('refresh', '1');
      const res = await fetch(`/api/pc/history?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || `HTTP ${res.status}`);
      setHistory(json);
    } catch (e) {
      setHistoryError(e.message);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // Auto-Refresh alle 10 s nur wenn Tab sichtbar
  useEffect(() => {
    loadSnapshot();
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadSnapshot();
      }
    }, AUTO_REFRESH_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchRef.current >= AUTO_REFRESH_MS) {
        loadSnapshot();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadSnapshot]);

  useEffect(() => {
    loadHistory(range);
  }, [range, loadHistory]);

  useEffect(() => {
    if (range !== '1h') return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadHistory('1h');
      }
    }, HISTORY_REFRESH_MS);
    return () => clearInterval(id);
  }, [range, loadHistory]);

  if (loading && !data) {
    return (
      <div>
        <SystemSubnav />
        <LoadingState title="PC-Telemetrie" label="Sensordaten werden aus Prometheus geladen …" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div>
        <SystemSubnav />
        <ErrorState error={`Prometheus nicht erreichbar (${error})`} onRetry={() => loadSnapshot({ manual: true })} />
      </div>
    );
  }

  const pcName = data?.name || site.pc?.name || 'PC';
  const online = Boolean(data?.online);
  const thresholds = data?.thresholds || site.pc?.thresholds || {
    cpuTempWarn: 85,
    cpuTempCrit: 92,
    gpuHotspotWarn: 90,
    gpuHotspotCrit: 100,
    ssdTempWarn: 65,
    diskFreePctWarn: 10,
  };
  const warnings = data?.warnings || [];
  const hasCrit = warnings.some((w) => w.level === 'crit');
  const fetchedTime = data?.fetchedAt
    ? new Date(data.fetchedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '–';

  const agoText = fmtAgo(data?.lastSeenAgoSec);
  const lastSeenLabel = data?.lastSeenAt
    ? new Date(data.lastSeenAt).toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const cpu = data?.cpu || null;
  const gpu = data?.gpu || null;
  const ram = data?.ram || null;
  const storage = data?.storage || { drives: [], volumes: [] };
  const network = data?.network || { adapters: [] };
  const fans = data?.fans || { board: [], gpu: [], all: [], boardTemps: [] };

  const storageWarn =
    (storage.drives || []).some((d) => d.tempWarn || d.freeWarn) ||
    (storage.volumes || []).some((v) => v.warn);
  const storageCrit = (storage.volumes || []).some((v) => v.freePct != null && v.freePct < 3);

  return (
    <div>
      <SystemSubnav />

      {/* Seitenkopf */}
      <header className="lx-head">
        <div className="min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1>{pcName}</h1>
            <span className={`lx-tag ${online ? 'acc2' : ''}`}>
              <span className={`lx-led ${online ? 'up' : ''}`} aria-hidden="true" />
              <span>{online ? 'Online' : 'Aus'}</span>
            </span>
            {online && warnings.length > 0 && (
              <span className={`lx-tag ${hasCrit ? 'down' : 'warn'}`}>
                <AlertTriangle size={11} strokeWidth={1.8} aria-hidden="true" />
                <span>{warnings.length} {warnings.length === 1 ? 'Warnung' : 'Warnungen'}</span>
              </span>
            )}
          </div>
          <span className="lx-sub">
            {online ? (
              <>
                {data.uptimeSec != null && (
                  <>Uptime <span className="lx-num">{fmtUptime(data.uptimeSec)}</span> · </>
                )}
                {data.totalPowerW != null && (
                  <>CPU+GPU <span className="lx-num text-[var(--txt)]">{fmtWatt(data.totalPowerW)}</span> · </>
                )}
                Stand <span className="lx-num">{fetchedTime}</span> · Auto-Refresh 10 s
              </>
            ) : (
              <>
                PC aus{agoText ? `, zuletzt gesehen vor ${agoText}` : ''} · Stand{' '}
                <span className="lx-num">{fetchedTime}</span> · Auto-Refresh 10 s
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {online && data.totalPowerW != null && (
            <div className="text-right">
              <div className="lx-label">Gesamt CPU+GPU</div>
              <div className="lx-num text-[22px] font-semibold text-[var(--txt)] leading-tight">
                {fmtWatt(data.totalPowerW)}
              </div>
            </div>
          )}
          <button
            type="button"
            data-track="pc-refresh"
            onClick={() => {
              loadSnapshot({ manual: true });
              loadHistory(range, { manual: true });
            }}
            disabled={refreshing}
            className="lx-btn primary"
          >
            <RefreshCw size={15} strokeWidth={1.6} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{refreshing ? 'Lädt …' : 'Aktualisieren'}</span>
          </button>
        </div>
      </header>

      {/* Zustand: PC aus */}
      {!online && (
        <section className="lx-panel mb-6" aria-label="PC ist aus">
          <div className="flex items-start gap-3">
            <Power size={22} strokeWidth={1.6} className="text-[var(--dim)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="lx-label mb-1">Workstation offline</span>
              <h2>
                {pcName} ist aus{agoText ? `, zuletzt gesehen vor ${agoText}` : ''}
              </h2>
              <p className="text-[14px] text-[var(--txt2)] mt-2 max-w-2xl">
                {lastSeenLabel ? (
                  <>
                    Letzter erfolgreicher Scrape am <span className="lx-num text-[var(--txt)]">{lastSeenLabel}</span>.{' '}
                  </>
                ) : (
                  'In den letzten 7 Tagen wurden keine aktiven Metriken empfangen. '
                )}
                Sobald der PC eingeschaltet wird und <code className="text-[var(--txt)]">windows_exporter</code> /{' '}
                <code className="text-[var(--txt)]">OhmGraphite</code> laufen, erscheinen alle Live-Werte automatisch.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/lab" className="lx-link">Zur Lab-Übersicht →</Link>
                <Link href="/docs?tab=pc-telemetry" className="lx-link">Setup-Doku ansehen →</Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Zustand: Online */}
      {online && (
        <>
          {/* Rahmenlose Kennzahlen-Reihe */}
          <section className="lx-stat-row mb-6" aria-label="PC-Überblick">
            <div className="lx-stat-item">
              <div className={`lx-stat-val ${levelColor(cpu?.tempLevel)}`}>
                {cpu?.tempC != null ? fmtTemp(cpu.tempC) : '–'}
              </div>
              <span className="lx-meta">
                CPU · <span className="lx-num">{cpu?.loadPct != null ? `${Math.round(cpu.loadPct)}%` : '–'}</span>
                {cpu?.powerW != null ? <> · <span className="lx-num">{fmtWatt(cpu.powerW)}</span></> : ''}
              </span>
            </div>

            <div className="lx-stat-item">
              <div className={`lx-stat-val ${levelColor(gpu?.hotspotLevel)}`}>
                {gpu?.tempC != null ? fmtTemp(gpu.tempC) : '–'}
              </div>
              <span className="lx-meta">
                GPU · <span className="lx-num">{gpu?.loadPct != null ? `${Math.round(gpu.loadPct)}%` : '–'}</span>
                {gpu?.hotspotC != null ? <> · HS <span className="lx-num">{Math.round(gpu.hotspotC)} °C</span></> : ''}
              </span>
            </div>

            <div className="lx-stat-item">
              <div className="lx-stat-val">
                {data.totalPowerW != null ? fmtWatt(data.totalPowerW) : '–'}
              </div>
              <span className="lx-meta">
                CPU <span className="lx-num">{fmtWatt(cpu?.powerW)}</span> + GPU{' '}
                <span className="lx-num">{fmtWatt(gpu?.powerW)}</span>
              </span>
            </div>

            <div className="lx-stat-item">
              <div className={`lx-stat-val ${ram?.usedPct > 92 ? 'text-[var(--warn)]' : ''}`}>
                {ram?.usedPct != null ? `${Math.round(ram.usedPct)}%` : '–'}
              </div>
              <span className="lx-meta">
                RAM · <span className="lx-num">{fmtBytes(ram?.usedBytes)} / {fmtBytes(ram?.totalBytes)}</span>
              </span>
            </div>

            <div className="lx-stat-item">
              <div className={`lx-stat-val ${hasCrit ? 'text-[var(--down)]' : warnings.length ? 'text-[var(--warn)]' : 'text-[var(--up)]'}`}>
                {warnings.length}
              </div>
              <span className="lx-meta truncate" title={warnings.map((w) => w.text).join(' · ')}>
                {warnings.length ? warnings[0].text : 'Alle Schwellen OK'}
              </span>
            </div>
          </section>

          {/* Aktive Warnungen */}
          {warnings.length > 0 && (
            <section
              className="lx-block mb-6"
              data-st={hasCrit ? 'down' : 'warn'}
              aria-label="Aktive Schwellen-Warnungen"
            >
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle
                  size={16}
                  strokeWidth={1.8}
                  className={hasCrit ? 'text-[var(--down)]' : 'text-[var(--warn)]'}
                  aria-hidden="true"
                />
                <h3>Aktive Warnungen ({warnings.length})</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {warnings.map((w) => (
                  <span key={w.key} className={`lx-tag ${w.level === 'crit' ? 'down' : 'warn'}`}>
                    {w.text}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* 01 Live-Sensoren: 6 Kacheln (CPU, GPU, RAM, Speicher, Netz, Lüfter) */}
          <section className="mb-6" aria-label="Hardware-Kacheln">
            <div className="lx-sec-head">
              <h2 className="lx-sec-title">
                <span className="lx-sec-num" aria-hidden="true">01</span>
                <span>Hardware &amp; Sensoren</span>
              </h2>
              <span className="lx-meta">
                Schwellen: CPU {thresholds.cpuTempWarn}/{thresholds.cpuTempCrit} °C · GPU HS{' '}
                {thresholds.gpuHotspotWarn}/{thresholds.gpuHotspotCrit} °C · SSD {thresholds.ssdTempWarn} °C · Frei &lt;{' '}
                {thresholds.diskFreePctWarn}%
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Kachel 1: CPU */}
              <article className="lx-block flex flex-col gap-4 min-w-0" data-st={levelCardState(cpu?.tempLevel)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Cpu size={18} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
                      <h3>CPU</h3>
                    </div>
                    <span className="lx-meta truncate mt-0.5" title={cpu?.name || 'CPU'}>
                      {cpu?.name || 'CPU'}
                      {cpu?.coreCount ? ` · ${cpu.coreCount} Threads` : ''}
                    </span>
                  </div>
                  {cpu?.tempC != null && (
                    <span className={`lx-tag shrink-0 ${cpu.tempLevel === 'crit' ? 'down' : cpu.tempLevel === 'warn' ? 'warn' : 'acc2'}`}>
                      <Thermometer size={11} strokeWidth={1.8} aria-hidden="true" />
                      <span className="lx-num">{fmtTemp(cpu.tempC)}</span>
                    </span>
                  )}
                </div>

                {/* Große Kennzahlen */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <span className="lx-label">Auslastung</span>
                    <div className="lx-num text-[24px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                      {cpu?.loadPct != null ? `${Math.round(cpu.loadPct)}%` : '–'}
                    </div>
                  </div>
                  <div>
                    <span className="lx-label">Tctl/Tdie</span>
                    <div className={`lx-num text-[24px] font-semibold leading-tight mt-0.5 ${levelColor(cpu?.tempLevel)}`}>
                      {cpu?.tempC != null ? `${Math.round(cpu.tempC)} °C` : '–'}
                    </div>
                  </div>
                  <div>
                    <span className="lx-label">Leistung</span>
                    <div className="lx-num text-[24px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                      {fmtWatt(cpu?.powerW)}
                    </div>
                  </div>
                  <div>
                    <span className="lx-label">Takt</span>
                    <div className="lx-num text-[20px] font-semibold text-[var(--txt)] leading-tight mt-1">
                      {fmtClockGhz(cpu?.clockMhz)}
                    </div>
                  </div>
                </div>

                {/* Balken Last & Temperatur */}
                <div className="space-y-2.5">
                  <div>
                    <div className="flex justify-between text-[12px] text-[var(--txt2)] mb-1">
                      <span>CPU-Auslastung</span>
                      <span className="lx-num">{cpu?.loadPct != null ? `${cpu.loadPct.toFixed(1).replace('.', ',')}%` : '–'}</span>
                    </div>
                    <div
                      className={`lx-bar ${cpu?.loadPct > 90 ? 'warn' : ''}`}
                      role="progressbar"
                      aria-label="CPU Auslastung"
                      aria-valuenow={Math.round(cpu?.loadPct || 0)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <i style={{ width: `${Math.min(100, Math.max(0, cpu?.loadPct || 0))}%` }} />
                    </div>
                  </div>

                  {cpu?.tempC != null && (
                    <div>
                      <div className="flex justify-between text-[12px] text-[var(--txt2)] mb-1">
                        <span>
                          Temperatur
                          {cpu.ccdTempC != null ? ` · CCD1 ${fmtTemp(cpu.ccdTempC)}` : ''}
                        </span>
                        <span className={`lx-num ${levelColor(cpu.tempLevel)}`}>{fmtTemp(cpu.tempC)}</span>
                      </div>
                      <div
                        className={`lx-bar plain ${levelBarClass(cpu.tempLevel)}`}
                        role="progressbar"
                        aria-label="CPU Temperatur"
                        aria-valuenow={Math.round(cpu.tempC)}
                        aria-valuemin={20}
                        aria-valuemax={105}
                      >
                        <i style={{ width: `${tempPct(cpu.tempC)}%` }} />
                      </div>
                    </div>
                  )}
                </div>

                {/* Extra-Zeile + Einklappbare Kerne-Ansicht */}
                <div className="pt-3 border-t border-[var(--line)] flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="lx-meta">
                      {cpu?.effectiveClockMhz != null
                        ? <>Effektiv <span className="lx-num text-[var(--txt2)]">{fmtClockGhz(cpu.effectiveClockMhz)}</span></>
                        : 'Kerne'}
                      {cpu?.maxClockMhz != null && cpu.maxClockMhz !== cpu.clockMhz
                        ? <> · Max <span className="lx-num text-[var(--txt2)]">{fmtClockGhz(cpu.maxClockMhz)}</span></>
                        : ''}
                    </span>

                    {cpu?.cores && cpu.cores.length > 0 && (
                      <button
                        type="button"
                        data-track="pc-cores-toggle"
                        onClick={() => setCoresOpen((v) => !v)}
                        aria-expanded={coresOpen}
                        className="lx-btn !min-h-[32px] !px-2.5 text-[12px]"
                      >
                        <span>{coresOpen ? 'Kerne ausblenden' : `Kerne (${cpu.cores.length})`}</span>
                        {coresOpen
                          ? <ChevronUp size={14} strokeWidth={1.8} aria-hidden="true" />
                          : <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />}
                      </button>
                    )}
                  </div>

                  {coresOpen && cpu?.cores && cpu.cores.length > 0 && (
                    <div
                      className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2 pt-1"
                      aria-label="CPU-Last pro Kern"
                    >
                      {cpu.cores.map((c) => (
                        <div key={c.id} className="min-w-0">
                          <div className="flex items-baseline justify-between gap-1 text-[11px] mb-1">
                            <span className="lx-num text-[var(--dim)]">{c.label}</span>
                            <span className={`lx-num ${c.loadPct > 90 ? 'text-[var(--warn)]' : 'text-[var(--txt2)]'}`}>
                              {Math.round(c.loadPct)}%
                            </span>
                          </div>
                          <div className={`lx-bar plain ${c.loadPct > 90 ? 'warn' : ''}`}>
                            <i style={{ width: `${Math.min(100, Math.max(0, c.loadPct))}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>

              {/* Kachel 2: GPU */}
              <article className="lx-block flex flex-col gap-4 min-w-0" data-st={gpu ? levelCardState(gpu.hotspotLevel) : undefined}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Gauge size={18} strokeWidth={1.6} className="text-[var(--acc2)] shrink-0" aria-hidden="true" />
                      <h3>GPU</h3>
                    </div>
                    <span className="lx-meta truncate mt-0.5" title={gpu?.name || 'GPU'}>
                      {gpu?.name || 'Keine GPU-Sensoren aktiv'}
                    </span>
                  </div>
                  {gpu?.hotspotC != null && (
                    <span className={`lx-tag shrink-0 ${gpu.hotspotLevel === 'crit' ? 'down' : gpu.hotspotLevel === 'warn' ? 'warn' : 'acc2'}`}>
                      <span>HS</span>
                      <span className="lx-num">{fmtTemp(gpu.hotspotC)}</span>
                    </span>
                  )}
                </div>

                {!gpu ? (
                  <p className="text-[13px] text-[var(--dim)]">
                    Keine OhmGraphite-GPU-Metriken empfangen.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <span className="lx-label">Last</span>
                        <div className="lx-num text-[24px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                          {gpu.loadPct != null ? `${Math.round(gpu.loadPct)}%` : '–'}
                        </div>
                      </div>
                      <div>
                        <span className="lx-label">Core</span>
                        <div className="lx-num text-[24px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                          {gpu.tempC != null ? `${Math.round(gpu.tempC)} °C` : '–'}
                        </div>
                      </div>
                      <div>
                        <span className="lx-label">Hotspot</span>
                        <div className={`lx-num text-[24px] font-semibold leading-tight mt-0.5 ${levelColor(gpu.hotspotLevel)}`}>
                          {gpu.hotspotC != null ? `${Math.round(gpu.hotspotC)} °C` : '–'}
                        </div>
                      </div>
                      <div>
                        <span className="lx-label">Leistung</span>
                        <div className="lx-num text-[24px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                          {fmtWatt(gpu.powerW)}
                        </div>
                      </div>
                    </div>

                    {/* Balken Last & VRAM */}
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex justify-between text-[12px] text-[var(--txt2)] mb-1">
                          <span>GPU-Auslastung{gpu.d3d3dPct != null ? ` (D3D 3D: ${Math.round(gpu.d3d3dPct)}%)` : ''}</span>
                          <span className="lx-num">{gpu.loadPct != null ? `${Math.round(gpu.loadPct)}%` : '–'}</span>
                        </div>
                        <div
                          className={`lx-bar ${levelBarClass(gpu.hotspotLevel)}`}
                          role="progressbar"
                          aria-label="GPU Auslastung"
                          aria-valuenow={Math.round(gpu.loadPct || 0)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <i style={{ width: `${Math.min(100, Math.max(0, gpu.loadPct || 0))}%` }} />
                        </div>
                      </div>

                      {gpu.vramTotalBytes != null && (
                        <div>
                          <div className="flex justify-between gap-2 text-[12px] text-[var(--txt2)] mb-1">
                            <span>VRAM</span>
                            <span className="lx-num">
                              {fmtBytes(gpu.vramUsedBytes)} / {fmtBytes(gpu.vramTotalBytes)} ({gpu.vramPct != null ? `${Math.round(gpu.vramPct)}%` : '–'})
                            </span>
                          </div>
                          <div
                            className={`lx-bar acc ${gpu.vramPct > 95 ? 'warn' : ''}`}
                            role="progressbar"
                            aria-label="GPU VRAM"
                            aria-valuenow={Math.round(gpu.vramPct || 0)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <i style={{ width: `${Math.min(100, Math.max(0, gpu.vramPct || 0))}%` }} />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Details: Memory Junction, Video Engine, Takte, Lüfter */}
                    <div className="pt-3 border-t border-[var(--line)] grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-[12px]">
                      <div>
                        <span className="text-[var(--dim)] block">Mem Junction</span>
                        <span className="lx-num text-[var(--txt)]">
                          {gpu.memJunctionC != null ? fmtTemp(gpu.memJunctionC) : '–'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--dim)] block">Video / Mem Last</span>
                        <span className="lx-num text-[var(--txt)]">
                          {gpu.videoEnginePct != null ? `${Math.round(gpu.videoEnginePct)}%` : '–'} /{' '}
                          {gpu.memLoadPct != null ? `${Math.round(gpu.memLoadPct)}%` : '–'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--dim)] block">GPU-Lüfter</span>
                        <span className="lx-num text-[var(--txt)]">
                          {gpu.fans && gpu.fans.length > 0
                            ? gpu.fans.map((f) => `${f.rpm}`).join(' / ') + ' RPM'
                            : '–'}
                        </span>
                      </div>
                      {gpu.coreClockMhz != null && (
                        <div>
                          <span className="text-[var(--dim)] block">Core-Takt</span>
                          <span className="lx-num text-[var(--txt)]">{gpu.coreClockMhz} MHz</span>
                        </div>
                      )}
                      {gpu.memClockMhz != null && (
                        <div>
                          <span className="text-[var(--dim)] block">VRAM-Takt</span>
                          <span className="lx-num text-[var(--txt)]">{gpu.memClockMhz} MHz</span>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </article>

              {/* Kachel 3: RAM */}
              <article className="lx-block flex flex-col gap-4 min-w-0" data-st={ram?.usedPct > 92 ? 'warn' : 'up'}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <MemoryStick size={18} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
                      <h3>RAM</h3>
                    </div>
                    <span className="lx-meta mt-0.5">
                      {ram ? `${fmtBytes(ram.availBytes)} verfügbar` : 'Arbeitsspeicher'}
                    </span>
                  </div>
                  {ram?.usedPct != null && (
                    <span className={`lx-tag ${ram.usedPct > 92 ? 'warn' : ''}`}>
                      <span className="lx-num">{ram.usedPct.toFixed(1).replace('.', ',')}%</span>
                    </span>
                  )}
                </div>

                {ram ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="lx-label">Belegt</span>
                        <div className="lx-num text-[24px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                          {fmtBytes(ram.usedBytes)}
                        </div>
                      </div>
                      <div>
                        <span className="lx-label">Gesamt</span>
                        <div className="lx-num text-[24px] font-semibold text-[var(--txt2)] leading-tight mt-0.5">
                          {fmtBytes(ram.totalBytes)}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`lx-bar ${ram.usedPct > 92 ? 'warn' : ''}`}
                      role="progressbar"
                      aria-label="RAM Belegung"
                      aria-valuenow={Math.round(ram.usedPct || 0)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <i style={{ width: `${Math.min(100, Math.max(0, ram.usedPct || 0))}%` }} />
                    </div>

                    {ram.dimms && ram.dimms.length > 0 && (
                      <div className="pt-3 border-t border-[var(--line)]">
                        <span className="lx-label mb-2">DIMM-Temperaturen</span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {ram.dimms.map((d) => (
                            <div key={`${d.name}-${d.sensor}`} className="flex items-baseline justify-between gap-2 text-[13px]">
                              <span className="text-[var(--txt2)] truncate" title={d.name}>{d.sensor}</span>
                              <span className={`lx-num shrink-0 font-medium ${d.tempC >= 70 ? 'text-[var(--warn)]' : 'text-[var(--txt)]'}`}>
                                {fmtTemp(d.tempC)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[13px] text-[var(--dim)]">Keine RAM-Daten verfügbar.</p>
                )}
              </article>

              {/* Kachel 4: Lüfter & Board */}
              <article className="lx-block flex flex-col gap-4 min-w-0" data-st="up">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Fan size={18} strokeWidth={1.6} className="text-[var(--acc2)] shrink-0" aria-hidden="true" />
                      <h3>Lüfter</h3>
                    </div>
                    <span className="lx-meta mt-0.5">
                      Aktive Lüfter (RPM &gt; 0)
                    </span>
                  </div>
                  <span className="lx-tag">
                    <span className="lx-num">{fans.all?.length || 0} aktiv</span>
                  </span>
                </div>

                {fans.all && fans.all.length > 0 ? (
                  <div className="space-y-3">
                    {fans.all.map((f) => {
                      const pct = f.controlPct != null ? f.controlPct : Math.min(100, Math.round(((f.rpm || 0) / 3000) * 100));
                      return (
                        <div key={`${f.kind}-${f.name}`}>
                          <div className="flex items-baseline justify-between gap-2 text-[13px] mb-1">
                            <span className="text-[var(--txt)] truncate">
                              {f.name}
                              <span className="text-[var(--dim)] text-[11px] ml-1.5">
                                {f.kind === 'gpu' ? 'GPU' : 'Board'}
                              </span>
                            </span>
                            <span className="lx-num text-[var(--txt)] shrink-0 font-medium">
                              {f.rpm != null ? `${f.rpm} RPM` : '–'}
                              {f.controlPct != null ? (
                                <span className="text-[var(--dim)] ml-2">{f.controlPct}%</span>
                              ) : null}
                            </span>
                          </div>
                          <div className={`lx-bar plain ${f.kind === 'gpu' ? 'acc' : ''}`}>
                            <i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--dim)]">Keine aktiven Lüfter mit RPM &gt; 0 gemeldet.</p>
                )}

                {fans.boardTemps && fans.boardTemps.length > 0 && (
                  <div className="pt-3 border-t border-[var(--line)]">
                    <span className="lx-label mb-2">Mainboard-Temperaturen</span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[13px]">
                      {fans.boardTemps.map((t) => (
                        <div key={t.sensor} className="flex items-baseline justify-between gap-2">
                          <span className="text-[var(--txt2)] truncate">{t.sensor}</span>
                          <span className="lx-num text-[var(--txt)] shrink-0">{fmtTemp(t.value)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>

              {/* Kachel 5: Speicher (SSDs + Laufwerke) */}
              <article
                className="lx-block flex flex-col gap-4 min-w-0"
                data-st={storageCrit ? 'down' : storageWarn ? 'warn' : 'up'}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <HardDrive size={18} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
                      <h3>Speicher</h3>
                    </div>
                    <span className="lx-meta mt-0.5">
                      {storage.drives?.length || 0} Datenträger
                      {storage.volumes?.length ? ` · ${storage.volumes.length} Laufwerke` : ''}
                    </span>
                  </div>
                  {storageWarn && (
                    <span className={`lx-tag ${storageCrit ? 'down' : 'warn'}`}>
                      <AlertTriangle size={11} strokeWidth={1.8} aria-hidden="true" />
                      <span>Schwelle</span>
                    </span>
                  )}
                </div>

                {storage.drives && storage.drives.length > 0 && (
                  <div className="space-y-3">
                    {storage.drives.map((d) => {
                      const barState = d.freePct != null && d.freePct < 3 ? 'down' : d.freeWarn || d.tempWarn ? 'warn' : '';
                      return (
                        <div key={d.id}>
                          <div className="flex items-baseline justify-between gap-2 text-[13px] mb-1 flex-wrap">
                            <span className="text-[var(--txt)] font-medium truncate" title={d.displayName || d.name}>
                              {d.displayName || d.name}
                            </span>
                            <span className="lx-num text-[12px] flex items-center gap-2.5 shrink-0">
                              {d.tempC != null && (
                                <span className={d.tempWarn ? 'text-[var(--warn)] font-semibold' : 'text-[var(--txt2)]'}>
                                  {Math.round(d.tempC)} °C
                                </span>
                              )}
                              {d.lifePct != null && (
                                <span className={d.lifePct < 20 ? 'text-[var(--warn)]' : 'text-[var(--dim)]'}>
                                  Life {d.lifePct}%
                                </span>
                              )}
                              {d.freePct != null && (
                                <span className={d.freeWarn ? 'text-[var(--warn)] font-semibold' : 'text-[var(--txt)]'}>
                                  {d.freePct.toFixed(d.freePct < 10 ? 1 : 0).replace('.', ',')}% frei
                                </span>
                              )}
                            </span>
                          </div>
                          {d.usedPct != null && (
                            <div
                              className={`lx-bar plain ${barState}`}
                              role="progressbar"
                              aria-label={`${d.displayName || d.name} Belegung`}
                              aria-valuenow={Math.round(d.usedPct)}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <i style={{ width: `${Math.min(100, Math.max(0, d.usedPct))}%` }} />
                            </div>
                          )}
                          <div className="lx-meta mt-1 flex items-center justify-between gap-2 flex-wrap text-[12px]">
                            <span className="lx-num">
                              {d.freeBytes != null && d.totalBytes != null
                                ? `${fmtBytes(d.freeBytes)} frei von ${fmtBytes(d.totalBytes)}`
                                : '–'}
                            </span>
                            {(d.readBps > 0 || d.writeBps > 0) && (
                              <span className="lx-num text-[var(--txt2)]">
                                R {fmtBytesPerSec(d.readBps)} · W {fmtBytesPerSec(d.writeBps)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {storage.volumes && storage.volumes.length > 0 && (
                  <div className="pt-3 border-t border-[var(--line)]">
                    <span className="lx-label mb-2">Windows-Laufwerke</span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {storage.volumes.map((v) => (
                        <div
                          key={v.volume}
                          className="bg-[var(--raise)] px-2.5 py-2 flex items-baseline justify-between gap-2 text-[12px]"
                        >
                          <span className="lx-num font-semibold text-[var(--txt)]">{v.volume}</span>
                          <span className={`lx-num ${v.freePct < 3 ? 'text-[var(--down)] font-semibold' : v.warn ? 'text-[var(--warn)] font-semibold' : 'text-[var(--txt2)]'}`}>
                            {fmtBytes(v.freeBytes)} frei
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>

              {/* Kachel 6: Netz */}
              <article className="lx-block flex flex-col gap-4 min-w-0" data-st="up">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Network size={18} strokeWidth={1.6} className="text-[var(--acc2)] shrink-0" aria-hidden="true" />
                      <h3>Netz</h3>
                    </div>
                    <span className="lx-meta mt-0.5">
                      Aktive Adapter mit Traffic
                    </span>
                  </div>
                  <span className="lx-tag">
                    <span className="lx-num">{network.adapters?.length || 0} aktiv</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="lx-label">Download ↓</span>
                    <div className="lx-num text-[22px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                      {fmtBitrate(network.rxBps)}
                    </div>
                    <span className="lx-meta lx-num">{fmtBytesPerSec(network.rxBytesPerSec)}</span>
                  </div>
                  <div>
                    <span className="lx-label">Upload ↑</span>
                    <div className="lx-num text-[22px] font-semibold text-[var(--txt)] leading-tight mt-0.5">
                      {fmtBitrate(network.txBps)}
                    </div>
                    <span className="lx-meta lx-num">{fmtBytesPerSec(network.txBytesPerSec)}</span>
                  </div>
                </div>

                {network.adapters && network.adapters.length > 0 ? (
                  <ul className="lx-list pt-2 border-t border-[var(--line)]">
                    {network.adapters.map((a) => (
                      <li key={a.id} className="py-2.5 flex items-baseline justify-between gap-3 flex-wrap">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[var(--txt)] truncate" title={a.name}>
                            {a.name}
                          </div>
                          {(a.downloadedBytes > 0 || a.uploadedBytes > 0) && (
                            <div className="lx-meta lx-num text-[11px]">
                              Session ↓ {fmtBytes(a.downloadedBytes)} · ↑ {fmtBytes(a.uploadedBytes)}
                            </div>
                          )}
                        </div>
                        <div className="lx-num text-[12px] text-[var(--txt2)] shrink-0 text-right">
                          ↓ {fmtBytesPerSec(a.rxBytesPerSec)} · ↑ {fmtBytesPerSec(a.txBytesPerSec)}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-[var(--dim)]">Derzeit kein Netzwerk-Traffic aktiv.</p>
                )}
              </article>
            </div>
          </section>
        </>
      )}

      {/* 02 Verlauf-Charts (1h / 6h / 24h / 7d) */}
      <section className="lx-panel acc" aria-label="Telemetrie-Verlauf">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <span className="lx-label acc">Verlauf</span>
            <h2 className="mt-1">Temperaturen, Leistung &amp; Auslastung</h2>
          </div>

          <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Zeitraum wählen">
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                data-track="pc-range-select"
                onClick={() => setRange(r.key)}
                aria-pressed={range === r.key}
                className={`lx-chip ${range === r.key ? 'on' : ''}`}
              >
                <span className="lx-num">{r.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          {/* Temperaturen: CPU, GPU, GPU Hotspot */}
          <div>
            <div className="flex items-center gap-2 text-[13px] text-[var(--txt2)] mb-2">
              <Thermometer size={14} strokeWidth={1.6} className="text-[var(--acc)]" aria-hidden="true" />
              <span className="font-medium text-[var(--txt)]">Temperaturen (°C)</span>
            </div>
            <LabDetailChart
              data={history?.charts?.temps}
              loading={historyLoading}
              error={historyError}
              range={range}
              warnThreshold={thresholds.cpuTempWarn}
              critThreshold={thresholds.cpuTempCrit}
              height={210}
            />
          </div>

          {/* Leistung: CPU, GPU, Gesamt */}
          <div className="pt-5 border-t border-[var(--line)]">
            <div className="flex items-center gap-2 text-[13px] text-[var(--txt2)] mb-2">
              <Zap size={14} strokeWidth={1.6} className="text-[var(--acc2)]" aria-hidden="true" />
              <span className="font-medium text-[var(--txt)]">Leistung (Watt)</span>
            </div>
            <LabDetailChart
              data={history?.charts?.power}
              loading={historyLoading}
              error={historyError}
              range={range}
              height={210}
            />
          </div>

          {/* Auslastung & VRAM: CPU Last, GPU Last, VRAM % */}
          <div className="pt-5 border-t border-[var(--line)]">
            <div className="flex items-center gap-2 text-[13px] text-[var(--txt2)] mb-2">
              <Monitor size={14} strokeWidth={1.6} className="text-[var(--acc)]" aria-hidden="true" />
              <span className="font-medium text-[var(--txt)]">Auslastung &amp; VRAM (%)</span>
            </div>
            <LabDetailChart
              data={history?.charts?.load}
              loading={historyLoading}
              error={historyError}
              range={range}
              height={210}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
