'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { readAion } from '@/lib/ops-file';

// POST /api/aion-market - create/update item (alte Handpflege in der DB, wird nur genutzt, solange es keine Monitor-Daten gibt)
export async function POST(request) {
  const body = await request.json();
  const db = getDb();
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO aion_market_items
      (item_name, buy_price, sell_price, volume, trend, signal, signal_strength, last_updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `);
  stmt.run(
    body.item_name,
    body.buy_price ?? null,
    body.sell_price ?? null,
    body.volume ?? 0,
    body.trend ?? 'stable',
    body.signal ?? 'none',
    body.signal_strength ?? 0,
  );
  const item = db.prepare('SELECT * FROM aion_market_items WHERE item_name = ?').get(body.item_name);
  return new Response(JSON.stringify(item), { status: 201, headers: { 'Content-Type': 'application/json' } });
}

// GET /api/aion-market?signal=&q=&limit= - Live-Daten aus dem Aion-Monitor (aibox, alle 5 min), sortiert nach Signal-Staerke.
// Ohne Suche und ohne Filter nur die ersten 150 (sonst ~900 Karten auf einer Seite).
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const signal = searchParams.get('signal');
  const q = (searchParams.get('q') || '').toLowerCase();
  const limit = Math.min(1000, parseInt(searchParams.get('limit') || (q || signal ? '500' : '150'), 10) || 150);

  const live = readAion();
  let items;
  if (live && live.items.length) {
    items = live.items;
  } else {
    const db = getDb();
    items = db.prepare('SELECT * FROM aion_market_items ORDER BY signal_strength DESC, volume DESC').all();
  }
  if (signal) items = items.filter(i => i.signal === signal);
  if (q) items = items.filter(i => (i.item_name || '').toLowerCase().includes(q));
  return new Response(JSON.stringify(items.slice(0, limit)), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
