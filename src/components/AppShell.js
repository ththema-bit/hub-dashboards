'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home, FolderOpen, Calendar, Mic, LayoutGrid, Bot, Server, Activity, BookOpen, BookMarked, Bell, MoreHorizontal, ExternalLink, BarChart3,
} from 'lucide-react';
import { PhIcon } from '@/components/PhosphorIcons';
import { UsageTracker } from '@/components/UsageTracker';
import { SiteConfigProvider, useSiteConfig } from '@/components/SiteConfigProvider';

const SYSTEM_PATHS = ['/lab', '/usage', '/server', '/logs', '/reminders'];

function buildDesktopNav(site) {
  return [
    { href: '/', label: 'Heute', icon: Home, track: 'nav-home', match: p => p === '/' },
    { href: '/projects', label: 'Projekte', icon: FolderOpen, track: 'nav-projects', match: p => p.startsWith('/projects') },
    { href: '/calendar', label: 'Kalender', icon: Calendar, track: 'nav-calendar', match: p => p.startsWith('/calendar') },
    { href: '/heard', label: 'Mitschriften', icon: Mic, track: 'nav-heard', match: p => p.startsWith('/heard') },
    { href: '/hub', label: 'Dienste', icon: LayoutGrid, track: 'nav-hub', match: p => p.startsWith('/hub') },
    { href: '/ai', label: 'KI', icon: Bot, track: 'nav-ai', match: p => p.startsWith('/ai') },
    { href: '/docs', label: site.nav?.docsLabel || 'Docs', icon: BookMarked, track: 'nav-docs', match: p => p.startsWith('/docs') },
    { href: '/server', label: 'System', icon: Server, track: 'nav-system', match: p => SYSTEM_PATHS.some(s => p.startsWith(s)) },
  ];
}

const MOBILE_PRIMARY = [
  { href: '/', label: 'Heute', icon: Home, track: 'nav-home', phActive: 'house-fill', match: p => p === '/' },
  { href: '/projects', label: 'Projekte', icon: FolderOpen, track: 'nav-projects', match: p => p.startsWith('/projects') },
  { href: '/calendar', label: 'Kalender', icon: Calendar, track: 'nav-calendar', match: p => p.startsWith('/calendar') },
  { href: '/heard', label: 'Mitschriften', icon: Mic, track: 'nav-heard', match: p => p.startsWith('/heard') },
];

function buildMoreItems(site) {
  return [
    { href: '/hub', label: 'Dienste', meta: site.nav?.hubMeta || 'Öffentliche & LAN-Dienste', icon: LayoutGrid, track: 'nav-hub' },
    { href: '/docs', label: site.nav?.docsLabel || 'Docs', meta: site.nav?.docsMeta || 'Lab-Doku & Bibliothek', icon: BookMarked, track: 'nav-docs' },
    { href: '/lab', label: 'Lab', meta: 'CPU, RAM, GPU, Netzwerk & Verlauf', icon: Activity, track: 'subnav-lab' },
    { href: '/usage', label: 'Nutzung', meta: 'Flächen-Klicks & Dienst-Traffic', icon: BarChart3, track: 'subnav-usage' },
    { href: '/ai', label: 'KI-Zentrale', meta: site.nav?.aiMeta || 'Agents, Tools & GPU', icon: Bot, track: 'nav-ai' },
    { href: '/server', label: 'Server', meta: 'Status, GPUs, Cron & Speicher', icon: Server, track: 'subnav-server' },
    { href: '/logs', label: 'Logs', meta: 'Session-Logs durchsuchen', icon: BookOpen, track: 'subnav-logs' },
    { href: '/reminders', label: 'Erinnerungen', meta: 'Fällige & geplante Hinweise', icon: Bell, track: 'subnav-reminders' },
  ];
}

