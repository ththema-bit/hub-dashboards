'use client';
// Lightweight, non-blocking client usage tracking helper.
// Batches events and sends via navigator.sendBeacon to POST /api/usage/track.

const ENDPOINT = '/api/usage/track';
const FLUSH_DELAY_MS = 800;
const MAX_BATCH = 20;

let queue = [];
let flushTimer = null;

function flush() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!queue.length || typeof window === 'undefined') return;
  const batch = queue.splice(0, MAX_BATCH);
  const payload = JSON.stringify({ events: batch });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      const ok = navigator.sendBeacon(ENDPOINT, blob);
      if (ok) {
        if (queue.length) scheduleFlush();
        return;
      }
    }
  } catch {
    // Silent fallback
  }

  try {
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Silent
  }

  if (queue.length) scheduleFlush();
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(flush, FLUSH_DELAY_MS);
}

export function track(area, action = 'click', pathOverride = null) {
  if (typeof window === 'undefined') return;
  const cleanArea = String(area || '').trim().slice(0, 100);
  if (!cleanArea) return;
  const cleanAction = String(action || 'click').trim().slice(0, 40) || 'click';
  const cleanPath = String(pathOverride || window.location?.pathname || '/').trim().slice(0, 120) || '/';

  queue.push({
    ts: Math.floor(Date.now() / 1000),
    path: cleanPath,
    area: cleanArea,
    action: cleanAction,
  });

  if (queue.length >= MAX_BATCH) {
    flush();
  } else {
    scheduleFlush();
  }
}

export function flushTracking() {
  flush();
}
