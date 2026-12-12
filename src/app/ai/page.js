'use client';
import { useEffect, useState } from 'react';
import {
  MessageSquare, History, Clock, Code2, Network, Workflow, Image as ImageIcon, Film, Brain, Wrench, Layers,
  FlaskConical, Database, Fish, Mic, Palette, Users, FolderOpen, Sparkles, Bot, Globe,
} from 'lucide-react';
import { useOps, KanbanTile, Gpu2Switch } from '@/components/OpsPanels';
import { PhIcon } from '@/components/PhosphorIcons';
import { useSiteConfig } from '@/components/SiteConfigProvider';

const ICON_MAP = {
  code: Code2,
  bot: Bot,
  network: Network,
  workflow: Workflow,
  film: Film,
  image: ImageIcon,
  sparkles: Sparkles,
  flask: FlaskConical,
  database: Database,
  fish: Fish,
  mic: Mic,
  palette: Palette,
  users: Users,
  folder: FolderOpen,
  globe: Globe,
};

const MODELS = [
  { st: 'brain', name: 'Brain', icon: Brain },
  { st: 'worker', name: 'Worker', icon: Wrench },
  { st: 'embed', name: 'Embeddings', icon: Layers },
  { st: 'gateway', name: 'Gateway', icon: Network },
];

const led = s => (s === 'online' ? 'up' : s === 'offline' ? 'down' : s === 'degraded' ? 'warn' : '');
const statusWord = s => (s === 'online' ? 'online' : s === 'offline' ? 'aus' : s === 'degraded' ? 'eingeschränkt' : 'unbekannt');

