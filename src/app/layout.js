import './globals.css';
import { getSiteConfig, getPublicSiteConfig } from '@/lib/siteConfig';
import AppShell from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const cfg = getSiteConfig();
  return {
    title: cfg.site?.title || 'Homelab Hub',
    description: cfg.site?.description || 'Self-hosted homelab dashboard',
  };
}

export default function RootLayout({ children }) {
  const publicConfig = getPublicSiteConfig();
  return (
    <html lang="de">
      <body>
        <AppShell config={publicConfig}>{children}</AppShell>
      </body>
    </html>
  );
}
