export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { requestCheck } from '@/lib/status-file';

// POST /api/server-status/check - Host-Sammler sofort laufen lassen, Ergebnis zurueckgeben und in die Historie schreiben
export async function POST() {
  const list = await requestCheck();
  try {
    const db = getDb();
    const stmt = db.prepare('INSERT INTO server_status (service_name, status, details) VALUES (?, ?, ?)');
    const ok = new Set(['online', 'offline', 'degraded', 'unknown']);
    db.transaction(() => list.forEach(s => stmt.run(s.service_name, ok.has(s.status) ? s.status : 'unknown', s.details)))();
  } catch {}
  return new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
