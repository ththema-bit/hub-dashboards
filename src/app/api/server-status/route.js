export const dynamic = 'force-dynamic';
import { readStatus } from '@/lib/status-file';

// GET /api/server-status - aktueller Stand aller Dienste (vom Host-Sammler)
export async function GET() {
  return new Response(JSON.stringify(readStatus()), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
