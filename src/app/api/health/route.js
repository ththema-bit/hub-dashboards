'use dynamic';
export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';

export async function GET() {
  try {
    const db = getDb();
    const uptime = process.uptime();
    const mem = process.memoryUsage();
    return new Response(JSON.stringify({
      status: 'ok',
      uptime: Math.round(uptime),
      memory: {
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
      },
      timestamp: new Date().toISOString(),
    }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ status: 'error', message: e.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}