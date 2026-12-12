'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { track, flushTracking } from '@/lib/track';

export function UsageTracker() {
  const pathname = usePathname() || '/';
  const lastPathRef = useRef(null);

  // Track route changes / initial page view
  useEffect(() => {
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;
    track('page', 'view', pathname);
  }, [pathname]);

  // Delegated click tracking for any element with data-track="..."
  useEffect(() => {
    const onClick = (event) => {
      try {
        const target = event.target;
        if (!target || typeof target.closest !== 'function') return;
        const el = target.closest('[data-track]');
        if (!el) return;
        const area = el.getAttribute('data-track');
        if (!area) return;
        const action = el.getAttribute('data-track-action') || 'click';
        track(area, action);
      } catch {
        // Never interfere with user interaction
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushTracking();
    };
    const onPageHide = () => flushTracking();

    document.addEventListener('click', onClick, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      document.removeEventListener('click', onClick, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      flushTracking();
    };
  }, []);

  return null;
}