export default function AiPage() {
  const site = useSiteConfig();
  const [st, setSt] = useState({});
  const [isPc, setIsPc] = useState(true);
  const [ops, reloadOps] = useOps();

  const agentBase = site.urls?.agentDashboardUrl || '';
  const agents = site.ai?.agents || [];
  const agentsNote = site.ai?.agentsNote || '';
  const webTools = site.ai?.webTools || [];
  const pcLauncher = site.ai?.pcLauncher || { enabled: false, tools: [] };
  const pcTools = pcLauncher.tools || [];
  const pcScheme = pcLauncher.scheme || 'labai';

  useEffect(() => {
    setIsPc(/Windows/i.test(navigator.userAgent));
    const load = async () => {
      try {
        const r = await fetch('/api/server-status', { cache: 'no-store' });
        const d = await r.json();
        if (Array.isArray(d)) setSt(Object.fromEntries(d.map(s => [s.service_name, s])));
      } catch {}
    };
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const agentHostStatus = st.hermes?.status;
  const detail = k => {
    let d = st[k]?.details;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = null; } }
    if (!d || typeof d !== 'object') return '';
    return d.modell && d.modell !== '-' ? d.modell : d.gpu2 || d.datenbank || '';
  };

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>KI-Zentrale</h1>
          <span className="lx-sub">Agents anschreiben · Tools öffnen · alles über das LLM-Gateway</span>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Modell-Status">
          {MODELS.map(m => {
            const s = st[m.st]?.status;
            return (
              <span key={m.st} className="lx-tag" title={detail(m.st) || statusWord(s)}>
                <span className={`lx-led ${led(s)}`} aria-hidden="true" />
                <span>{m.name}</span>
              </span>
            );
          })}
        </div>
      </header>

      {/* 01 Agents */}
      <section aria-label="Agents">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">01</span>
            <span>Agents</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map(a => (
            <div key={a.id} className={a.primary ? 'lx-panel acc' : 'lx-block'}>
              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 flex items-center justify-center shrink-0 lx-num text-[22px] font-medium ${a.primary ? 'bg-[var(--acc-tint)] text-[var(--acc-text)]' : 'bg-[var(--raise)] text-[var(--txt)]'}`}>
                  {a.initial || a.name?.slice(0, 1) || 'A'}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[20px]">{a.name}</h3>
                    <span className="inline-flex items-center gap-1.5 text-[12px]">
                      <span className={`lx-led ${led(agentHostStatus)}`} aria-hidden="true" />
                      <span className={agentHostStatus === 'online' ? 'text-[var(--up)]' : agentHostStatus === 'offline' ? 'text-[var(--down)]' : 'text-[var(--dim)]'}>
                        {statusWord(agentHostStatus)}
                      </span>
                    </span>
                  </div>
                  <div className="text-[14px] text-[var(--txt2)] mt-1">{a.role}</div>
                  <div className="lx-meta mt-0.5">{a.model}</div>
                </div>
              </div>
              {agentBase && (
                <div className="flex flex-wrap gap-2 mt-5">
                  <a data-track={`ai-agent-${a.id}`} className={`lx-btn ${a.primary ? 'primary' : ''}`} href={`${agentBase}/chat?profile=${a.id}`} target="_blank" rel="noopener noreferrer">
                    <MessageSquare size={15} strokeWidth={1.6} aria-hidden="true" />
                    <span>Schreiben</span>
                  </a>
                  <a data-track={`ai-agent-${a.id}`} className="lx-btn" href={`${agentBase}/sessions?profile=${a.id}`} target="_blank" rel="noopener noreferrer">
                    <History size={15} strokeWidth={1.6} aria-hidden="true" />
                    <span>Verläufe</span>
                  </a>
                  <a data-track={`ai-agent-${a.id}`} className="lx-btn ghost" href={`${agentBase}/cron?profile=${a.id}`} target="_blank" rel="noopener noreferrer">
                    <Clock size={15} strokeWidth={1.6} aria-hidden="true" />
                    <span>Cron-Jobs</span>
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>

        {agentsNote && (
          <div className="lx-note mt-4">
            <PhIcon name="info" size={18} className="text-[var(--dim)] mt-0.5" />
            <span>{agentsNote}</span>
          </div>
        )}
      </section>

      {/* 02 Aufgaben & GPU 2 */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">02</span>
            <span>Aufgaben &amp; GPU 2</span>
          </h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4">
          <KanbanTile ops={ops} />
          <Gpu2Switch ops={ops} reload={reloadOps} />
        </div>
      </section>

      {/* 03 Im Browser */}
      <section className="lx-sec">
        <div className="lx-sec-head">
          <h2 className="lx-sec-title">
            <span className="lx-sec-num" aria-hidden="true">03</span>
            <span>Im Browser · PC und Handy</span>
          </h2>
        </div>
        <div className="hub-grid">
          {webTools.map(w => {
            const s = w.st ? st[w.st]?.status : undefined;
            const Icon = ICON_MAP[w.icon] || Globe;
            return (
              <a
                key={w.name}
                className="svc-card"
                href={w.url}
                target="_blank"
                rel="noopener noreferrer"
                data-track="ai-web-tool"
                data-st={s === 'online' ? 'up' : s === 'offline' ? 'down' : undefined}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon size={18} strokeWidth={1.6} className="text-[var(--txt2)] shrink-0" aria-hidden="true" />
                    <span className="text-[16px] font-semibold text-[var(--txt)] truncate">{w.name}</span>
                  </div>
                  {w.st && (
                    <span className="inline-flex items-center gap-1.5 shrink-0 text-[12px]">
                      <span className={`lx-led ${led(s)}`} aria-hidden="true" />
                      <span className={s === 'online' ? 'text-[var(--up)]' : s === 'offline' ? 'text-[var(--down)]' : 'text-[var(--dim)]'}>
                        {statusWord(s)}
                      </span>
                    </span>
                  )}
                </div>
                <div className="text-[13px] text-[var(--txt2)]">{w.desc}</div>
                <div className="flex items-center justify-between gap-2 mt-auto pt-1 flex-wrap">
                  <span className="lx-num text-[12px] text-[var(--dim)] break-all">
                    {(w.url || '').replace(/^https?:\/\//, '')}{w.note ? ` · ${w.note}` : ''}
                  </span>
                  {w.host && <span className="lx-tag">{w.host}</span>}
                </div>
              </a>
            );
          })}
        </div>
      </section>

      {/* 04 Auf dem PC starten */}
      {pcLauncher.enabled && pcTools.length > 0 && (
        <section className="lx-sec">
          <div className="lx-sec-head">
            <h2 className="lx-sec-title">
              <span className="lx-sec-num" aria-hidden="true">04</span>
              <span>Auf dem PC starten</span>
            </h2>
          </div>

          {!isPc && pcLauncher.disabledHint && (
            <div className="lx-note mb-4">
              <PhIcon name="info" size={18} className="text-[var(--dim)] mt-0.5" />
              <span>{pcLauncher.disabledHint}</span>
            </div>
          )}

          <div className="hub-grid">
            {pcTools.map(p => {
              const Icon = ICON_MAP[p.icon] || Globe;
              const targetHref = p.href || `${pcScheme}://${p.id}`;
              return (
                <a
                  key={p.id}
                  className="svc-card"
                  href={targetHref}
                  data-track="ai-pc-starter"
                  aria-disabled={!isPc}
                  tabIndex={!isPc ? -1 : undefined}
                  style={!isPc ? { opacity: 0.45, pointerEvents: 'none' } : undefined}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon size={18} strokeWidth={1.6} className="text-[var(--txt2)] shrink-0" aria-hidden="true" />
                      <span className="text-[16px] font-semibold text-[var(--txt)] truncate">{p.name}</span>
                    </div>
                    <span className={`lx-tag ${p.warn ? 'warn' : ''}`}>{p.warn ? 'Key fehlt' : 'PC'}</span>
                  </div>
                  <div className="text-[13px] text-[var(--txt2)]">{p.desc}</div>
                  <div className="lx-num text-[12px] text-[var(--dim)] mt-auto pt-1 break-all">
                    {targetHref}
                  </div>
                </a>
              );
            })}
          </div>

          {pcLauncher.note && (
            <div className="lx-note mt-4">
              <PhIcon name="info" size={18} className="text-[var(--dim)] mt-0.5" />
              <span>{pcLauncher.note}</span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
