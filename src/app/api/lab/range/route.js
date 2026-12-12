export const dynamic = 'force-dynamic';
import { getLabRange, listAllowedMetrics } from '@/lib/prometheus';

// GET /api/lab/range?metric=…&host=…&range=1h|24h|7d - Verlaufsdaten aus fester Metrik-Whitelist
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const host = (searchParams.get('host') || '').trim();
    const metric = (searchParams.get('metric') || '').trim();
    const range = (searchParams.get('range') || '1h').trim();

    if (!host || !metric) {
      return Response.json(
        {
          error: 'Parameter host und metric sind erforderlich.',
          allowed: listAllowedMetrics(),
          ranges: ['1h', '24h', '7d'],
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const data = await getLabRange({ host, metric, range });
    return Response.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    const status = e?.status === 400 ? 400 : 502;
    return Response.json(
      { error: String(e?.message || e || 'Verlaufsdaten nicht verfügbar') },
      { status, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
