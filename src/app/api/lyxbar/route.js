export const dynamic = 'force-dynamic';
import { getHubBase, getSiteConfig } from '@/lib/siteConfig';

// GET /api/lyxbar - Proxy for ${HUB_BASE}/<publicStatusFile> (public tunnel/DNS endpoints)
// Cache 60 s, stale = true when checked is older than 15 min.
const CACHE_TTL_MS = 60 * 1000;
const STALE_AFTER_SEC = 15 * 60;

let cache = { key: null, fetchedAt: 0, data: null };

function withStale(data) {
  const nowSec = Math.floor(Date.now() / 1000);
  const checked = typeof data?.checked === 'number' ? data.checked : null;
  const stale = checked == null ? true : nowSec - checked > STALE_AFTER_SEC;
  return { ...data, stale };
}

export async function GET(request) {
  const hubBase = getHubBase();
  const cfg = getSiteConfig();
  const statusFile = (cfg.urls?.publicStatusFile || 'public-services.json').replace(/^\/+/, '');
  const { searchParams } = new URL(request.url);
  const bypass = searchParams.get('refresh') === '1';

  if (!hubBase || !statusFile) {
    return Response.json(
      { error: 'Öffentlicher Status-Feed nicht konfiguriert' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const cacheKey = `${hubBase}/${statusFile}`;
  const now = Date.now();
  if (!bypass && cache.data && cache.key === cacheKey && now - cache.fetchedAt < CACHE_TTL_MS) {
    return Response.json(withStale(cache.data), {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const r = await fetch(`${hubBase}/${statusFile}?t=${now}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) {
      throw new Error(`${statusFile}: HTTP ${r.status}`);
    }
    const data = await r.json();
    if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) {
      throw new Error(`${statusFile}: ungültiges Format`);
    }
    cache = { key: cacheKey, fetchedAt: now, data };
    return Response.json(withStale(data), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    return Response.json(
      { error: String(e?.message || e || `${statusFile} nicht erreichbar`) },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
