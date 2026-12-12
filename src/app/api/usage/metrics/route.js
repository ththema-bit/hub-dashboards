export const dynamic = 'force-dynamic';
import { renderPrometheusMetrics } from '@/lib/usage';

// GET /api/usage/metrics - Prometheus text exposition format for job hub_usage
export async function GET() {
  try {
    const body = renderPrometheusMetrics();
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return new Response(`# ERROR ${String(e?.message || e)}\n`, {
      status: 500,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}
