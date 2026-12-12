'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

// GET /api/reminders - list active reminders
export async function GET(request) {
  const db = getDb();
  const reminders = db.prepare("SELECT * FROM reminders WHERE active = 1 ORDER BY remind_at ASC").all();
  return new Response(JSON.stringify(reminders), { headers: { 'Content-Type': 'application/json' } });
}