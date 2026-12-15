'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check, CircleDot, ExternalLink, FileText, RefreshCw, Search, Sparkles, User, Calendar as CalendarIcon, X,
} from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { ItemMenu, ItemMenuButton } from '@/components/ItemMenu';
import { useAssistant } from '@/components/AssistantProvider';

function formatGenerated(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(dateStr) {
  if (!dateStr) return '–';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

export default function ReportsPage() {
  const router = useRouter();
  const { askAbout, assistantName } = useAssistant();

  const [feed, setFeed] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [query, setQuery] = useState('');
  const [busyIds, setBusyIds] = useState(() => new Set());
  const searchRef = useRef(null);

  const load = useCallback(async ({ refresh = false } = {}) => {
    setError(null);
    if (refresh) setRefreshing(true);
    try {
      const url = refresh ? '/api/reports?refresh=1' : '/api/reports';
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setFeed(data);
    } catch (e) {
      setError(e?.message || 'Reports konnten nicht geladen werden');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Keyboard shortcut "/" focuses search
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleRead = useCallback(async (report) => {
    const nextRead = !report.read;
    setBusyIds(prev => new Set(prev).add(report.id));
    setFeed(prev => {
      if (!prev) return prev;
      const nextReports = prev.reports.map(r =>
        r.id === report.id ? { ...r, read: nextRead, read_at: nextRead ? new Date().toISOString() : null } : r
      );
      const unreadCount = nextReports.reduce((acc, r) => acc + (r.read ? 0 : 1), 0);
      const nextSources = (prev.sources || []).map(s => {
        if (s.id !== report.source) return s;
        return { ...s, unread_count: Math.max(0, (s.unread_count || 0) + (nextRead ? -1 : 1)) };
      });
      return { ...prev, reports: nextReports, unread_count: unreadCount, sources: nextSources };
    });

    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}/read`, {
        method: nextRead ? 'POST' : 'DELETE',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      load();
    } finally {
      setBusyIds(prev => {
        const next = new Set(prev);
        next.delete(report.id);
        return next;
      });
    }
  }, [load]);

  const reports = feed?.reports || [];
  const sources = feed?.sources || [];
  const unreadTotal = feed?.unread_count ?? reports.filter(r => !r.read).length;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return reports.filter(r => {
      if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
      if (onlyUnread && r.read) return false;
      if (needle) {
        const hay = `${r.title || ''} ${r.summary || ''} ${r.label || ''} ${r.author || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [reports, sourceFilter, onlyUnread, query]);

  if (error && !feed) {
    return (
      <div>
        <header className="lx-head">
          <div>
            <h1>Reports</h1>
            <span className="lx-sub">Agent-Reports &amp; Vorschläge</span>
          </div>
        </header>
        <ErrorState error={error} onRetry={() => load({ refresh: true })} />
      </div>
    );
  }

  if (!feed) {
    return <LoadingState title="Reports" label="Reports werden geladen …" />;
  }

  return (
    <div>
      <header className="lx-head">
        <div className="min-w-0">
          <h1>Reports</h1>
          <span className="lx-sub flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              <span className="lx-num text-[var(--txt)]">{reports.length}</span> gesamt
            </span>
            <span aria-hidden="true">·</span>
            <span className={unreadTotal > 0 ? 'text-[var(--acc-text)]' : ''}>
              <span className="lx-num">{unreadTotal}</span> ungelesen
            </span>
            {feed.generated && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Stand <span className="lx-num">{formatGenerated(feed.generated)}</span>
                </span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-stretch gap-2 w-full md:w-[380px]">
          <div className="lx-search flex-1 min-w-0">
            <Search size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Titel oder Kurzfassung suchen …"
              aria-label="Reports durchsuchen"
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[var(--dim)] hover:text-[var(--txt)] bg-transparent border-0 cursor-pointer p-1"
                aria-label="Suche leeren"
              >
                <X size={14} strokeWidth={1.8} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <button
            type="button"
            data-track="reports-refresh"
            onClick={() => load({ refresh: true })}
            disabled={refreshing}
            className="lx-btn icon"
            aria-label="Reports aktualisieren"
            title="Aktualisieren"
          >
            <RefreshCw size={16} strokeWidth={1.6} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </header>

      {error && (
        <div className="lx-note mb-4 text-[var(--warn)]" role="status">
          <span>Aktualisierung fehlgeschlagen: {error}</span>
        </div>
      )}

      {/* Filter-Chips: Quelle + Nur ungelesene */}
      <div className="flex flex-wrap items-center gap-2 mb-5" role="region" aria-label="Report-Filter">
        <button
          type="button"
          data-track="reports-filter-source"
          aria-pressed={sourceFilter === 'all'}
          onClick={() => setSourceFilter('all')}
          className={`lx-chip ${sourceFilter === 'all' ? 'on' : ''}`}
        >
          <span>Alle</span>
          <span className="lx-num text-[11px] opacity-80">{reports.length}</span>
        </button>

        {sources.map(src => {
          const active = sourceFilter === src.id;
          return (
            <button
              key={src.id}
              type="button"
              data-track="reports-filter-source"
              aria-pressed={active}
              onClick={() => setSourceFilter(active ? 'all' : src.id)}
              className={`lx-chip ${active ? 'on' : ''}`}
            >
              <span>{src.label}</span>
              <span className="lx-num text-[11px] opacity-80">{src.count}</span>
            </button>
          );
        })}

        <button
          type="button"
          data-track="reports-filter-unread"
          aria-pressed={onlyUnread}
          onClick={() => setOnlyUnread(v => !v)}
          className={`lx-chip ml-auto ${onlyUnread ? 'on' : ''}`}
        >
          <CircleDot size={13} strokeWidth={1.8} aria-hidden="true" />
          <span>Nur ungelesene</span>
          <span className="lx-num text-[11px] opacity-80">{unreadTotal}</span>
        </button>
      </div>

      {/* Report-Liste */}
      {filtered.length === 0 ? (
        <EmptyState
          title={reports.length === 0 ? 'Noch keine Reports vorhanden' : 'Keine passenden Reports'}
          description={
            reports.length === 0
              ? 'Sobald das Export-Skript Reports in reports.json ablegt, erscheinen sie hier.'
              : 'Für den aktuellen Filter oder Suchbegriff gibt es keine Treffer.'
          }
          actionLabel={reports.length > 0 ? 'Filter zurücksetzen' : undefined}
          onAction={
            reports.length > 0
              ? () => {
                  setSourceFilter('all');
                  setOnlyUnread(false);
                  setQuery('');
                }
              : undefined
          }
        />
      ) : (
        <ul className="lx-list" aria-label="Reports-Liste">
          {filtered.map(report => {
            const busy = busyIds.has(report.id);
            const askCtx = {
              type: 'report',
              id: report.id,
              title: report.title,
              source: report.label,
              author: report.author,
              date: report.date,
              summary: report.summary,
              description: report.summary,
            };
            const menuLabel = `Aktionen für „${report.title}“`;
            const actions = [
              {
                key: 'open',
                label: 'Öffnen',
                icon: ExternalLink,
                onSelect: () => router.push(`/reports/${encodeURIComponent(report.id)}`),
              },
              {
                key: 'toggle-read',
                label: report.read ? 'Als ungelesen markieren' : 'Als gelesen markieren',
                icon: report.read ? CircleDot : Check,
                disabled: busy,
                onSelect: () => toggleRead(report),
              },
              {
                key: 'ask',
                label: `${assistantName} fragen`,
                icon: Sparkles,
                separatorBefore: true,
                onSelect: () => askAbout(askCtx),
              },
            ];

            return (
              <ItemMenu key={report.id} actions={actions} label={menuLabel} asChild>
                <li
                  data-report-id={report.id}
                  data-unread={!report.read ? 'true' : 'false'}
                  className="py-3.5 flex items-start gap-3 transition-colors hover:bg-[var(--n2)] -mx-2 px-2"
                >
                  <Link
                    href={`/reports/${encodeURIComponent(report.id)}`}
                    className="flex-1 min-w-0 block group"
                  >
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      {!report.read && (
                        <span className="lx-tag acc" data-badge="unread">
                          neu
                        </span>
                      )}
                      <span className="lx-tag">{report.label}</span>
                      {report.author && (
                        <span className="inline-flex items-center gap-1 text-[12px] text-[var(--txt2)]">
                          <User size={12} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
                          <span>{report.author}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 lx-num text-[12px] text-[var(--dim)]">
                        <CalendarIcon size={12} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
                        <span>{formatDate(report.date)}</span>
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2 min-w-0">
                      <FileText
                        size={15}
                        strokeWidth={1.6}
                        className={`shrink-0 translate-y-[2px] ${report.read ? 'text-[var(--dim)]' : 'text-[var(--acc)]'}`}
                        aria-hidden="true"
                      />
                      <h2
                        className={`text-[16px] leading-snug break-words group-hover:text-[var(--acc)] transition-colors ${
                          report.read ? 'font-medium text-[var(--txt2)]' : 'font-semibold text-[var(--txt)]'
                        }`}
                      >
                        {report.title}
                      </h2>
                    </div>

                    {report.summary && (
                      <p className="m-0 mt-1.5 text-[13.5px] leading-relaxed text-[var(--dim)] line-clamp-2 break-words">
                        {report.summary}
                      </p>
                    )}
                  </Link>

                  <div className="shrink-0 flex items-center pt-0.5">
                    <ItemMenuButton actions={actions} label={menuLabel} track="reports-menu" />
                  </div>
                </li>
              </ItemMenu>
            );
          })}
        </ul>
      )}
    </div>
  );
}
