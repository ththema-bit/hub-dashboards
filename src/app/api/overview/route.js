'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { readAion } from '@/lib/ops-file';

// GET /api/overview - aggregated dashboard data for home page
export async function GET() {
  const db = getDb();

  const todos = {
    pending: db.prepare("SELECT COUNT(*) as c FROM todos WHERE status = 'pending'").get().c,
    in_progress: db.prepare("SELECT COUNT(*) as c FROM todos WHERE status = 'in_progress'").get().c,
    done: db.prepare("SELECT COUNT(*) as c FROM todos WHERE status = 'done'").get().c,
    urgent: db.prepare("SELECT COUNT(*) as c FROM todos WHERE priority = 'urgent' AND status != 'done'").get().c,
    due_today: db.prepare("SELECT COUNT(*) as c FROM todos WHERE due_date IS NOT NULL AND date(due_date) = date('now') AND status != 'done'").get().c,
  };

  const projects = {
    total: db.prepare('SELECT COUNT(*) as c FROM projects').get().c,
    active: db.prepare("SELECT COUNT(*) as c FROM projects WHERE status = 'active'").get().c,
  };

  const logs = {
    total: db.prepare('SELECT COUNT(*) as c FROM session_logs').get().c,
    today: db.prepare("SELECT COUNT(*) as c FROM session_logs WHERE date(created_at) = date('now')").get().c,
  };

  // Aion: Live-Stand vom Monitor (data/aion-market.json); die alte DB-Tabelle nur als Rueckfall
  const live = readAion();
  const aion = live && live.items.length ? {
    total: live.meta.items ?? live.items.length,
    buy_signals: live.meta.buy ?? live.items.filter(i => i.signal === 'buy').length,
    sell_signals: live.meta.sell ?? live.items.filter(i => i.signal === 'sell').length,
    last_updated: live.meta.last || null,
    monitor: live.meta.monitor || null,
  } : {
    total: db.prepare('SELECT COUNT(*) as c FROM aion_market_items').get().c,
    buy_signals: db.prepare("SELECT COUNT(*) as c FROM aion_market_items WHERE signal = 'buy'").get().c,
    sell_signals: db.prepare("SELECT COUNT(*) as c FROM aion_market_items WHERE signal = 'sell'").get().c,
    last_updated: db.prepare("SELECT last_updated FROM aion_market_items ORDER BY last_updated DESC LIMIT 1").get()?.last_updated || null,
  };

  const reminders = {
    upcoming: db.prepare("SELECT COUNT(*) as c FROM reminders WHERE active = 1 AND remind_at >= datetime('now')").get().c,
    overdue: db.prepare("SELECT COUNT(*) as c FROM reminders WHERE active = 1 AND remind_at < datetime('now')").get().c,
  };

  return new Response(JSON.stringify({ todos, projects, logs, aion, reminders }), {
    headers: { 'Content-Type': 'application/json' },
  });
}