function DesktopNav() {
  const pathname = usePathname() || '/';
  const site = useSiteConfig();
  const navItems = buildDesktopNav(site);
  const brandName = site.site?.brandName || 'Cockpit';
  const brandBadge = site.site?.brandBadge || '';
  const externalHubUrl = site.urls?.externalHubUrl || '';
  const externalHubLabel = site.urls?.externalHubLabel || 'Web-Hub';

  return (
    <header className="hidden md:block lx-topbar">
      <div className="lx-topbar-inner">
        <Link href="/" className="lx-brand" aria-label={`${brandName} Startseite`}>
          <span className="lx-brand-mark" aria-hidden="true" />
          <span>{brandName}</span>
          {brandBadge && <span className="lx-num text-[11px] text-[var(--dim)]">{brandBadge}</span>}
        </Link>
        <nav className="lx-nav" aria-label="Hauptnavigation">
          {navItems.map(item => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                data-track={item.track}
                aria-current={active ? 'page' : undefined}
                className={active ? 'on' : ''}
              >
                {active && item.href === '/'
                  ? <PhIcon name="house-fill" size={16} />
                  : <Icon size={16} strokeWidth={1.6} aria-hidden="true" />}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        {externalHubUrl && (
          <a
            href={externalHubUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-track="nav-nuc-hub"
            className="ml-auto self-center inline-flex items-center gap-1 text-[13px] text-[var(--dim)] hover:text-[var(--acc)] transition-colors"
          >
            <span>{externalHubLabel}</span>
            <ExternalLink size={12} strokeWidth={1.6} aria-hidden="true" />
          </a>
        )}
      </div>
    </header>
  );
}

function MobileNav() {
  const pathname = usePathname() || '/';
  const site = useSiteConfig();
  const [moreOpen, setMoreOpen] = useState(false);

  const moreItems = buildMoreItems(site);
  const moreActive = moreItems.some(item => pathname === item.href || pathname.startsWith(item.href + '/'));
  const externalHubUrl = site.urls?.externalHubUrl || '';
  const externalHubLabel = site.urls?.externalHubLabel || 'Web-Hub';
  const externalHubHostLabel = site.urls?.externalHubHostLabel || externalHubUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = e => { if (e.key === 'Escape') setMoreOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  return (
    <>
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-[60] flex flex-col justify-end"
          style={{ background: 'var(--scrim)' }}
          onClick={() => setMoreOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Weitere Bereiche"
        >
          <div
            className="lx-sheet px-4 pt-2 pb-6"
            onClick={e => e.stopPropagation()}
          >
            <div className="lx-sheet-handle" aria-hidden="true" />
            <div className="flex items-center justify-between mb-2">
              <span className="lx-label">Weitere Bereiche</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="pj-icon -mr-2"
                aria-label="Menü schließen"
              >
                <PhIcon name="x" size={20} />
              </button>
            </div>
            <ul className="lx-list">
              {moreItems.map(item => {
                const active = pathname === item.href || pathname.startsWith(item.href + '/');
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      data-track={item.track}
                      onClick={() => setMoreOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className="lx-list-row px-2 -mx-2"
                    >
                      <Icon
                        size={20}
                        strokeWidth={1.6}
                        className={active ? 'text-[var(--acc)]' : 'text-[var(--txt2)]'}
                        aria-hidden="true"
                      />
                      <span className="flex-1 min-w-0">
                        <span className={`block text-[15px] font-semibold leading-snug ${active ? 'text-[var(--acc)]' : 'text-[var(--txt)]'}`}>
                          {item.label}
                        </span>
                        <span className="lx-meta">{item.meta}</span>
                      </span>
                      <PhIcon name="arrow-right" size={18} className="text-[var(--dim)]" />
                    </Link>
                  </li>
                );
              })}
              {externalHubUrl && (
                <li>
                  <a
                    href={externalHubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-track="nav-nuc-hub"
                    className="lx-list-row px-2 -mx-2"
                  >
                    <ExternalLink size={20} strokeWidth={1.6} className="text-[var(--dim)]" aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium text-[var(--txt2)]">{externalHubLabel} öffnen</span>
                      <span className="lx-meta">{externalHubHostLabel} · Externer Tab</span>
                    </span>
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
      )}

      <nav className="md:hidden lx-tabbar" aria-label="Hauptnavigation">
        <div className="lx-tabbar-grid">
          {MOBILE_PRIMARY.map(item => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                data-track={item.track}
                aria-current={active ? 'page' : undefined}
                className={`lx-tab ${active ? 'on' : ''}`}
              >
                {active && item.phActive
                  ? <PhIcon name={item.phActive} size={22} />
                  : <Icon size={22} strokeWidth={1.6} aria-hidden="true" />}
                <span className="truncate max-w-full px-1">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            data-track="nav-mobile-more"
            onClick={() => setMoreOpen(v => !v)}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            className={`lx-tab ${moreActive || moreOpen ? 'on' : ''}`}
          >
            <MoreHorizontal size={22} strokeWidth={1.6} aria-hidden="true" />
            <span>Mehr</span>
          </button>
        </div>
      </nav>
    </>
  );
}

export default function AppShell({ config, children }) {
  const pathname = usePathname() || '/';

  // /widget bleibt ein kompaktes Fenster ohne Navigation und Seitenrahmen
  if (pathname.startsWith('/widget')) {
    return (
      <SiteConfigProvider config={config}>
        <UsageTracker />
        {children}
      </SiteConfigProvider>
    );
  }

  // /docs nutzt die volle verfügbare Höhe für das eingebettete Dokumentations-iframe
  const isDocs = pathname === '/docs' || pathname.startsWith('/docs/');

  return (
    <SiteConfigProvider config={config}>
      <UsageTracker />
      <div className={isDocs ? 'h-dvh flex flex-col overflow-hidden' : 'min-h-screen'}>
        <DesktopNav />
        <MobileNav />
        {isDocs ? (
          <main className="flex-1 min-h-0 flex flex-col md:pt-14 pb-16 md:pb-0">
            {children}
          </main>
        ) : (
          <main className="md:pt-14 pb-20 md:pb-8">
            <div className="lx-wrap">
              {children}
            </div>
          </main>
        )}
      </div>
    </SiteConfigProvider>
  );
}
