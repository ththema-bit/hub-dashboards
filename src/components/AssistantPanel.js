'use client';
import { useAssistant } from '@/components/AssistantProvider';
import { AssistantChat } from '@/components/AssistantChat';

export function AssistantPanel() {
  const { isOpen, isFullscreenPage, closePanel, assistantName } = useAssistant();

  if (!isOpen || isFullscreenPage) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="md:hidden fixed inset-0 z-[65]"
        style={{ background: 'var(--scrim)' }}
        onClick={closePanel}
        aria-hidden="true"
      />
      <aside
        role="complementary"
        aria-label={`${assistantName} Assistent`}
        data-assistant-panel="true"
        className="fixed top-0 md:top-14 right-0 bottom-0 z-[70] w-full sm:w-[420px] max-w-full flex flex-col border-l border-[var(--line2)] shadow-2xl"
      >
        <AssistantChat mode="panel" onClose={closePanel} />
      </aside>
    </>
  );
}
