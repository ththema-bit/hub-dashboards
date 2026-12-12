// Helpers for Radicale calendar.json parsing and Europe/Berlin date handling

export const CALENDAR_TZ = 'Europe/Berlin';

// Current YYYY-MM-DD in Europe/Berlin
export function todayBerlin(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CALENDAR_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

// Add n days to a YYYY-MM-DD date string (pure calendar math, DST-safe)
export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

// Extract YYYY-MM-DD in Europe/Berlin from an event start/end string
export function eventDateKey(value) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value).slice(0, 10);
  return todayBerlin(dt);
}

// Parse timestamp in ms for sorting timed events
export function eventStartMs(ev) {
  if (!ev?.start) return 0;
  if (ev.allDay || /^\d{4}-\d{2}-\d{2}$/.test(ev.start)) {
    const [y, m, d] = ev.start.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }
  const ms = Date.parse(ev.start);
  return Number.isNaN(ms) ? 0 : ms;
}

// Format HH:MM in Europe/Berlin
export function formatBerlinTime(value) {
  if (!value || /^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: CALENDAR_TZ,
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

// Format time range for an event
export function formatEventTime(ev) {
  if (ev.allDay) return 'Ganztägig';
  const s = formatBerlinTime(ev.start);
  const e = formatBerlinTime(ev.end);
  if (s && e && s !== e) return `${s} – ${e}`;
  return s || 'Ganztägig';
}

// Expand an event onto every YYYY-MM-DD day it covers
export function eventDays(ev) {
  const startDay = eventDateKey(ev.start);
  if (!startDay) return [];
  if (ev.allDay || /^\d{4}-\d{2}-\d{2}$/.test(ev.start)) {
    const endDay = eventDateKey(ev.end);
    if (!endDay || endDay <= startDay) return [startDay];
    // iCal/Radicale all-day DTEND is exclusive (e.g. 2026-12-24..2026-12-25 = 1 day)
    const days = [];
    let cur = startDay;
    for (let i = 0; i < 62 && cur < endDay; i++) {
      days.push(cur);
      cur = addDays(cur, 1);
    }
    return days.length ? days : [startDay];
  }
  const endDay = eventDateKey(ev.end);
  if (!endDay || endDay <= startDay) return [startDay];
  // Check if timed event ends exactly at 00:00 of the next day (don't spill onto next day)
  const endTime = formatBerlinTime(ev.end);
  const days = [startDay];
  let cur = addDays(startDay, 1);
  for (let i = 0; i < 31 && cur <= endDay; i++) {
    if (cur === endDay && endTime === '00:00') break;
    days.push(cur);
    cur = addDays(cur, 1);
  }
  return days;
}

// Sort events within a single day: all-day first, then chronological by start, then title
export function sortDayEvents(list) {
  return [...list].sort((a, b) => {
    if (Boolean(a.allDay) !== Boolean(b.allDay)) return a.allDay ? -1 : 1;
    const diff = eventStartMs(a) - eventStartMs(b);
    if (diff !== 0) return diff;
    return String(a.title || '').localeCompare(String(b.title || ''), 'de');
  });
}

// Group events into a Map<YYYY-MM-DD, Event[]>
export function groupEventsByDay(events) {
  const map = new Map();
  for (const ev of events || []) {
    for (const day of eventDays(ev)) {
      if (!map.has(day)) map.set(day, []);
      map.get(day).push(ev);
    }
  }
  for (const [day, list] of map.entries()) {
    map.set(day, sortDayEvents(list));
  }
  return map;
}

// Format a YYYY-MM-DD day header in German (e.g. "Samstag, 12. Dezember")
export function formatDayHeading(isoDate, today) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const full = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: y !== Number((today || '').slice(0, 4)) ? 'numeric' : undefined,
  }).format(dt);
  if (today && isoDate === today) return { rel: 'Heute', label: full };
  if (today && isoDate === addDays(today, 1)) return { rel: 'Morgen', label: full };
  if (today && isoDate === addDays(today, -1)) return { rel: 'Gestern', label: full };
  return { rel: null, label: full };
}

// Monday of the ISO week containing isoDate
export function startOfIsoWeek(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDays(isoDate, diff);
}

// Format unix seconds (or ms) as "DD.MM.YYYY, HH:MM" in Europe/Berlin
export function formatCheckedAt(checked) {
  if (!checked) return '–';
  const ms = checked > 1e12 ? checked : checked * 1000;
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return '–';
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: CALENDAR_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}
