'use client';
import { AssistantChat } from '@/components/AssistantChat';

export default function AssistantPage() {
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <AssistantChat mode="full" />
    </div>
  );
}
