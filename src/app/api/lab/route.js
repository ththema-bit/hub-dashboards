export const dynamic = 'force-dynamic';
import { getLabSnapshot } from '@/lib/prometheus';

// GET /api/lab - Aktuelle Metriken aller Lab-Geräte aus Prometheus (Cache 10 s)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const bypassCache = searchParams.get('refresh') === '1';
    const data = await getLabSnapshot({ bypassCache });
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
