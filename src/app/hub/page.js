'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, RefreshCw, Play, BookOpen, Download, Folder, Sparkles, Workflow, Terminal, LayoutGrid, Orbit, Monitor,
  BarChart3, Globe, Network, Gauge, Lock, Bot, Power, RotateCw, Loader2, ExternalLink,
} from 'lucide-react';
import { LoadingState, ErrorState } from '@/components/States';
import { PhIcon } from '@/components/PhosphorIcons';
import { useSiteConfig } from '@/components/SiteConfigProvider';

const ICONS = {
  play: Play, book: BookOpen, down: Download, folder: Folder, spark: Sparkles, nodes: Workflow, term: Terminal,
  grid: LayoutGrid, orbit: Orbit, screen: Monitor, chart: BarChart3, globe: Globe, net: Network, gauge: Gauge, lock: Lock, bot: Bot,
};

function SvcCtl({ it, reload }) {
  const action = it.up === true ? 'restart' : 'start';
  const [arm, setArm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const timers = useRef([]);
  const armT = useRef(null);
  useEffect(() => () => { timers.current.forEach(clearTimeout); clearTimeout(armT.current); }, []);
  if (!it.ctl || !(it.ctl.actions || []).includes(action)) return null;
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const stop = e => { e.preventDefault(); e.stopPropagation(); };

  const click = async e => {
    stop(e);
    if (busy) return;
    if (action === 'restart' && !arm) {
      setArm(true); clearTimeout(armT.current); armT.current = setTimeout(() => setArm(false), 3000); return;
    }
    clearTimeout(armT.current); setArm(false); setBusy(true);
    setMsg({ st: 'run', text: action === 'start' ? 'Wird gestartet …' : 'Wird neu gestartet …' });
    try {
      const r = await fetch('/api/svc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: it.ctl.key, action }),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || `HTTP ${r.status}`);
      let res = null;
      for (const t0 = Date.now(); Date.now() - t0 < 90000;) {
        await new Promise(ok => setTimeout(ok, 1500));
        const q = await (await fetch(`/api/svc?id=${d.id}`, { cache: 'no-store' })).json().catch(() => ({}));
        if (q.done) { res = q; break; }
      }
      setMsg(res ? { st: res.status, text: res.text } : { st: 'error', text: 'Keine Antwort vom Host' });
      if (res?.status === 'ok') { later(reload, 6000); later(reload, 20000); }
    } catch (err) { setMsg({ st: 'error', text: err.message }); }
    setBusy(false);
    later(() => setMsg(null), 15000);
  };

  const label = busy ? 'Läuft …' : arm ? 'Nochmal tippen' : action === 'start' ? 'Starten' : 'Neu starten';
  return (
    <div className="pt-2 mt-auto border-t border-[var(--line)] flex flex-col gap-1.5" onClick={stop}>
      <button
        type="button"
        data-track="hub-service-ctl"
        className={`lx-btn self-start ${arm ? 'text-[var(--warn)]' : action === 'start' ? 'text-[var(--acc2)]' : ''}`}
        onClick={click}
        onAuxClick={stop}
        onContextMenu={e => e.stopPropagation()}
        disabled={busy}
        aria-label={`${it.name}: ${label}`}
        title={action === 'start' ? 'Dienst starten' : 'Dienst neu starten (zweimal tippen)'}
      >
        {busy
          ? <Loader2 size={14} strokeWidth={1.6} className="animate-spin" aria-hidden="true" />
          : action === 'start'
            ? <Power size={14} strokeWidth={1.6} aria-hidden="true" />
            : <RotateCw size={14} strokeWidth={1.6} aria-hidden="true" />}
        <span>{label}</span>
      </button>
      {msg && (
        <span
          className={`text-[12px] ${msg.st === 'ok' ? 'text-[var(--up)]' : msg.st === 'refused' ? 'text-[var(--warn)]' : msg.st === 'error' ? 'text-[var(--down)]' : 'text-[var(--txt2)]'}`}
          role="status"
        >
          {msg.text}
        </span>
      )}
    </div>
  );
}

export default function HubPage() {
  const site = useSiteConfig();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [pubStatus, setPubStatus] = useState(null);
  const [pubError, setPubError] = useState(null);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'up' | 'down'
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  const publicDomainLabel = site.urls?.publicDomainLabel || 'Public';
  const footerHostLabel = site.hub?.footerHostLabel || 'Hub-Host';

  const load = async (refresh = false) => {
    setBusy(true);
    try {
      const [hubRes, pubRes] = await Promise.all([
        fetch('/api/hub', { cache: 'no-store' })
          .then(async r => ({ ok: r.ok, d: await r.json() }))
          .catch(e => ({ ok: false, d: { error: e.message } })),
        fetch(refresh ? '/api/lyxbar?refresh=1' : '/api/lyxbar', { cache: 'no-store' })
          .then(async r => ({ ok: r.ok, d: await r.json() }))
          .catch(e => ({ ok: false, d: { error: e.message } })),
      ]);
      if (hubRes.ok && !hubRes.d.error) { setData(hubRes.d); setError(null); }
      else setError(hubRes.d?.error || 'Web-Hub nicht erreichbar');

      if (pubRes.ok && !pubRes.d.error) { setPubStatus(pubRes.d); setPubError(null); }
      else setPubError(pubRes.d?.error || `${publicDomainLabel}-Status nicht erreichbar`);
    } finally { setBusy(false); }
  };

  useEffect(() => {
    const pq = new URLSearchParams(window.location.search).get('q');
    if (pq) setQ(pq);
    load();
    const t = setInterval(load, 30000);
    const onKey = e => {
      if (e.key === '/' && document.activeElement !== input.current && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { clearInterval(t); window.removeEventListener('keydown', onKey); };
  }, []);

  const matchStatus = up => {
    if (statusFilter === 'up') return up === true;
    if (statusFilter === 'down') return up === false;
    return true;
  };

  const pubEntries = useMemo(() => {
    if (!pubStatus?.entries) return [];
    const s = q.trim().toLowerCase();
    return pubStatus.entries.filter(e =>
      matchStatus(e.up) &&
      (!s || `${e.host} ${e.desc} ${e.target} ${e.via} ${e.url || ''} ${publicDomainLabel}`.toLowerCase().includes(s))
    );
  }, [pubStatus, q, statusFilter, publicDomainLabel]);

  const groups = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.groups
      .map(g => ({
        ...g,
        items: g.items.filter(i =>
          matchStatus(i.up) &&
          (!s || `${i.name} ${i.desc} ${i.host} ${i.url} ${i.alt || ''} ${g.name}`.toLowerCase().includes(s))
        ),
      }))
      .filter(g => g.items.length);
  }, [data, q, statusFilter]);

  const all = data ? data.groups.flatMap(g => g.items) : [];
  const upCount = all.filter(i => i.up === true).length;
  const downCount = all.filter(i => i.up === false).length;

  const onSearchKey = e => {
    if (e.key === 'Enter') {
      const firstLan = groups[0]?.items[0];
      const firstPub = pubEntries.find(x => /^https?:\/\//i.test(x.url || ''));
      const targetUrl = firstLan?.url || firstPub?.url;
      if (targetUrl) window.open(targetUrl, '_blank', 'noopener');
    }
    if (e.key === 'Escape') { setQ(''); e.currentTarget.blur(); }
  };

  if (!data && !error && !pubStatus && !pubError) return <LoadingState title="Dienste" label={`Dienste und ${publicDomainLabel}-Status werden geladen …`} />;
  if (error && !data && !pubStatus) return <ErrorState error={`Web-Hub nicht erreichbar: ${error}`} onRetry={() => load(true)} />;

  const short = u => u.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const age = data?.checked ? Math.round((Date.now() - new Date(data.checked).getTime()) / 1000) : null;

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>Dienste</h1>
          <span className="lx-sub">
            Öffentlich über {publicDomainLabel} &amp; LAN-Hub ·{' '}
            <span className="lx-num text-[var(--up)]">{upCount}</span> laufen
            {downCount ? <> · <span className="lx-num text-[var(--down)]">{downCount}</span> aus</> : null}
            {' · '}<span className="lx-num">{all.length}</span> im LAN
          </span>
        </div>

        <div className="flex flex-wrap items-stretch gap-2 w-full lg:w-auto">
          <div className="lx-search flex-1 lg:w-[340px] min-w-0">
            <Search size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
            <input
              ref={input}
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Dienst suchen (Enter öffnet) …"
              aria-label="Dienste durchsuchen"
              autoComplete="off"
            />
            {q ? (
              <button type="button" onClick={() => setQ('')} className="pj-icon !w-9 !h-9 -mr-1.5" aria-label="Suche leeren">
                <PhIcon name="x" size={16} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <button type="button" data-track="hub-refresh" onClick={() => load(true)} disabled={busy} className="lx-btn icon shrink-0" aria-label="Status aktualisieren" title="Aktualisieren">
            <RefreshCw size={15} strokeWidth={1.6} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Filter-Chips */}
      <div className="flex flex-wrap items-center gap-2 mb-6" role="group" aria-label="Status filtern">
        {[
          { key: 'all', label: 'Alle' },
          { key: 'up', label: 'Laufend' },
          { key: 'down', label: 'Aus' },
        ].map(f => (
          <button
            key={f.key}
            type="button"
            data-track="hub-filter-status"
            aria-pressed={statusFilter === f.key}
            onClick={() => setStatusFilter(f.key)}
            className={`lx-chip ${statusFilter === f.key ? 'on' : ''}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 01 Öffentliche Endpunkte (oben, vor den LAN-Diensten) */}
      {(pubStatus || pubError) && (
        <section id="public" className="mb-8" aria-label={`Öffentlich über ${publicDomainLabel}`}>
          <div className="lx-sec-head">
            <h2 className="lx-sec-title">
              <span className="lx-sec-num" aria-hidden="true">01</span>
              <span>Öffentlich über {publicDomainLabel}</span>
              {pubStatus && (
                <span className="lx-num text-[13px] text-[var(--dim)] font-normal">
                  {pubStatus.up ?? 0}/{pubStatus.count ?? pubStatus.entries.length} up
                </span>
              )}
            </h2>
            {pubStatus?.stale && <span className="lx-tag warn">veraltet (&gt;15 min)</span>}
          </div>

          {pubError && !pubStatus ? (
            <div className="lx-block text-[14px] text-[var(--down)]" data-st="down">
              {publicDomainLabel}-Status nicht erreichbar: {pubError}
            </div>
          ) : pubEntries.length === 0 ? (
            <p className="text-[14px] text-[var(--dim)]">Keine passenden Einträge auf {publicDomainLabel}.</p>
          ) : (
            <div className="hub-grid">
              {pubEntries.map(entry => {
                const isHttp = /^https?:\/\//i.test(entry.url || '');
                const st = entry.up === true ? 'up' : entry.up === false ? 'down' : undefined;
                const codeStr = entry.code != null ? String(entry.code) : '–';
                const msStr = typeof entry.ms === 'number' ? `${entry.ms} ms` : null;

                return (
                  <div key={entry.host} className="svc-card" data-st={st}>
                    <div className="flex items-start justify-between gap-2">
                      {isHttp ? (
                        <a
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-track="hub-lyxbar-open"
                          className="lx-link text-[16px] font-semibold min-w-0 !no-underline hover:!underline"
                        >
                          <span className="truncate">{entry.host}</span>
                          <ExternalLink size={13} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-[16px] font-semibold text-[var(--txt)] truncate">{entry.host}</span>
                      )}
                      <span className="inline-flex items-center gap-1.5 shrink-0 text-[12px]">
                        <span className={`lx-led ${entry.up ? 'up' : 'down'}`} aria-hidden="true" />
                        <span className={entry.up ? 'text-[var(--up)]' : 'text-[var(--down)]'}>
                          {entry.up ? 'up' : 'down'}
                        </span>
                      </span>
                    </div>

                    {entry.desc && <div className="text-[13px] text-[var(--txt2)] break-words">{entry.desc}</div>}
                    <div className="lx-num text-[12px] text-[var(--dim)] break-all">{entry.target || entry.url}</div>

                    <div className="flex flex-wrap items-center justify-between gap-2 mt-auto pt-2 border-t border-[var(--line)]">
                      <span className="lx-num text-[12px] inline-flex items-center gap-2">
                        <span className={entry.up ? 'text-[var(--up)]' : 'text-[var(--down)]'}>{codeStr}</span>
                        {msStr && <span className="text-[var(--dim)]">{msStr}</span>}
                      </span>
                      {entry.via && <span className="lx-tag">via {entry.via}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {error && !data && (
        <div className="lx-block mb-6 text-[14px] text-[var(--down)]" data-st="down">
          LAN-Dienste nicht erreichbar: {error}
        </div>
      )}

      {groups.length === 0 && pubEntries.length === 0 && !error && (
        <p className="text-[15px] text-[var(--dim)] py-8">Kein Dienst passt zu Filter oder Suche.</p>
      )}

      {/* LAN-Gruppen */}
      {groups.map((g, gi) => (
        <section key={g.id} className="lx-sec">
          <div className="lx-sec-head">
            <h2 className="lx-sec-title">
              <span className="lx-sec-num" aria-hidden="true">{String(gi + 2).padStart(2, '0')}</span>
              <span>{g.name}</span>
              <span className="lx-num text-[13px] text-[var(--dim)] font-normal">{g.items.length}</span>
            </h2>
          </div>

          <div className="hub-grid">
            {g.items.map(it => {
              const Icon = ICONS[it.icon] || LayoutGrid;
              const st = it.up === true ? 'up' : it.up === false ? 'down' : undefined;
              const statusText = it.up === true
                ? (it.ms != null ? `${it.ms} ms` : 'läuft')
                : it.up === false ? 'aus' : 'unbekannt';

              return (
                <a
                  key={it.url + it.name}
                  href={it.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-track="hub-service-open"
                  data-st={st}
                  className="svc-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon size={18} strokeWidth={1.6} className="text-[var(--txt2)] shrink-0" aria-hidden="true" />
                      <span className="svc-name text-[16px] font-semibold text-[var(--txt)] truncate">{it.name}</span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 shrink-0 text-[12px]">
                      <span className={`lx-led ${it.up === true ? 'up' : it.up === false ? 'down' : ''}`} aria-hidden="true" />
                      <span className={`lx-num ${it.up === true ? 'text-[var(--up)]' : it.up === false ? 'text-[var(--down)]' : 'text-[var(--dim)]'}`}>
                        {statusText}
                      </span>
                    </span>
                  </div>

                  {it.desc && <div className="text-[13px] text-[var(--txt2)] break-words">{it.desc}</div>}

                  <div className="flex items-center justify-between gap-2 flex-wrap mt-auto pt-1">
                    <span className="lx-num text-[12px] text-[var(--dim)] break-all">
                      {short(it.url)}{it.alt ? ` · ${it.alt}` : ''}
                    </span>
                    {it.host && (
                      <span className="lx-tag">{it.host}{it.auto ? ' · auto' : ''}</span>
                    )}
                  </div>

                  <SvcCtl it={it} reload={load} />
                </a>
              );
            })}
          </div>
        </section>
      ))}

      <footer className="lx-foot">
        <span>{age != null ? <>Zuletzt geprüft vor <span className="lx-num">{age < 90 ? `${age} s` : `${Math.round(age / 60)} min`}</span></> : '–'}</span>
        <span>Status jede Minute vom {footerHostLabel} geprüft · Türkis = antwortet · Rot = gerade aus</span>
      </footer>
    </div>
  );
}
