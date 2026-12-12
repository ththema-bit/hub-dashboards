'use client';
import { useEffect, useState } from 'react';
import { RefreshCw, Wifi, HardDrive, Cpu, Radio, Server, Bot, Brain, Wrench, Network, Layers, Workflow, Database } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { GpuChart, ServiceOverviewChart } from '@/components/ServerCharts';
import { useOps, CronHealth, KanbanTile, Gpu2Switch, StoragePanel, BackupPanel } from '@/components/OpsPanels';
import { SystemSubnav } from '@/components/SystemSubnav';
import { useSiteConfig } from '@/components/SiteConfigProvider';

const serviceIcons = {
  vpn: Wifi, torrents: HardDrive, gpu: Cpu, jellyfin: Radio, hermes: Bot, brain: Brain, worker: Wrench,
  embed: Layers, gateway: Network, comfyui: Workflow, nas: Database,
};
const statusLed = { online: 'up', offline: 'down', degraded: 'warn', unknown: '' };
const statusTag = { online: 'acc2', offline: 'down', degraded: 'warn', unknown: '' };
const statusLabels = { online: 'Online', offline: 'Offline', degraded: 'Eingeschränkt', unknown: 'Unbekannt' };

export default function ServerPage() {
  const site = useSiteConfig();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [checking, setChecking] = useState(false);
  const [showCharts, setShowCharts] = useState(false);
  const [ops, reloadOps] = useOps();

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/server-status', { cache: 'no-store' });
      const data = await res.json();
      setServices(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
    const t = setInterval(async () => {
      try {
        const r = await fetch('/api/server-status', { cache: 'no-store' });
        const d = await r.json();
        if (Array.isArray(d)) setServices(d);
      } catch {}
    }, 30000);
    return () => clearInterval(t);
  }, []);

  const checkAll = async () => {
    setChecking(true);
    try {
      const res = await fetch('/api/server-status/check', { method: 'POST' });
      const d = await res.json();
      if (Array.isArray(d)) setServices(d);
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking(false);
    }
  };

  if (loading) return <LoadingState title="System · Server" label="Server-Status wird geladen …" />;
  if (error) return <ErrorState error={error} onRetry={loadStatus} />;

  const gpuService = services.find(s => s.service_name === 'gpu');
  let gpuDetails = null;
  if (gpuService) {
    try { gpuDetails = typeof gpuService.details === 'string' ? JSON.parse(gpuService.details) : gpuService.details; } catch {}
  }

  const onlineCount = services.filter(s => s.status === 'online').length;
  const offlineCount = services.filter(s => s.status === 'offline').length;
  const degradedCount = services.filter(s => s.status === 'degraded').length;

  return (
    <div>
      <SystemSubnav />

      <header className="lx-head">
        <div>
          <h1>Server</h1>
          <span className="lx-sub">{site.ops?.serverSubtitle || 'Server · Nodes · Storage · jede Minute vom Host geprüft'}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" data-track="server-toggle-charts" onClick={() => setShowCharts(!showCharts)} aria-pressed={showCharts} className={`lx-chip ${showCharts ? 'on' : ''}`}>
            <Cpu size={15} strokeWidth={1.6} aria-hidden="true" />
            <span>Charts</span>
          </button>
          <button type="button" data-track="server-check-all" onClick={checkAll} disabled={checking} className="lx-btn primary">
            <RefreshCw size={15} strokeWidth={1.6} className={checking ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{checking ? 'Prüft …' : 'Jetzt prüfen'}</span>
          </button>
        </div>
      </header>

      {/* Rahmenlose Kennzahlen-Reihe (Lyx 2) */}
      <div className="lx-stat-row mb-6">
        <div className="lx-stat-item">
          <div className="lx-stat-val text-[var(--up)]">{onlineCount}</div>
          <span className="lx-meta">Online</span>
        </div>
        <div className="lx-stat-item">
          <div className={`lx-stat-val ${offlineCount ? 'text-[var(--down)]' : 'text-[var(--dim)]'}`}>{offlineCount}</div>
          <span className="lx-meta">Offline</span>
        </div>
        <div className="lx-stat-item">
          <div className={`lx-stat-val ${degradedCount ? 'text-[var(--warn)]' : 'text-[var(--dim)]'}`}>{degradedCount}</div>
          <span className="lx-meta">Eingeschränkt</span>
        </div>
        <div className="lx-stat-item">
          <div className="lx-stat-val">{services.length}</div>
          <span className="lx-meta">Dienste gesamt</span>
        </div>
      </div>

      {showCharts && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {Array.isArray(gpuDetails) && <GpuChart gpus={gpuDetails} />}
          <ServiceOverviewChart services={services} />
        </div>
      )}

      {/* 01 Dienste */}
      <section aria-label="Server-Dienste">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">01</span>
            <span>Dienste</span>
          </h2>
        </div>

        {services.length === 0 ? (
          <EmptyState
            title="Keine Host-Checks gespeichert"
            description="Starte eine Prüfung oder warte auf den nächsten Host-Sammler-Durchlauf."
            actionLabel="Check starten"
            onAction={checkAll}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {services.map(svc => {
              const Icon = serviceIcons[svc.service_name] || Server;
              let details = {};
              try {
                details = typeof svc.details === 'string' ? JSON.parse(svc.details) : (svc.details || {});
              } catch { details = {}; }

              return (
                <div key={svc.service_name} className="lx-block" data-st={svc.status}>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon size={18} strokeWidth={1.6} className="text-[var(--txt2)] shrink-0" aria-hidden="true" />
                      <h3 className="truncate">{svc.label || svc.service_name}</h3>
                    </div>
                    <span className={`lx-tag ${statusTag[svc.status] || ''}`}>
                      <span className={`lx-led ${statusLed[svc.status] || ''}`} aria-hidden="true" />
                      <span>{statusLabels[svc.status] || svc.status}</span>
                    </span>
                  </div>

                  {svc.service_name === 'gpu' && Array.isArray(details) && details.map((gpu, i) => {
                    const pct = gpu.memTotal ? Math.round((gpu.memUsed / gpu.memTotal) * 100) : 0;
                    return (
                      <div key={i} className="mb-4 last:mb-0">
                        <div className="flex justify-between text-[13px] mb-2">
                          <span className="text-[var(--txt)] font-medium">{gpu.name || `GPU ${i}`}</span>
                          <span className="lx-num text-[var(--dim)]">{gpu.temp}°C · {gpu.util}%{gpu.power != null ? ` · ${gpu.power} W` : ''}</span>
                        </div>
                        {gpu.memTotal && (
                          <>
                            <div className={`lx-bar ${pct > 95 ? 'warn' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                              <i style={{ width: `${pct}%` }} />
                            </div>
                            <div className="lx-num text-[12px] text-[var(--dim)] mt-1">
                              {gpu.memUsed || 0} / {gpu.memTotal} MB VRAM ({pct}%)
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}

                  {svc.service_name !== 'gpu' && details && typeof details === 'object' && Object.keys(details).length > 0 && (
                    <ul className="lx-list">
                      {Object.entries(details).slice(0, 5).map(([k, v]) => (
                        <li key={k} className="flex justify-between gap-3 py-1.5 text-[13px]">
                          <span className="text-[var(--dim)]">{k}</span>
                          <span className="lx-num text-[var(--txt2)] truncate">
                            {typeof v === 'string' ? v.slice(0, 60) : JSON.stringify(v).slice(0, 60)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {svc.checked_at && (
                    <div className="lx-meta mt-3 pt-2 border-t border-[var(--line)]">
                      Geprüft: <span className="lx-num">{new Date(svc.checked_at).toLocaleString('de-DE')}</span>
                      {svc.stale ? ' · veraltet' : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 02 Cron & Jobs */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">02</span>
            <span>Cron &amp; Jobs</span>
          </h2>
        </div>
        <CronHealth ops={ops} />
      </section>

      {/* 03 Speicher & Backups */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">03</span>
            <span>Speicher &amp; Backups</span>
          </h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <StoragePanel ops={ops} />
          <BackupPanel ops={ops} />
        </div>
      </section>

      {/* 04 GPU 2 & Aufgaben */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">04</span>
            <span>GPU 2 &amp; Aufgaben</span>
          </h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Gpu2Switch ops={ops} reload={reloadOps} />
          <KanbanTile ops={ops} />
        </div>
      </section>
    </div>
  );
}
