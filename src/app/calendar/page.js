'use client';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, RefreshCw, Sparkles } from 'lucide-react';
import { LoadingState, EmptyState, ErrorState } from '@/components/States';
import { PhIcon } from '@/components/PhosphorIcons';
import { AskButton } from '@/components/AskButton';
import { useAssistant } from '@/components/AssistantProvider';
import { ItemMenu } from '@/components/ItemMenu';
import { useSiteConfig } from '@/components/SiteConfigProvider';
import {
  todayBerlin, addDays, groupEventsByDay, formatEventTime, formatDayHeading,
  startOfIsoWeek, formatCheckedAt,
} from '@/lib/calendar';

const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function EventRow({ ev, calMap, compact = false }) {
  const cal = calMap.get(ev.cal);
  const color = cal?.color || 'var(--acc)';
  const timeText = formatEventTime(ev);
  const eventId = String(ev.uid || `${ev.start || ''}-${ev.title || 'event'}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
  const { askAbout, assistantName } = useAssistant();
  const askCtx = {
    type: 'event',
    id: eventId,
    title: ev.title || '(ohne Titel)',
    when: `${ev.start || ''} (${timeText})`,
    location: ev.location || '',
    description: ev.description || '',
    project: cal?.name || ev.cal || '',
  };
  // Einzige vorhandene Aktion pro Termin ist "fragen": Kontextmenü (Rechtsklick / lange drücken), kein ⋯
  const actions = [{ key: 'ask', label: `${assistantName} fragen`, icon: Sparkles, onSelect: () => askAbout(askCtx) }];

  return (
    <ItemMenu actions={actions} label={`Aktionen für Termin „${ev.title || '(ohne Titel)'}“`} asChild>
      <li className={`flex items-start gap-3 ${compact ? 'py-2' : 'py-3'}`}>
        <span
          className="w-2 h-2 shrink-0 mt-2"
          style={{ background: color }}
          title={cal?.name || ev.cal}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className={`${compact ? 'text-[13px]' : 'text-[15px]'} text-[var(--txt)] font-medium break-words`}>
              {ev.title || '(ohne Titel)'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`shrink-0 ${ev.allDay ? 'lx-tag acc' : 'lx-num text-[13px] text-[var(--txt2)]'}`}>
                {timeText}
              </span>
              <AskButton compact context={askCtx} />
            </div>
          </div>
          {(ev.location || (!compact && cal?.name)) && (
            <div className="lx-meta flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
              {ev.location && (
                <span className="inline-flex items-center gap-1 truncate max-w-full">
                  <MapPin size={12} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{ev.location}</span>
                </span>
              )}
              {!compact && cal?.name && <span className="truncate">{cal.name}</span>}
            </div>
          )}
        </div>
      </li>
    </ItemMenu>
  );
}

export default function CalendarPage() {
  const site = useSiteConfig();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('agenda'); // 'agenda' | 'week' | 'month'
  const [hiddenCals, setHiddenCals] = useState(() => new Set());
  const [today, setToday] = useState(() => todayBerlin());
  const [weekStart, setWeekStart] = useState(() => startOfIsoWeek(todayBerlin()));
  const [monthCursor, setMonthCursor] = useState(() => {
    const t = todayBerlin();
    return { year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)) };
  });
  const [selectedDay, setSelectedDay] = useState(() => todayBerlin());

  const load = async (refresh = false) => {
    setBusy(true);
    try {
      const r = await fetch(refresh ? '/api/calendar?refresh=1' : '/api/calendar', { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
      setData(d);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = todayBerlin();
    setToday(t);
    setWeekStart(startOfIsoWeek(t));
    setSelectedDay(t);
    setMonthCursor({ year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)) });
    load(false);
  }, []);

  const calendars = useMemo(() => data?.calendars || [], [data]);
  const calMap = useMemo(() => new Map(calendars.map(c => [c.id, c])), [calendars]);

  const filteredEvents = useMemo(() => {
    if (!data?.events) return [];
    return data.events.filter(ev => !hiddenCals.has(ev.cal));
  }, [data, hiddenCals]);

  const byDay = useMemo(() => groupEventsByDay(filteredEvents), [filteredEvents]);

  const toggleCal = id => {
    setHiddenCals(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Agenda: nächste 30 Tage ab heute
  const agendaDays = useMemo(() => {
    const end = addDays(today, 30);
    const days = new Set([today]);
    for (const day of byDay.keys()) {
      if (day >= today && day <= end) days.add(day);
    }
    return [...days].sort();
  }, [byDay, today]);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const monthGrid = useMemo(() => {
    const { year, month } = monthCursor;
    const firstIso = `${year}-${String(month).padStart(2, '0')}-01`;
    const gridStart = startOfIsoWeek(firstIso);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const lastIso = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
    const cells = [];
    let cur = gridStart;
    while (cells.length < 42) {
      cells.push(cur);
      cur = addDays(cur, 1);
      if (cells.length >= 35 && cur > lastIso && cells.length % 7 === 0) break;
    }
    return { cells, monthPrefix: `${year}-${String(month).padStart(2, '0')}` };
  }, [monthCursor]);

  const monthTitle = useMemo(() => {
    const dt = new Date(Date.UTC(monthCursor.year, monthCursor.month - 1, 15));
    return new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(dt);
  }, [monthCursor]);

  const shiftMonth = delta => {
    setMonthCursor(({ year, month }) => {
      const dt = new Date(Date.UTC(year, month - 1 + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
    });
  };

  const jumpToday = () => {
    const t = todayBerlin();
    setToday(t);
    setWeekStart(startOfIsoWeek(t));
    setSelectedDay(t);
    setMonthCursor({ year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)) });
  };

  if (!data && !error) return <LoadingState title="Kalender" label="Termine werden aus Radicale geladen …" />;
  if (error && !data) return <ErrorState error={`Kalender nicht erreichbar: ${error}`} onRetry={() => load(true)} />;

  const rangeInfo = Array.isArray(data?.range) && data.range.length === 2
    ? `${data.range[0]} – ${data.range[1]}`
    : null;

  const todayItems = byDay.get(today) || [];
  const futureDays = agendaDays.filter(d => d !== today);

  return (
    <div>
      <header className="lx-head">
        <div>
          <h1>Kalender</h1>
          <span className="lx-sub">{site.urls?.calendarSubtitle || 'CalDAV · Nur lesen · Pflege über Handy / DAVx5'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1" role="tablist" aria-label="Ansicht">
            {[
              { id: 'agenda', label: 'Agenda' },
              { id: 'week', label: 'Woche' },
              { id: 'month', label: 'Monat' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-track={`calendar-view-${tab.id}`}
                aria-selected={view === tab.id}
                onClick={() => setView(tab.id)}
                className={`lx-chip ${view === tab.id ? 'on' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-track="calendar-refresh"
            onClick={() => load(true)}
            disabled={busy}
            className="lx-btn"
            aria-label="Kalender aktualisieren"
          >
            <RefreshCw size={15} strokeWidth={1.6} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
            <span className="hidden sm:inline">Aktualisieren</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="lx-block mb-4 text-[13px] text-[var(--down)] flex items-center gap-2" data-st="down" role="alert">
          <PhIcon name="x" size={16} />
          <span>Aktualisierung fehlgeschlagen: {error}</span>
        </div>
      )}

      {/* Kalender-Filter + Stand */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kalender filtern">
          {calendars.map(cal => {
            const active = !hiddenCals.has(cal.id);
            return (
              <button
                key={cal.id}
                type="button"
                data-track="calendar-filter-cal"
                aria-pressed={active}
                onClick={() => toggleCal(cal.id)}
                className={`inline-flex items-center gap-2 min-h-[36px] sm:min-h-[36px] px-3 text-[13px] cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--n4)] text-[var(--txt)]'
                    : 'bg-[var(--n2)] text-[var(--dim)] opacity-60'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 shrink-0"
                  style={{
                    background: active ? cal.color : 'transparent',
                    border: `1.5px solid ${cal.color}`,
                  }}
                  aria-hidden="true"
                />
                <span className="truncate max-w-[200px]">{cal.name}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--dim)]">
          <span className="inline-flex items-center gap-1.5">
            <PhIcon name="clock" size={14} className="text-[var(--dim)]" />
            <span>Stand: <span className="lx-num">{formatCheckedAt(data?.checked)}</span></span>
          </span>
          {data?.stale && <span className="lx-tag warn">veraltet (&gt;30 min)</span>}
        </div>
      </div>

      {/* AGENDA: Heute als das EINE Schwerpunkt-Panel, Folgetage als ruhige Haarlinien-Gruppen */}
      {view === 'agenda' && (
        <section aria-label="Agenda der nächsten 30 Tage">
          <div className="lx-panel acc mb-8">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <div>
                <span className="lx-label acc mb-1">Heute</span>
                <h2 className="text-[20px]">{formatDayHeading(today, today).label}</h2>
              </div>
              <span className="lx-num text-[13px] text-[var(--dim)]">
                {todayItems.length === 0 ? 'frei' : `${todayItems.length} ${todayItems.length === 1 ? 'Termin' : 'Termine'}`}
              </span>
            </div>
            {todayItems.length === 0 ? (
              <p className="text-[14px] text-[var(--dim)]">Heute stehen keine Termine an.</p>
            ) : (
              <ul className="lx-list">
                {[...todayItems.filter(e => e.allDay), ...todayItems.filter(e => !e.allDay)].map((ev, idx) => (
                  <EventRow key={`${ev.uid || ev.title}-t-${idx}`} ev={ev} calMap={calMap} />
                ))}
              </ul>
            )}
          </div>

          {futureDays.length === 0 ? (
            todayItems.length === 0 && (
              <EmptyState
                title="Keine Termine in den nächsten 30 Tagen"
                description="Prüfe die Kalender-Filter oben oder lege neue Termine per Handy / DAVx5 an."
              />
            )
          ) : (
            <div className="space-y-6">
              {futureDays.map(day => {
                const items = byDay.get(day) || [];
                const { rel, label } = formatDayHeading(day, today);
                const ordered = [...items.filter(e => e.allDay), ...items.filter(e => !e.allDay)];
                return (
                  <div key={day}>
                    <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--line2)]">
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="truncate">{label}</h3>
                        {rel && <span className="lx-tag">{rel}</span>}
                      </div>
                      <span className="lx-num text-[12px] text-[var(--dim)] shrink-0">
                        {items.length} {items.length === 1 ? 'Termin' : 'Termine'}
                      </span>
                    </div>
                    <ul className="lx-list">
                      {ordered.map((ev, idx) => (
                        <EventRow key={`${ev.uid || ev.title}-${ev.start}-${idx}`} ev={ev} calMap={calMap} />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* WOCHENANSICHT */}
      {view === 'week' && (
        <section aria-label="Wochenansicht">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setWeekStart(addDays(weekStart, -7))} className="lx-btn icon" aria-label="Vorherige Woche">
                <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
              </button>
              <button type="button" onClick={jumpToday} className="lx-btn">Heute</button>
              <button type="button" onClick={() => setWeekStart(addDays(weekStart, 7))} className="lx-btn icon" aria-label="Nächste Woche">
                <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />
              </button>
            </div>
            <span className="lx-num text-[13px] text-[var(--txt2)]">
              {weekDays[0]} – {weekDays[6]}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
            {weekDays.map((day, i) => {
              const items = byDay.get(day) || [];
              const isToday = day === today;
              const ordered = [...items.filter(e => e.allDay), ...items.filter(e => !e.allDay)];
              const dayNum = day.slice(8, 10);
              const monthNum = day.slice(5, 7);

              return (
                <div key={day} className="lx-block !p-3 flex flex-col min-w-0" data-st={isToday ? 'acc' : undefined}>
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--line)]">
                    <span className="text-[13px] text-[var(--dim)]">
                      {WEEKDAYS_SHORT[i]}{' '}
                      <span className={`lx-num font-medium ${isToday ? 'text-[var(--acc)]' : 'text-[var(--txt)]'}`}>
                        {dayNum}.{monthNum}.
                      </span>
                    </span>
                    {isToday && <span className="lx-tag acc">Heute</span>}
                  </div>
                  {ordered.length === 0 ? (
                    <span className="text-[13px] text-[var(--dim)] py-2">–</span>
                  ) : (
                    <ul className="lx-list">
                      {ordered.map((ev, idx) => (
                        <EventRow key={`${ev.uid || ev.title}-w-${idx}`} ev={ev} calMap={calMap} compact />
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* MONATSANSICHT */}
      {view === 'month' && (
        <section aria-label="Monatsansicht">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => shiftMonth(-1)} className="lx-btn icon" aria-label="Vorheriger Monat">
                <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
              </button>
              <button type="button" onClick={jumpToday} className="lx-btn">Heute</button>
              <button type="button" onClick={() => shiftMonth(1)} className="lx-btn icon" aria-label="Nächster Monat">
                <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />
              </button>
            </div>
            <h2>{monthTitle}</h2>
          </div>

          <div className="grid grid-cols-7 gap-px bg-[var(--line)]">
            {WEEKDAYS_SHORT.map(wd => (
              <div key={wd} className="px-2 py-2 text-center lx-label bg-[var(--n2)]">
                {wd}
              </div>
            ))}
            {monthGrid.cells.map(day => {
              const inMonth = day.startsWith(monthGrid.monthPrefix);
              const isToday = day === today;
              const isSelected = day === selectedDay;
              const items = byDay.get(day) || [];

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  aria-pressed={isSelected}
                  className={`text-left p-2 min-h-[60px] sm:min-h-[92px] align-top cursor-pointer transition-colors min-w-0 border-0 ${
                    isSelected
                      ? 'bg-[var(--n4)] shadow-[inset_0_2px_0_var(--acc)]'
                      : inMonth
                        ? 'bg-[var(--n3)] hover:bg-[var(--n4)]'
                        : 'bg-[var(--n1)] opacity-50 hover:opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className={`lx-num text-[13px] font-medium ${isToday ? 'text-[var(--acc)]' : 'text-[var(--txt)]'}`}>
                      {Number(day.slice(8, 10))}
                    </span>
                    {items.length > 0 && (
                      <span className="lx-num text-[11px] text-[var(--dim)] sm:hidden">{items.length}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1 sm:hidden">
                    {items.slice(0, 4).map((ev, idx) => (
                      <span
                        key={idx}
                        className="w-1.5 h-1.5"
                        style={{ background: calMap.get(ev.cal)?.color || 'var(--acc)' }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <div className="hidden sm:block space-y-1">
                    {items.slice(0, 3).map((ev, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 text-[12px] leading-tight truncate">
                        <span
                          className="w-1.5 h-1.5 shrink-0"
                          style={{ background: calMap.get(ev.cal)?.color || 'var(--acc)' }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-[var(--txt)]">{ev.title}</span>
                      </div>
                    ))}
                    {items.length > 3 && (
                      <div className="lx-num text-[11px] text-[var(--dim)] pl-3">+{items.length - 3}</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lx-panel mt-6" style={selectedDay === today ? { boxShadow: 'inset 0 2px 0 var(--acc)' } : undefined}>
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h3>{formatDayHeading(selectedDay, today).label}</h3>
              {selectedDay === today && <span className="lx-tag acc">Heute</span>}
            </div>
            {(byDay.get(selectedDay) || []).length === 0 ? (
              <p className="text-[14px] text-[var(--dim)]">Keine Termine an diesem Tag.</p>
            ) : (
              <ul className="lx-list">
                {(byDay.get(selectedDay) || []).map((ev, idx) => (
                  <EventRow key={`${ev.uid || ev.title}-m-${idx}`} ev={ev} calMap={calMap} />
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <footer className="lx-foot">
        <span>Stand: <span className="lx-num">{formatCheckedAt(data?.checked)}</span>{rangeInfo ? <> · Zeitraum: <span className="lx-num">{rangeInfo}</span></> : ''}</span>
        <span>Nur lesen · Zeitzone {data?.tz || 'Europe/Berlin'} · Termine über Handy / DAVx5 pflegen</span>
      </footer>
    </div>
  );
}
