'use client';
import { RefreshCw } from 'lucide-react';
import { PhIcon } from '@/components/PhosphorIcons';

// Lyx 2 Ladezustand: ruhig, ein Satz Text, kein Skeleton-Schimmer
export function LoadingState({ label = 'Lädt …', title }) {
  return (
    <div className="py-12" role="status" aria-live="polite">
      {title && <h1 className="mb-3">{title}</h1>}
      <p className="text-[15px] text-[var(--dim)]">{label}</p>
    </div>
  );
}

// Lyx 2 Leerzustand: ein Satz + normale Aktion, kein großes Deko-Icon
export function EmptyState({ title, description, actionLabel, onAction }) {
  return (
    <div className="py-10 space-y-2">
      <p className="text-[16px] font-semibold text-[var(--txt)]">{title || 'Noch keine Einträge'}</p>
      {description && <p className="text-[14px] text-[var(--dim)] max-w-[54ch]">{description}</p>}
      {actionLabel && onAction && (
        <div className="pt-2">
          <button type="button" onClick={onAction} className="lx-btn">
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

// Lyx 2 Fehlerzustand: Kreuz-Icon in down + Satz in txt + klare Aktion
export function ErrorState({ error, onRetry }) {
  return (
    <div className="lx-panel down my-6 max-w-[600px]" role="alert">
      <div className="flex items-start gap-3">
        <PhIcon name="x" size={20} className="text-[var(--down)] mt-0.5" />
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-[18px]">Daten konnten nicht geladen werden</h2>
          <p className="text-[14px] text-[var(--txt2)] break-words">
            {error || 'Die Verbindung zum Server ist gerade nicht verfügbar.'}
          </p>
          {onRetry && (
            <div className="pt-2">
              <button type="button" onClick={onRetry} className="lx-btn">
                <RefreshCw size={15} strokeWidth={1.6} aria-hidden="true" />
                <span>Erneut versuchen</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
