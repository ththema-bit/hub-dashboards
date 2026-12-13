'use client';
// Betriebs-Blöcke für Startseite, /server und /ai. Daten: /api/ops (Host-Sammler, jede Minute).
import { useCallback, useEffect, useState } from 'react';
import { Clock, Kanban as KanbanSquare, Cpu, HardDrive, Archive, ExternalLink, Film, Wrench } from 'lucide-react';
import { PhIcon } from '@/components/PhosphorIcons';
import { useSiteConfig } from '@/components/SiteConfigProvider';

export function useOps(intervalMs = 30000) {
  const [ops, setOps] = useState(null);
  const load = useCallback(async () => {
    try { const r = await fetch('/api/ops', { cache: 'no-store' }); setOps(await r.json()); } catch {}
  }, []);
  useEffect(() => { load(); const t = setInterval(load, intervalMs); return () => clearInterval(t); }, [load, intervalMs]);
  return [ops, load];
}

export function ago(iso) {
  if (!iso) return '–';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (isNaN(s)) return '–';
  if (s < 0) {
    const m = -s / 60;
    return m < 60 ? `in ${Math.round(m)} min` : m < 2880 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} T`;
  }
  if (s < 90) return 'gerade';
  if (s < 3600) return `vor ${Math.round(s / 60)} min`;
  if (s < 172800) return `vor ${Math.round(s / 3600)} h`;
  return `vor ${Math.round(s / 86400)} T`;
}

const Head = ({ icon: Icon, title, right }) => (
  <div className="flex items-center justify-between mb-3 gap-2">
    <h3 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--txt)]">
      <Icon size={16} strokeWidth={1.6} className="text-[var(--dim)]" aria-hidden="true" />
      <span>{title}</span>
    </h3>
    {right}
  </div>
);

const ExtLink = ({ href, children, track }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" data-track={track} className="lx-link text-[13px]">
    <span>{children}</span>
    <ExternalLink size={12} strokeWidth={1.6} aria-hidden="true" />
  </a>
);

function cronRows(ops, hostLabel) {
  const agentJobs = (ops?.cron || []).map(j => ({
    key: `${j.profile}-${j.id}`, name: j.name, who: j.profile, last: j.last_run_at, next: j.next_run_at,
    st: !j.enabled ? 'off' : j.last_status === 'error' ? 'error' : j.last_status === 'ok' ? 'ok' : 'new',
    streak: j.failure_streak || 0, detail: j.last_error, sched: j.schedule,
  }));
  const sys = (ops?.jobs || []).map(j => ({ key: `sys-${j.id}`, name: j.name, who: hostLabel, last: j.last, st: j.status, detail: j.detail }));
  return { agentJobs, sys };
}

const ledOf = st => (st === 'ok' ? 'up' : st === 'error' ? 'down' : st === 'warn' ? 'warn' : '');

// A: Cron- und Job-Gesundheit
export function CronHealth({ ops, compact = false }) {
  const site = useSiteConfig();
  const agentBase = site.urls?.agentDashboardUrl || '';
  const agentCronLabel = site.urls?.agentCronLabel || 'Agent-Cron';
  const hostLabel = site.ops?.primaryHostLabel || 'Server';

  const { agentJobs, sys } = cronRows(ops, hostLabel);
  const all = [...agentJobs, ...sys];
  const bad = all.filter(r => r.st === 'error' || r.st === 'warn');
  const tone = !ops ? undefined : bad.some(r => r.st === 'error') ? 'down' : bad.length ? 'degraded' : all.length ? 'up' : undefined;
  const rows = compact ? (bad.length ? bad : agentJobs).slice(0, 6) : null;

  const Row = ({ r }) => (
    <li className="py-2">
      <div className="flex items-center gap-2 text-[14px]">
        <span className={`lx-led ${ledOf(r.st)}`} aria-hidden="true" />
        <span className="truncate flex-1 text-[var(--txt)]" title={r.sched ? `Plan: ${r.sched}` : undefined}>{r.name}</span>
        {r.who && <span className="lx-tag">{r.who}</span>}
        {r.streak > 1 && <span className="lx-tag down">{r.streak}× Fehler</span>}
        <span className="lx-num text-[12px] text-[var(--dim)] shrink-0 w-20 text-right" title={r.last || ''}>{ago(r.last)}</span>
      </div>
      {r.detail && (r.st === 'error' || r.st === 'warn') && (
        <div className={`text-[12px] mt-1 ml-4 ${r.st === 'error' ? 'text-[var(--down)]' : 'text-[var(--warn)]'} ${compact ? 'truncate' : ''}`} title={r.detail}>
          {r.detail}
        </div>
      )}
    </li>
  );

  return (
    <div className="lx-block" data-st={tone}>
      <Head
        icon={Clock}
        title="Cron & Jobs"
        right={agentBase ? <ExtLink href={`${agentBase}/cron`} track="server-cron-link">{agentCronLabel}</ExtLink> : null}
      />
      {!ops ? (
        <p className="text-[13px] text-[var(--dim)]">Status wird geladen …</p>
      ) : ops.nuc_error ? (
        <p className="text-[13px] text-[var(--down)]">{hostLabel} nicht erreichbar: {ops.nuc_error}</p>
      ) : all.length === 0 ? (
        <p className="text-[13px] text-[var(--dim)]">Keine Host-Daten zu Cron-Jobs vorhanden.</p>
      ) : compact ? (
        <>
          <div className="flex items-center gap-2 text-[13px] text-[var(--txt2)] mb-2 flex-wrap">
            <span className={`lx-led ${bad.length ? 'down' : 'up'}`} aria-hidden="true" />
            <span className={bad.length ? 'text-[var(--down)] font-medium' : 'text-[var(--up)] font-medium'}>
              {bad.length ? `${bad.length} mit Fehler` : 'Alle ok'}
            </span>
            <span className="text-[var(--dim)]">· {agentJobs.length} Agent-Jobs · {sys.length} System-Jobs</span>
          </div>
          <ul className="lx-list">{rows.map(r => <Row key={r.key} r={r} />)}</ul>
        </>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <span className="lx-label mb-2">Agent-Jobs</span>
            {agentJobs.length === 0
              ? <p className="text-[13px] text-[var(--dim)]">Keine Einträge.</p>
              : <ul className="lx-list">{agentJobs.map(r => <Row key={r.key} r={r} />)}</ul>}
          </div>
          <div>
            <span className="lx-label mb-2">System-Jobs ({hostLabel}-Crontab)</span>
            {sys.length === 0
              ? <p className="text-[13px] text-[var(--dim)]">Keine Einträge.</p>
              : <ul className="lx-list">{sys.map(r => <Row key={r.key} r={r} />)}</ul>}
          </div>
        </div>
      )}
    </div>
  );
}

// B: Vibe Kanban (Daten: /api/vk, Host-Export jede Minute)
export function useVk(intervalMs = 60000) {
  const [vk, setVk] = useState(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/vk', { cache: 'no-store' });
      const d = await r.json();
      setVk(r.ok ? d : { error: d?.error || `HTTP ${r.status}` });
    } catch (e) {
      setVk({ error: e?.message || 'Kanban-Feed nicht erreichbar' });
    }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, intervalMs); return () => clearInterval(t); }, [load, intervalMs]);
  return vk;
}

const VK_COLS = [
  ['todo', 'To do', ''],
  ['inprogress', 'In progress', 'acc'],
  ['inreview', 'In review', 'warn'],
  ['done', 'Done', 'up'],
];
const VK_REASON = { approval: 'Freigabe offen', failed: 'Fehlgeschlagen', review: 'Review' };

export function KanbanTile({ compact = false }) {
  const site = useSiteConfig();
  const vk = useVk();
  const name = site.kanban?.name || 'Vibe Kanban';
  const needsInputLabel = site.kanban?.needsInputLabel || 'Wartet auf dich';
  const boardUrl = site.kanban?.url || '';

  const ok = vk && !vk.error;
  const counts = (ok && vk.counts) || {};
  const waiting = (ok && vk.needs_input) || [];
  const running = (ok && vk.running) || [];
  const recent = (ok && vk.recent_done) || [];
  const tone = !vk ? undefined : vk.error ? 'down' : vk.stale ? 'degraded' : waiting.length ? 'warn' : running.length ? 'acc' : 'up';
  const limit = compact ? 3 : 8;

  const Item = ({ led, title, project, tag, time, timeTitle }) => (
    <li className="py-2">
      <div className="flex items-center gap-2 text-[14px]">
        <span className={`lx-led ${led}`} aria-hidden="true" />
        <span className="truncate flex-1 text-[var(--txt)]" title={title}>{title}</span>
        {tag && <span className="lx-tag">{tag}</span>}
        <span className="lx-num text-[12px] text-[var(--dim)] shrink-0 w-20 text-right" title={timeTitle || ''}>{ago(time)}</span>
      </div>
      {project && !compact && <div className="text-[12px] text-[var(--dim)] ml-4 mt-1 truncate">{project}</div>}
    </li>
  );

  const Section = ({ label, items, render }) => items.length === 0 ? null : (
    <div className="mt-3">
      <span className="lx-label mb-1">{label} ({items.length})</span>
      <ul className="lx-list">{items.slice(0, limit).map(render)}</ul>
      {items.length > limit && <p className="lx-meta mt-1">+ {items.length - limit} weitere auf dem Board</p>}
    </div>
  );

  return (
    <div className="lx-block" data-st={tone}>
      <Head
        icon={KanbanSquare}
        title={name}
        right={boardUrl ? <ExtLink href={boardUrl} track="kanban-board-open">Board öffnen</ExtLink> : null}
      />
      {!vk ? (
        <p className="text-[13px] text-[var(--dim)]">Status wird geladen …</p>
      ) : vk.error ? (
        <p className="text-[13px] text-[var(--down)]">{name} nicht erreichbar: {vk.error}</p>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-3">
            {VK_COLS.map(([k, label, led]) => (
              <div key={k} className="lx-stat-item">
                <div className={`lx-stat-val ${compact ? 'text-[22px]' : 'text-[26px]'}`}>{counts[k] ?? 0}</div>
                <span className="lx-meta flex items-center gap-1">
                  <span className={`lx-led ${led}`} aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </span>
              </div>
            ))}
          </div>
          {vk.stale && (
            <p className="text-[12px] text-[var(--warn)] mt-2">Daten veraltet (Stand {ago(vk.generated)})</p>
          )}
          <Section
            label={needsInputLabel}
            items={waiting}
            render={(t, i) => (
              <Item key={`w${i}`} led={t.status === 'failed' ? 'down' : 'warn'} title={t.title} project={t.project}
                tag={VK_REASON[t.status] || null} time={t.updated} timeTitle={t.updated} />
            )}
          />
          <Section
            label="Laufende Agents"
            items={running}
            render={(t, i) => (
              <Item key={`r${i}`} led="acc" title={t.title} project={t.project} tag={t.agent} time={t.started} timeTitle={t.started} />
            )}
          />
          {!compact && (
            <Section
              label="Erledigt (24 h)"
              items={recent}
              render={(t, i) => (
                <Item key={`d${i}`} led="up" title={t.title} project={t.project} time={t.finished} timeTitle={t.finished} />
              )}
            />
          )}
          {waiting.length === 0 && running.length === 0 && (
            <p className="text-[13px] text-[var(--dim)] mt-3">
              Nichts wartet, kein Agent läuft{recent.length ? ` · ${recent.length} erledigt (24 h)` : ''}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

// D: GPU 2 (Worker oder ComfyUI) mit Umschalt-Knopf
export function Gpu2Switch({ ops, reload }) {
  const site = useSiteConfig();
  const g = ops?.gpu2;
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);

  const OWNER = {
    comfyui: ['ComfyUI', site.ops?.gpu2ComfyDesc || 'Bilder & Videos (ComfyUI-Workflows)'],
    worker: ['LLM-Worker', site.ops?.gpu2WorkerDesc || 'Lokales LLM für das Gateway-Modell „worker“'],
    frei: ['Frei', 'Aktuell kein Modell auf GPU 2 geladen'],
  };
  const turboLabel = site.ops?.gpu2TurboLabel || 'GPU-Turbo';

  const send = async mode => {
    setBusy(mode); setMsg(null);
    try {
      const r = await fetch('/api/gpu2', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) });
      const d = await r.json();
      setMsg(d.ok ? 'Anfrage geschickt, Wechsel dauert ca. 20 s …' : d.error);
      for (const ms of [6000, 14000, 25000]) setTimeout(() => reload && reload(), ms);
    } catch (e) { setMsg(e.message); }
    setTimeout(() => setBusy(null), 20000);
  };

  const owner = g ? OWNER[g.owner] || [g.owner, ''] : ['Keine Host-Daten', 'Status vom Host-Sammler noch nicht verfügbar'];
  const last = g?.last_action;
  const fresh = last && Date.now() - new Date(last.at).getTime() < 10 * 60 * 1000;

  return (
    <div className="lx-block" data-st={!g ? undefined : g.owner === 'frei' ? 'degraded' : 'up'}>
      <Head
        icon={Cpu}
        title="GPU 2"
        right={g?.mode && g.mode !== 'auto'
          ? <span className="lx-tag warn">Fest: {g.mode}</span>
          : <span className="lx-meta">Automatik</span>}
      />
      <div className="flex items-center gap-2">
        <span className={`lx-led ${!g ? '' : g.owner === 'frei' ? 'warn' : 'up'}`} aria-hidden="true" />
        <span className="text-[18px] font-semibold text-[var(--txt)]">{owner[0]}</span>
        {g?.turbo && <span className="lx-tag warn">{turboLabel}</span>}
      </div>
      <p className="lx-meta mt-1 mb-4">{owner[1]}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-track="ai-gpu2-switch" className="lx-btn" disabled={!g || g.owner === 'comfyui' || g.turbo || !!busy} onClick={() => send('comfyui')}>
          <Film size={15} strokeWidth={1.6} aria-hidden="true" />
          <span>{busy === 'comfyui' ? 'Startet …' : 'ComfyUI starten'}</span>
        </button>
        <button type="button" data-track="ai-gpu2-switch" className="lx-btn" disabled={!g || g.owner === 'worker' || g.turbo || !!busy} onClick={() => send('worker')}>
          <Wrench size={15} strokeWidth={1.6} aria-hidden="true" />
          <span>{busy === 'worker' ? 'Startet …' : 'Worker zurückholen'}</span>
        </button>
      </div>
      {(msg || fresh) && (
        <p className={`text-[13px] mt-3 ${!msg && last?.status === 'refused' ? 'text-[var(--warn)]' : 'text-[var(--txt2)]'}`} role="status">
          {msg || `${last.text} (${ago(last.at)})`}
        </p>
      )}
      <div className="lx-note mt-4">
        <PhIcon name="info" size={16} className="text-[var(--dim)] mt-0.5" />
        <span>Ohne Jobs gibt ComfyUI die GPU nach ca. 6 min selbstständig an den Worker zurück.</span>
      </div>
    </div>
  );
}

// C: Speicher
export function StoragePanel({ ops }) {
  const disks = ops?.disks || [];
  const worst = disks.reduce((m, d) => Math.max(m, d.pct), 0);
  const fmt = gb => (gb >= 1000 ? `${(gb / 1000).toFixed(1)} TB` : `${gb} GB`);

  return (
    <div className="lx-block" data-st={!ops || disks.length === 0 ? undefined : worst >= 90 ? 'down' : worst >= 85 ? 'degraded' : 'up'}>
      <Head icon={HardDrive} title="Speicher" right={<span className="lx-meta">Warnung ab 85%</span>} />
      {disks.length === 0 ? (
        <p className="text-[13px] text-[var(--dim)]">Keine Speicherdaten vom Host vorhanden.</p>
      ) : (
        <div className="space-y-4">
          {disks.map(d => {
            const barTone = d.pct >= 90 ? 'down' : d.pct >= 85 ? 'warn' : '';
            return (
              <div key={`${d.host}${d.mount}`}>
                <div className="flex justify-between text-[13px] mb-1.5 gap-2">
                  <span className="text-[var(--txt)] truncate">
                    {d.host} · {d.mount === '/mnt/storage' ? 'NAS /mnt/storage' : d.mount === '/mnt/external' ? 'Extern /mnt/external' : d.mount}
                  </span>
                  <span className={`lx-num shrink-0 ${d.pct >= 90 ? 'text-[var(--down)]' : d.pct >= 85 ? 'text-[var(--warn)]' : 'text-[var(--dim)]'}`}>
                    {d.pct}% · {fmt(d.free_gb)} frei / {fmt(d.size_gb)}
                  </span>
                </div>
                <div className={`lx-bar ${barTone}`} role="progressbar" aria-valuenow={d.pct} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${Math.min(100, d.pct)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// C: Backups
export function BackupPanel({ ops }) {
  const list = ops?.backups || [];
  const bad = list.some(b => b.status === 'error');
  return (
    <div className="lx-block" data-st={!ops || list.length === 0 ? undefined : bad ? 'down' : list.some(b => b.status === 'warn') ? 'degraded' : 'up'}>
      <Head icon={Archive} title="Backups" />
      {list.length === 0 ? (
        <p className="text-[13px] text-[var(--dim)]">Keine Backup-Statusdaten vom Host vorhanden.</p>
      ) : (
        <ul className="lx-list">
          {list.map(b => (
            <li key={b.id} className="py-2">
              <div className="flex items-center gap-2 text-[14px]">
                <span className={`lx-led ${b.status === 'ok' ? 'up' : b.status === 'error' ? 'down' : b.status === 'warn' ? 'warn' : ''}`} aria-hidden="true" />
                <span className="truncate flex-1 text-[var(--txt)]">{b.name}</span>
                <span className={`lx-num text-[12px] shrink-0 ${b.status === 'error' ? 'text-[var(--down)]' : 'text-[var(--dim)]'}`} title={b.last || ''}>
                  {ago(b.last)}
                </span>
              </div>
              <div className="lx-meta ml-4">
                {b.where} · Soll: {b.soll}{b.count != null ? ` · ${b.count} Stände` : ''}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
