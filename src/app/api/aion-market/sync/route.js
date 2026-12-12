export const dynamic = 'force-dynamic';
import { requestCheck } from '@/lib/status-file';
import { readAion } from '@/lib/ops-file';

// POST /api/aion-market/sync - Sammler sofort laufen lassen (liest den neuesten Zyklus aus market.db des Monitors)
export async function POST() {
  await requestCheck(20000);
  const a = readAion();
  return new Response(JSON.stringify({ ok: !!a, meta: a?.meta || null }), { headers: { 'Content-Type': 'application/json' } });
}
