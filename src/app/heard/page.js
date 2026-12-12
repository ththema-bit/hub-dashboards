'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Download, Trash2, ChevronDown, ChevronRight, RefreshCw, FileText } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { PhIcon } from '@/components/PhosphorIcons';
import { AskButton } from '@/components/AskButton';

const TZ = 'Europe/Berlin';

function formatTimeMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '–';
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

function formatDayLabel(isoDay) {
  if (!isoDay || !/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) return isoDay || '';
  const [y, m, d] = isoDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
}

function formatDayLong(isoDay) {
  if (!isoDay || !/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) return isoDay || '';
  const [y, m, d] = isoDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

function lineKey(line, idx) {
  return line?.id != null ? String(line.id) : `line-${idx}`;
}

function digestKey(digest, idx) {
  return digest?.id != null ? String(digest.id) : `digest-${idx}`;
}

function linesForDigest(lines, digest) {
  return (lines || []).filter(
    l => typeof l.start === 'number' && l.start >= digest.from && l.start <= digest.to
  );
}

function buildMarkdown(dayData) {
  const out = [];
  out.push(`# Mitschrift ${dayData.day} (${formatDayLong(dayData.day)})`);
  out.push('');
  const digests = Array.isArray(dayData.digests) ? dayData.digests : [];
  const lines = Array.isArray(dayData.lines) ? dayData.lines : [];

  if (digests.length > 0) {
    out.push('## Zusammenfassungen');
    out.push('');
    for (const d of digests) {
      out.push(`### ${d.title || 'Abschnitt'} (${formatTimeMs(d.from)} – ${formatTimeMs(d.to)})`);
      out.push('');
      if (Array.isArray(d.points) && d.points.length) {
        for (const p of d.points) out.push(`- ${p}`);
        out.push('');
      }
      if (Array.isArray(d.actions) && d.actions.length) {
        out.push('**Aktionen:**');
        for (const a of d.actions) out.push(`- [ ] ${a}`);
        out.push('');
      }
    }
  }

  out.push('## Zeitleiste');
  out.push('');
  if (lines.length === 0) {
    out.push('_Keine Zeilen vorhanden._');
  } else {
    for (const l of lines) {
      out.push(`- **${formatTimeMs(l.start)}** ${l.text}`);
    }
  }
  out.push('');
  return out.join('\n');
}

export default function HeardPage() {
  const [days, setDays] = useState(null);
  const [selectedDay, setSelectedDay] = useState(null);
  const [dayData, setDayData] = useState(null);
  const [loadingDay, setLoadingDay] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const [q, setQ] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const [highlight, setHighlight] = useState(null);
  const [openDigests, setOpenDigests] = useState(() => new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const searchTimer = useRef(null);

  const loadDays = useCallback(async (keepDay = null) => {
    setBusy(true);
    try {
      const r = await fetch('/api/heard/days', { cache: 'no-store' });
      const list = await r.json();
      if (!r.ok || !Array.isArray(list)) throw new Error(list?.error || `HTTP ${r.status}`);
      setDays(list);
      setError(null);
      setSelectedDay(prev => {
        const target = keepDay || prev;
        if (target && list.some(d => d.day === target)) return target;
        return list[0]?.day || null;
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  const loadDay = useCallback(async day => {
    if (!day) { setDayData(null); return; }
    setLoadingDay(true);
    setConfirmDelete(false);
    try {
      const r = await fetch(`/api/heard/days/${encodeURIComponent(day)}`, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setDayData(d);
      setOpenDigests(new Set());
    } catch (e) {
      setError(e.message);
      setDayData(null);
    } finally {
      setLoadingDay(false);
    }
  }, []);

  useEffect(() => { loadDays(); }, [loadDays]);

  useEffect(() => {
    if (selectedDay) loadDay(selectedDay);
    else setDayData(null);
  }, [selectedDay, loadDay]);

  useEffect(() => {
    clearTimeout(searchTimer.current);
    const trimmed = q.trim();
    if (!trimmed) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/heard/search?q=${encodeURIComponent(trimmed)}`, { cache: 'no-store' });
        const d = await r.json();
        setSearchResults(Array.isArray(d.results) ? d.results : []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(searchTimer.current);
  }, [q]);

  useEffect(() => {
    if (!highlight || !dayData || dayData.day !== highlight.day) return;
    const domId = highlight.type === 'digest'
      ? `heard-digest-${highlight.id}`
      : `heard-line-${highlight.id}`;
    const timer = setTimeout(() => {
      const el = document.getElementById(domId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => clearTimeout(timer);
  }, [highlight, dayData]);

  const jumpToHit = hit => {
    setHighlight({ day: hit.day, type: hit.type, id: String(hit.id) });
    if (selectedDay !== hit.day) setSelectedDay(hit.day);
  };

  const toggleDigestLines = key => {
    setOpenDigests(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExportMd = () => {
    if (!dayData) return;
    const md = buildMarkdown(dayData);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mitschrift-${dayData.day}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDeleteDay = async () => {
    if (!selectedDay || deleting) return;
    setDeleting(true);
    try {
      const r = await fetch(`/api/heard/days/${encodeURIComponent(selectedDay)}`, { method: 'DELETE' });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error || `HTTP ${r.status}`);
      }
      setConfirmDelete(false);
      setDayData(null);
      setHighlight(null);
      await loadDays(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setDeleting(false);
    }
  };

  const lineDigestLabel = useMemo(() => {
    if (!dayData?.lines || !dayData?.digests) return new Map();
    const map = new Map();
    dayData.lines.forEach((l, i) => {
      const d = dayData.digests.find(dg => l.start >= dg.from && l.start <= dg.to);
      if (d) map.set(lineKey(l, i), d.title || 'Abschnitt');
    });
    return map;
  }, [dayData]);

  if (days === null && !error) return <LoadingState title="Mitschriften" label="Mitschriften werden geladen …" />;
  if (error && days === null) return <ErrorState error={`Mitschriften konnten nicht geladen werden: ${error}`} onRetry={() => loadDays()} />;

  const activeDayMeta = (days || []).find(d => d.day === selectedDay) || null;
  const digests = Array.isArray(dayData?.digests) ? dayData.digests : [];
  const lines = Array.isArray(dayData?.lines) ? dayData.lines : [];

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>Mitschriften</h1>
          <span className="lx-sub">Minimal Launcher (Heard) · Zusammenfassungen &amp; Zeitleiste (Europe/Berlin)</span>
        </div>
        <div className="flex items-stretch gap-2 w-full md:w-[380px]">
          <div className="lx-search flex-1 min-w-0">
            <Search size={16} strokeWidth={1.6} className="text-[var(--dim)] shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') { setQ(''); setSearchResults(null); } }}
              placeholder="Mitschriften durchsuchen …"
              autoComplete="off"
              aria-label="Mitschriften durchsuchen"
            />
            {q && (
              <button
                type="button"
                onClick={() => { setQ(''); setSearchResults(null); }}
                className="pj-icon !w-9 !h-9 -mr-1.5"
                aria-label="Suche leeren"
              >
                <PhIcon name="x" size={16} />
              </button>
            )}
          </div>
          <button
            type="button"
            data-track="heard-refresh"
            onClick={() => loadDays(selectedDay)}
            disabled={busy}
            className="lx-btn icon shrink-0"
            aria-label="Aktualisieren"
            title="Aktualisieren"
          >
            <RefreshCw size={15} strokeWidth={1.6} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </header>

      {error && (
        <div className="lx-block mb-4 text-[13px] text-[var(--down)] flex items-center gap-2" data-st="down" role="alert">
          <PhIcon name="x" size={16} />
          <span>Fehler: {error}</span>
        </div>
      )}

      {/* Suchergebnisse */}
      {q.trim() && (
        <section className="lx-panel acc mb-6" aria-label="Suchergebnisse">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="lx-label acc">
              {searching ? 'Suche läuft …' : `${searchResults?.length || 0} Treffer für „${q.trim()}“`}
            </span>
            <button type="button" onClick={() => { setQ(''); setSearchResults(null); }} className="lx-btn ghost">
              Schließen
            </button>
          </div>
          {!searching && searchResults && searchResults.length === 0 && (
            <p className="text-[14px] text-[var(--dim)]">Keine passenden Zeilen oder Zusammenfassungen gefunden.</p>
          )}
          {!searching && searchResults && searchResults.length > 0 && (
            <ul className="lx-list max-h-72 overflow-y-auto">
              {searchResults.map((hit, idx) => (
                <li key={`${hit.day}-${hit.type}-${hit.id}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => jumpToHit(hit)}
                    className="w-full text-left py-2.5 px-2 -mx-2 hover:bg-[var(--n4)] cursor-pointer bg-transparent border-0 block transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--dim)] mb-1">
                      <span className="lx-num text-[var(--acc)] font-medium">{hit.day}</span>
                      <span className="lx-num">{formatTimeMs(hit.ts)}</span>
                      <span className={`lx-tag ${hit.type === 'digest' ? 'acc' : ''}`}>
                        {hit.type === 'digest' ? 'Digest' : 'Zeile'}
                      </span>
                    </div>
                    <div className="text-[14px] text-[var(--txt)] break-words">{hit.snippet}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {(days || []).length === 0 ? (
        <EmptyState
          title="Noch keine Mitschriften vorhanden"
          description="Sobald der Minimal Launcher Tage per PUT /api/heard/days/YYYY-MM-DD sendet, erscheinen sie hier."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
          {/* Mobil: Tage als Auswahl oben */}
          <div className="lg:hidden">
            <label htmlFor="heard-day-select" className="lx-label mb-1">Tag auswählen</label>
            <select
              id="heard-day-select"
              value={selectedDay || ''}
              onChange={e => { setSelectedDay(e.target.value); setHighlight(null); }}
              className="lx-input"
            >
              {days.map(d => (
                <option key={d.day} value={d.day}>
                  {formatDayLabel(d.day)} — {d.digest_count} {d.digest_count === 1 ? 'Gespräch' : 'Gespräche'} · {d.line_count} Zeilen
                </option>
              ))}
            </select>
          </div>

          {/* Desktop: Tage links als ruhige Haarlinien-Liste */}
          <aside className="hidden lg:block" aria-label="Tage">
            <span className="lx-label mb-3">
              {days.length} {days.length === 1 ? 'Tag' : 'Tage'} gespeichert
            </span>
            <ul className="lx-list">
              {days.map(d => {
                const active = d.day === selectedDay;
                return (
                  <li key={d.day}>
                    <button
                      type="button"
                      data-track="heard-day-select"
                      onClick={() => { setSelectedDay(d.day); setHighlight(null); }}
                      data-heard-day={d.day}
                      aria-current={active ? 'true' : undefined}
                      className={`w-full text-left py-3 px-3 cursor-pointer border-0 block transition-colors ${
                        active
                          ? 'bg-[var(--n3)] shadow-[inset_0_2px_0_var(--acc)]'
                          : 'bg-transparent hover:bg-[var(--n2)]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`text-[15px] font-semibold ${active ? 'text-[var(--txt)]' : 'text-[var(--txt2)]'}`}>
                          {formatDayLabel(d.day)}
                        </span>
                        <span className="lx-num text-[12px] text-[var(--dim)] shrink-0">
                          {d.digest_count} {d.digest_count === 1 ? 'Gespräch' : 'Gespräche'}
                        </span>
                      </div>
                      <div className="lx-meta mt-0.5 flex items-center justify-between gap-2">
                        <span className="lx-num">{d.line_count} Zeilen</span>
                        {d.first_ms != null && (
                          <span className="lx-num">{formatTimeMs(d.first_ms)}–{formatTimeMs(d.last_ms ?? d.first_ms)}</span>
                        )}
                      </div>
                      {Array.isArray(d.digest_titles) && d.digest_titles.length > 0 && (
                        <div className="text-[13px] text-[var(--dim)] mt-1 truncate">
                          {d.digest_titles.join(' · ')}
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Rechts: ausgewählter Tag */}
          <div className="min-w-0">
            {loadingDay && !dayData ? (
              <LoadingState label="Tagesmitschrift wird geladen …" />
            ) : !dayData ? (
              <EmptyState title="Wähle einen Tag aus" />
            ) : (
              <div>
                {/* Schwerpunkt-Panel: Tageskopf mit Export & Löschen */}
                <div className="lx-panel acc mb-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <span className="lx-label acc mb-1">Ausgewählter Tag</span>
                      <h2 className="text-[22px]">{formatDayLong(dayData.day)}</h2>
                      <div className="lx-meta mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span><span className="lx-num">{digests.length}</span> {digests.length === 1 ? 'Zusammenfassung' : 'Zusammenfassungen'}</span>
                        <span aria-hidden="true">·</span>
                        <span><span className="lx-num">{lines.length}</span> Zeilen</span>
                        {activeDayMeta?.first_ms != null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="lx-num">
                              {formatTimeMs(activeDayMeta.first_ms)}–{formatTimeMs(activeDayMeta.last_ms ?? activeDayMeta.first_ms)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <AskButton
                        context={{
                          type: 'heard',
                          id: dayData.day,
                          title: `Mitschrift ${dayData.day} (${formatDayLong(dayData.day)})`,
                          description: digests.length
                            ? digests.map(d => `${d.title}: ${(d.points || []).join('; ')}`).join(' | ').slice(0, 600)
                            : lines.slice(0, 8).map(l => l.text).join(' ').slice(0, 600),
                          notes: `${digests.length} Zusammenfassungen, ${lines.length} Zeilen`,
                        }}
                      />
                      <button type="button" data-track="heard-export-md" onClick={handleExportMd} className="lx-btn primary">
                        <Download size={15} strokeWidth={1.6} aria-hidden="true" />
                        <span>Markdown</span>
                      </button>

                      {!confirmDelete ? (
                        <button type="button" onClick={() => setConfirmDelete(true)} className="lx-btn danger">
                          <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                          <span>Löschen</span>
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 bg-[var(--n1)] px-3 py-1.5">
                          <span className="text-[13px] text-[var(--down)]">Tag wirklich löschen?</span>
                          <button type="button" onClick={handleDeleteDay} disabled={deleting} className="lx-btn danger">
                            {deleting ? 'Löscht …' : 'Ja, löschen'}
                          </button>
                          <button type="button" onClick={() => setConfirmDelete(false)} className="lx-btn ghost">
                            Abbrechen
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 01 Zusammenfassungen */}
                <section className="mb-8" aria-label="Zusammenfassungen">
                  <div className="lx-sec-head">
                    <h2 className="lx-sec-title">
                      <span className="lx-sec-num" aria-hidden="true">01</span>
                      <span>Zusammenfassungen</span>
                      <span className="lx-num text-[13px] text-[var(--dim)] font-normal">{digests.length}</span>
                    </h2>
                  </div>

                  {digests.length === 0 ? (
                    <p className="text-[14px] text-[var(--dim)]">Für diesen Tag gibt es noch keine Zusammenfassungen.</p>
                  ) : (
                    <div className="space-y-4">
                      {digests.map((d, idx) => {
                        const dk = digestKey(d, idx);
                        const matchedLines = linesForDigest(lines, d);
                        const isOpen = openDigests.has(dk);
                        const isHit = highlight?.day === dayData.day && highlight?.type === 'digest' && highlight?.id === dk;

                        return (
                          <article
                            key={dk}
                            id={`heard-digest-${dk}`}
                            className="lx-block"
                            data-st={isHit ? 'up' : undefined}
                          >
                            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                              <h3>{d.title || 'Zusammenfassung'}</h3>
                              <span className="lx-num text-[13px] text-[var(--dim)] shrink-0">
                                {formatTimeMs(d.from)}–{formatTimeMs(d.to)}
                              </span>
                            </div>

                            {Array.isArray(d.points) && d.points.length > 0 && (
                              <ul className="list-disc pl-5 space-y-1.5 text-[15px] text-[var(--txt)] mb-4">
                                {d.points.map((p, pi) => (
                                  <li key={pi} className="break-words">{p}</li>
                                ))}
                              </ul>
                            )}

                            {Array.isArray(d.actions) && d.actions.length > 0 && (
                              <div className="mb-4 pt-3 border-t border-[var(--line)] space-y-2">
                                <span className="lx-label">Aktionen</span>
                                {d.actions.map((a, ai) => (
                                  <div key={ai} className="flex items-start gap-2 text-[14px] text-[var(--txt)]">
                                    <PhIcon name="check" size={16} className="text-[var(--acc2)] mt-1" />
                                    <span className="break-words">{a}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="pt-2 border-t border-[var(--line)]">
                              <button
                                type="button"
                                data-track="heard-digest-toggle"
                                onClick={() => toggleDigestLines(dk)}
                                aria-expanded={isOpen}
                                className="lx-btn ghost -ml-4"
                              >
                                {isOpen ? <ChevronDown size={15} strokeWidth={1.6} aria-hidden="true" /> : <ChevronRight size={15} strokeWidth={1.6} aria-hidden="true" />}
                                <FileText size={14} strokeWidth={1.6} aria-hidden="true" />
                                <span>
                                  {matchedLines.length === 0
                                    ? 'Keine Zeilen im Zeitraum'
                                    : isOpen
                                      ? `${matchedLines.length} zugehörige Zeilen ausblenden`
                                      : `${matchedLines.length} zugehörige Zeilen anzeigen`}
                                </span>
                              </button>

                              {isOpen && matchedLines.length > 0 && (
                                <div className="mt-2 pl-4 border-l-2 border-[var(--line2)] space-y-2">
                                  {matchedLines.map((l, li) => (
                                    <div key={lineKey(l, li)} className="flex items-baseline gap-3 text-[14px]">
                                      <span className="lx-num text-[12px] text-[var(--dim)] shrink-0">{formatTimeMs(l.start)}</span>
                                      <span className="text-[var(--txt2)] break-words">{l.text}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 02 Zeitleiste */}
                <section aria-label="Zeitleiste">
                  <div className="lx-sec-head">
                    <h2 className="lx-sec-title">
                      <span className="lx-sec-num" aria-hidden="true">02</span>
                      <span>Zeitleiste</span>
                      <span className="lx-num text-[13px] text-[var(--dim)] font-normal">{lines.length} Zeilen</span>
                    </h2>
                  </div>

                  {lines.length === 0 ? (
                    <p className="text-[14px] text-[var(--dim)]">Keine Mitschrift-Zeilen für diesen Tag.</p>
                  ) : (
                    <ul className="lx-list">
                      {lines.map((l, idx) => {
                        const lk = lineKey(l, idx);
                        const isHit = highlight?.day === dayData.day && highlight?.type === 'line' && highlight?.id === lk;
                        const dTitle = lineDigestLabel.get(lk);

                        return (
                          <li
                            key={lk}
                            id={`heard-line-${lk}`}
                            className={`flex items-baseline gap-4 py-3 text-[15px] ${
                              isHit ? 'bg-[var(--acc2-tint)] px-3 -mx-3 shadow-[inset_0_2px_0_var(--acc2)]' : ''
                            }`}
                          >
                            <span className="lx-num text-[13px] text-[var(--dim)] shrink-0 w-12">
                              {formatTimeMs(l.start)}
                            </span>
                            <span className="flex-1 text-[var(--txt)] break-words">
                              {l.text}
                            </span>
                            {dTitle && (
                              <span className="hidden sm:inline-flex lx-tag shrink-0 max-w-[180px] truncate" title={dTitle}>
                                {dTitle}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
