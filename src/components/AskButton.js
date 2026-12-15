'use client';
import { Sparkles } from 'lucide-react';
import { useAssistant } from '@/components/AssistantProvider';

export function AskButton({ context, compact = false, className = '', label }) {
  const { askAbout, assistantName } = useAssistant();

  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    askAbout(context);
  };

  return (
    <button
      type="button"
      data-track="assistant-ask"
      data-ask-type={context?.type || ''}
      data-ask-id={context?.id != null ? String(context.id) : ''}
      onClick={handleClick}
      title={`${assistantName} zu diesem Eintrag fragen`}
      aria-label={`Ask ${assistantName}: ${context?.title || context?.id || ''}`}
      className={
        compact
          ? `inline-flex items-center gap-1 px-2 min-h-[28px] text-[12px] font-medium text-[var(--acc-text)] bg-[var(--acc-tint)] hover:bg-[var(--acc)] hover:text-[var(--on-acc)] border-0 cursor-pointer shrink-0 transition-colors ${className}`
          : `lx-btn !bg-[var(--acc-tint)] !text-[var(--acc-text)] hover:!bg-[var(--acc)] hover:!text-[var(--on-acc)] ${className}`
      }
    >
      <Sparkles size={compact ? 12 : 14} strokeWidth={1.8} aria-hidden="true" />
      <span>{label || 'Ask'}</span>
    </button>
  );
}
