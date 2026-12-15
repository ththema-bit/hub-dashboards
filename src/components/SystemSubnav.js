'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Server, Activity, Monitor, BookOpen, Bell, BarChart3 } from 'lucide-react';

const SYSTEM_TABS = [
  { href: '/lab', label: 'Lab', icon: Activity, track: 'subnav-lab' },
  { href: '/pc', label: 'PC', icon: Monitor, track: 'subnav-pc' },
  { href: '/usage', label: 'Nutzung', icon: BarChart3, track: 'subnav-usage' },
  { href: '/server', label: 'Server', icon: Server, track: 'subnav-server' },
  { href: '/logs', label: 'Logs', icon: BookOpen, track: 'subnav-logs' },
  { href: '/reminders', label: 'Erinnerungen', icon: Bell, track: 'subnav-reminders' },
];

export function SystemSubnav() {
  const pathname = usePathname();
  return (
    <nav className="lx-subnav" aria-label="System-Bereiche">
      {SYSTEM_TABS.map(tab => {
        const active = pathname === tab.href || pathname.startsWith(tab.href + '/');
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            data-track={tab.track}
            aria-current={active ? 'page' : undefined}
            className={`lx-chip ${active ? 'on' : ''}`}
          >
            <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
