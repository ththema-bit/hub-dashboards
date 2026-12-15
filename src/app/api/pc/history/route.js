export const dynamic = 'force-dynamic';
import { getPcHistory, PC_HISTORY_RANGES } from '@/lib/pcTelemetry';

// GET /api/pc/history?range=1h|6h|24h|7d - Zeitreihen für PC-Telemetrie (Cache 15 s)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const range = (searchParams.get('range') || '1h').trim();
    const bypassCache = searchParams.get('refresh') === '1';
    const data = await getPcHistory({ range, bypassCache });
    return Response.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    const status = e?.status === 400 ? 400 : 502;
    return Response.json(
      {
        error: String(e?.message || e || 'Verlaufsdaten nicht verfügbar'),
        ...(status === 400 ? { allowedRanges: Object.keys(PC_HISTORY_RANGES) } : {}),
      },
      { status, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
