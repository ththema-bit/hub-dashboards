'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, MapPin, Smartphone, Globe, Clock } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { useSiteConfig } from '@/components/SiteConfigProvider';
import { todayBerlin, addDays } from '@/lib/calendar';

const TZ = 'Europe/Berlin';

function formatTimeMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '–';
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

function formatDurationMs(ms) {
  if (!ms || ms < 1000) return '< 1 min';
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

function formatSyncTime(isoUtc) {
  if (!isoUtc) return '–';
  const normalized = isoUtc.includes('T') ? isoUtc : `${isoUtc.replace(' ', 'T')}Z`;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return isoUtc;
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

function syncFreshness(isoUtc) {
  if (!isoUtc) return '';
  const normalized = isoUtc.includes('T') ? isoUtc : `${isoUtc.replace(' ', 'T')}Z`;
  const ms = Date.now() - Date.parse(normalized);
  if (!Number.isFinite(ms)) return '';
  if (ms < 6 * 3600 * 1000) return 'up';
  if (ms < 48 * 3600 * 1000) return 'warn';
  return 'down';
}

const KIND_LABELS = {
  location: 'Standort',
  usage: 'App-Nutzung',
  urls: 'URLs',
  activity: 'PC-Aktivität',
};

// Optional OSM tile view (ONLY rendered when user explicitly enables OSM tiles)
function OsmTilesPreview({ places }) {
  if (!places || places.length === 0) return null;
  const focus = places[places.length - 1];
  const delta = 0.012;
  const bbox = [
    (focus.lon - delta).toFixed(5),
    (focus.lat - delta).toFixed(5),
    (focus.lon + delta).toFixed(5),
    (focus.lat + delta).toFixed(5),
  ].join('%2C');
  const marker = `${focus.lat.toFixed(5)}%2C${focus.lon.toFixed(5)}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${marker}`;

  return (
    <div className="mt-4 border border-[var(--line2)] bg-[var(--n1)]">
      <div className="flex items-center justify-between px-3 py-2 bg-[var(--n2)] border-b border-[var(--line)] text-[12px] text-[var(--dim)]">
        <span>OpenStreetMap-Kacheln (extern geladen) · Letzter Punkt: {focus.label}</span>
        <span className="lx-num">{focus.lat.toFixed(4)}, {focus.lon.toFixed(4)}</span>
      </div>
      <iframe
        title="OpenStreetMap Ausschnitt"
        src={src}
        className="w-full h-[280px] border-0 block"
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    </div>
  );
}

export default function MePage() {
  const site = useSiteConfig();
  const [day, setDay] = useState(() => todayBerlin());
  const [summary, setSummary] = useState(null);
  const [latestLoc, setLatestLoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [showOsmTiles, setShowOsmTiles] = useState(() => Boolean(site.collect?.allowOsmTiles));

  const load = useCallback(async (targetDay, silent = false) => {
    if (!silent) setLoading(true);
    setBusy(true);
    try {
      const [sumRes, latRes] = await Promise.all([
        fetch(`/api/collect/summary?day=${encodeURIComponent(targetDay)}`, { cache: 'no-store' }),
        fetch('/api/collect/location/latest', { cache: 'no-store' }),
      ]);
      const sumData = await sumRes.json();
      if (!sumRes.ok) throw new Error(sumData?.error || `HTTP ${sumRes.status}`);
      const latData = latRes.ok ? await latRes.json() : null;
      setSummary(sumData);
      setLatestLoc(latData?.point || null);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    load(day, Boolean(summary));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

  const maxAppMs = useMemo(
    () => Math.max(1, ...(summary?.top_apps || []).map(a => a.ms || 0)),
    [summary]
  );
  const maxDomainVisits = useMemo(
    () => Math.max(1, ...(summary?.top_domains || []).map(d => d.visits || 0)),
    [summary]
  );

  if (loading && !summary) return <LoadingState title="Ich" label="Tagesdaten werden geladen …" />;
  if (error && !summary) return <ErrorState error={error} onRetry={() => load(day)} />;

  const places = summary?.places || [];
  const topApps = summary?.top_apps || [];
  const topDomains = summary?.top_domains || [];
  const devices = summary?.devices || [];
  const today = todayBerlin();

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>Ich</h1>
          <span className="lx-sub">
            Lokale Tagesübersicht · Orte, App-Nutzung, Domains und Geräte-Sync
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDay(d => addDays(d, -1))}
            className="lx-btn icon"
            aria-label="Vorheriger Tag"
          >
            <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <input
            type="date"
            value={day}
            onChange={e => e.target.value && setDay(e.target.value)}
            aria-label="Tag auswählen"
            className="lx-input lx-num !w-auto"
          />
          <button
            type="button"
            onClick={() => setDay(d => addDays(d, 1))}
            className="lx-btn icon"
            aria-label="Nächster Tag"
          >
            <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />
          </button>
          {day !== today && (
            <button type="button" onClick={() => setDay(today)} className="lx-btn">
              Heute
            </button>
          )}
          <button
            type="button"
            onClick={() => load(day, true)}
            disabled={busy}
            className="lx-btn icon"
            aria-label="Aktualisieren"
            title="Aktualisieren"
          >
            <RefreshCw size={15} strokeWidth={1.6} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </header>

      {error && (
        <div className="lx-block mb-4 text-[13px] text-[var(--down)]" data-st="down" role="alert">
          Fehler beim Aktualisieren: {error}
        </div>
      )}

      {/* Kennzahlen */}
      <section className="mb-6" aria-label="Tageskennzahlen">
        <div className="lx-stat-row">
          <div className="lx-stat-item">
            <div className="lx-stat-val">{places.length}</div>
            <span className="lx-meta">Orte · {summary?.point_count || 0} Punkte</span>
          </div>
          <div className="lx-stat-item">
            <div className="lx-stat-val">{formatDurationMs(summary?.total_app_ms || 0)}</div>
            <span className="lx-meta">App-Zeit · {topApps.length} Apps</span>
          </div>
          <div className="lx-stat-item">
            <div className="lx-stat-val">{topDomains.length}</div>
            <span className="lx-meta">Domains · {summary?.counts?.urls || 0} URLs</span>
          </div>
          <div className="lx-stat-item">
            <div className="lx-stat-val">{devices.length}</div>
            <span className="lx-meta">Synchronisierte Geräte</span>
          </div>
        </div>
      </section>

      {/* 01 Orte & Zeitleiste */}
      <section className="lx-panel acc mb-6" aria-label="Orte und Zeitleiste">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <span className="lx-label acc mb-1">01 · Orte &amp; Verlauf</span>
            <h2>Stationen am {day}</h2>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showOsmTiles}
            onClick={() => setShowOsmTiles(v => !v)}
            className="pj-switch"
          >
            <i aria-hidden="true" />
            <span>OSM-Kacheln laden</span>
          </button>
        </div>

        {places.length === 0 ? (
          <div className="py-2 space-y-2">
            <p className="text-[14px] text-[var(--dim)] m-0">
              Für {day} wurden noch keine Standortpunkte empfangen.
            </p>
            {latestLoc && (
              <p className="lx-meta m-0">
                Letzte bekannte Position ({latestLoc.src}):{' '}
                <span className="lx-num text-[var(--txt2)]">
                  {Number(latestLoc.lat).toFixed(4)}, {Number(latestLoc.lon).toFixed(4)}
                </span>{' '}
                um <span className="lx-num">{formatTimeMs(latestLoc.ts)}</span>
              </p>
            )}
          </div>
        ) : (
          <>
            <ol className="lx-list">
              {places.map(pl => (
                <li key={`${pl.index}-${pl.start_ts}`} className="py-3 flex flex-wrap items-center gap-3">
                  <span className="lx-num text-[13px] text-[var(--acc)] w-28 shrink-0">
                    {formatTimeMs(pl.start_ts)}–{formatTimeMs(pl.end_ts)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <MapPin size={14} strokeWidth={1.6} className="text-[var(--acc)] shrink-0" aria-hidden="true" />
                      <span className="text-[15px] font-medium text-[var(--txt)]">{pl.label}</span>
                      {pl.duration_ms > 0 && (
                        <span className="lx-tag acc2">{formatDurationMs(pl.duration_ms)}</span>
                      )}
                      {pl.sources.map(src => (
                        <span key={src} className="lx-tag">{src}</span>
                      ))}
                    </div>
                    <div className="lx-meta mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span className="lx-num">{pl.lat.toFixed(5)}, {pl.lon.toFixed(5)}</span>
                      <span className="lx-num">{pl.count} {pl.count === 1 ? 'Punkt' : 'Punkte'}</span>
                      {pl.avg_acc != null && <span className="lx-num">±{pl.avg_acc} m</span>}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            {showOsmTiles && <OsmTilesPreview places={places} />}
          </>
        )}
      </section>

      {/* 02 Top-Apps & 03 Top-Domains */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <section className="lx-block" aria-label="Top-Apps">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="lx-sec-title text-[18px]">
              <span className="lx-sec-num" aria-hidden="true">02</span>
              <span>Top-Apps</span>
            </h2>
            <Smartphone size={16} strokeWidth={1.6} className="text-[var(--dim)]" aria-hidden="true" />
          </div>
          {topApps.length === 0 ? (
            <p className="text-[14px] text-[var(--dim)] m-0">Keine App-Nutzung oder PC-Aktivität für diesen Tag.</p>
          ) : (
            <ul className="lx-list">
              {topApps.slice(0, 12).map((app, i) => {
                const pct = Math.max(2, Math.round((app.ms / maxAppMs) * 100));
                return (
                  <li key={`${app.name}-${i}`} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-[14px] font-medium text-[var(--txt)] truncate">{app.name}</span>
                        {app.devices.map(d => (
                          <span key={d} className="lx-tag">{d}</span>
                        ))}
                      </div>
                      <span className="lx-num text-[13px] text-[var(--txt2)] shrink-0">
                        {formatDurationMs(app.ms)}
                      </span>
                    </div>
                    <div className="lx-bar plain">
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    {(app.pkg || app.launches > 0) && (
                      <div className="lx-meta text-[12px] mt-1 flex items-center justify-between gap-2">
                        <span className="lx-num truncate">{app.pkg || app.sources.join(', ')}</span>
                        {app.launches > 0 && <span className="lx-num shrink-0">{app.launches}×</span>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lx-block" aria-label="Top-Domains">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="lx-sec-title text-[18px]">
              <span className="lx-sec-num" aria-hidden="true">03</span>
              <span>Top-Domains</span>
            </h2>
            <Globe size={16} strokeWidth={1.6} className="text-[var(--dim)]" aria-hidden="true" />
          </div>
          {topDomains.length === 0 ? (
            <p className="text-[14px] text-[var(--dim)] m-0">Keine URLs für diesen Tag gespeichert.</p>
          ) : (
            <ul className="lx-list">
              {topDomains.slice(0, 12).map((dom, i) => {
                const pct = Math.max(2, Math.round((dom.visits / maxDomainVisits) * 100));
                return (
                  <li key={`${dom.domain}-${i}`} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-[14px] font-medium text-[var(--txt)] truncate">{dom.domain}</span>
                        {dom.devices.map(d => (
                          <span key={d} className="lx-tag">{d}</span>
                        ))}
                      </div>
                      <span className="lx-num text-[13px] text-[var(--txt2)] shrink-0">
                        {dom.visits} {dom.visits === 1 ? 'Aufruf' : 'Aufrufe'}
                        {dom.duration_ms > 0 ? ` · ${formatDurationMs(dom.duration_ms)}` : ''}
                      </span>
                    </div>
                    <div className="lx-bar plain acc">
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    {dom.sample_titles?.length > 0 && (
                      <div className="lx-meta text-[12px] mt-1 truncate">
                        {dom.sample_titles[0]}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* 04 Letzte Synchronisation je Gerät */}
      <section className="lx-sec" aria-label="Letzte Synchronisation je Gerät">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">04</span>
            <span>Synchronisation je Gerät</span>
          </h2>
        </div>
        {devices.length === 0 ? (
          <EmptyState
            title="Noch keine Geräte synchronisiert"
            description="Sobald Handy oder PC Daten an /api/collect/* senden, erscheint hier der Sync-Status."
          />
        ) : (
          <div className="lx-block overflow-x-auto">
            <table className="lx-table">
              <thead>
                <tr>
                  <th>Gerät</th>
                  <th>Letzter Sync</th>
                  <th>Kanäle</th>
                </tr>
              </thead>
              <tbody>
                {devices.map(dev => {
                  const led = syncFreshness(dev.last_sync_at);
                  return (
                    <tr key={dev.device}>
                      <td>
                        <span className="inline-flex items-center gap-2 font-medium text-[var(--txt)]">
                          <span className={`lx-led ${led}`} aria-hidden="true" />
                          <span>{dev.device}</span>
                        </span>
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--txt2)] lx-num">
                          <Clock size={13} strokeWidth={1.6} className="text-[var(--dim)]" aria-hidden="true" />
                          <span>{formatSyncTime(dev.last_sync_at)}</span>
                        </span>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(dev.kinds || {}).map(([kind, info]) => (
                            <span key={kind} className="lx-tag">
                              {KIND_LABELS[kind] || kind} · {formatSyncTime(info.last_sync_at)}
                            </span>
                          ))}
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
