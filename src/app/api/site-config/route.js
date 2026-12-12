export const dynamic = 'force-dynamic';
import { getPublicSiteConfig } from '@/lib/siteConfig';

export async function GET() {
  return Response.json(getPublicSiteConfig(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
