export const dynamic = 'force-dynamic';
import { readOps } from '@/lib/ops-file';

// GET /api/ops - Cron/Jobs, Kanban, Speicher, Backups, GPU-2-Modus, Aion-Stand (vom Host-Sammler, jede Minute)
export async function GET() {
  return new Response(JSON.stringify(readOps()), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
