export const dynamic = 'force-dynamic';
import { getPcSnapshot } from '@/lib/pcTelemetry';

// GET /api/pc - Aktuelle PC-Telemetrie aus Prometheus (windows_exporter + OhmGraphite, Cache 10 s)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const bypassCache = searchParams.get('refresh') === '1';
    const data = await getPcSnapshot({ bypassCache });
    return Response.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    return Response.json(
      { error: String(e?.message || e || 'Prometheus nicht erreichbar') },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
