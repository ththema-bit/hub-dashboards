'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Send, Square, Copy, Code2, Quote, RotateCcw, Trash2, Maximize2, MessageSquare, History, MoreVertical, AlertTriangle, Check,
} from 'lucide-react';
import { PhIcon } from '@/components/PhosphorIcons';
import { MarkdownView, extractCodeBlocks } from '@/components/MarkdownView';
import { useAssistant } from '@/components/AssistantProvider';
import { MAIN_SESSION_KEY, defaultSessionTitle } from '@/lib/assistant';

function formatStatusLabel(status) {
  if (status === 'sending') return 'wird gesendet…';
  if (status === 'failed') return 'fehlgeschlagen';
  return 'gesendet';
}

function sessionBadge(key) {
  if (key === MAIN_SESSION_KEY) return 'Haupt';
  if (key.startsWith('hub:todo:')) return 'Todo';
  if (key.startsWith('hub:project:')) return 'Projekt';
  if (key.startsWith('hub:event:')) return 'Termin';
  if (key.startsWith('hub:heard:')) return 'Mitschrift';
  if (key.startsWith('hub:goal:')) return 'Ziel';
  return 'Session';
}

function MessageContextMenu({ menu, onClose, onCopy, onCopyCode, onQuote, onRetry }) {
  const ref = useRef(null);

  useEffect(() => {
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  if (!menu) return null;
  const codeBlocks = extractCodeBlocks(menu.message.content);
  const hasCode = codeBlocks.length > 0;
  const left = Math.min(menu.x, typeof window !== 'undefined' ? window.innerWidth - 200 : menu.x);
  const top = Math.min(menu.y, typeof window !== 'undefined' ? window.innerHeight - 190 : menu.y);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Nachrichten-Aktionen"
      data-assistant-context-menu="true"
      className="fixed z-[90] w-[190px] bg-[var(--n3)] border border-[var(--line2)] shadow-xl py-1"
      style={{ left: Math.max(8, left), top: Math.max(8, top) }}
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => { onCopy(menu.message); onClose(); }}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--txt)] hover:bg-[var(--n4)] bg-transparent border-0 cursor-pointer text-left"
      >
        <Copy size={14} strokeWidth={1.6} />
        <span>Kopieren</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!hasCode}
        onClick={() => { if (hasCode) { onCopyCode(codeBlocks); onClose(); } }}
        className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] bg-transparent border-0 text-left ${
          hasCode ? 'text-[var(--txt)] hover:bg-[var(--n4)] cursor-pointer' : 'text-[var(--n8)] cursor-default'
        }`}
      >
        <Code2 size={14} strokeWidth={1.6} />
        <span>Code kopieren</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => { onQuote(menu.message); onClose(); }}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--txt)] hover:bg-[var(--n4)] bg-transparent border-0 cursor-pointer text-left"
      >
        <Quote size={14} strokeWidth={1.6} />
        <span>Zitieren</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => { onRetry(menu.message); onClose(); }}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--txt)] hover:bg-[var(--n4)] bg-transparent border-0 cursor-pointer text-left"
      >
        <RotateCcw size={14} strokeWidth={1.6} />
        <span>Erneut senden</span>
      </button>
    </div>
  );
}

function SessionList({ sessions, activeKey, onSelect }) {
  return (
    <ul className="lx-list">
      {sessions.map(s => {
        const active = s.session_key === activeKey;
        return (
          <li key={s.session_key}>
            <button
              type="button"
              onClick={() => onSelect(s.session_key)}
              aria-current={active ? 'true' : undefined}
              className={`w-full text-left px-3 py-2.5 border-0 cursor-pointer block transition-colors ${
                active
                  ? 'bg-[var(--n4)] shadow-[inset_2px_0_0_var(--acc)]'
                  : 'bg-transparent hover:bg-[var(--n3)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[13px] font-medium truncate ${active ? 'text-[var(--txt)]' : 'text-[var(--txt2)]'}`}>
                  {s.title || defaultSessionTitle(s.session_key)}
                </span>
                <span className={`lx-tag shrink-0 ${active ? 'acc' : ''}`}>
                  {sessionBadge(s.session_key)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-1">
                <span className="lx-num text-[11px] text-[var(--dim)] truncate">{s.session_key}</span>
                {s.message_count > 0 && (
                  <span className="lx-num text-[11px] text-[var(--dim)] shrink-0">{s.message_count}</span>
                )}
              </div>
              {s.last_message && (
                <div className="text-[12px] text-[var(--dim)] truncate mt-0.5">{s.last_message}</div>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function AssistantChat({ mode = 'panel', onClose }) {
  const {
    assistantName,
    assistantModel,
    activeSessionKey,
    sessions,
    messages,
    loadingHistory,
    streaming,
    toolStatus,
    error,
    draft,
    setDraft,
    selectSession,
    sendMessage,
    stopStreaming,
    clearSession,
    clearError,
  } = useAssistant();

  const [showSessions, setShowSessions] = useState(false);
  const [menu, setMenu] = useState(null);
  const [copiedNotice, setCopiedNotice] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const longPressTimer = useRef(null);

  const isFull = mode === 'full';
  const activeSession = sessions.find(s => s.session_key === activeSessionKey);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, toolStatus, error]);

  useEffect(() => {
    if (!showSessions) {
      inputRef.current?.focus();
    }
  }, [activeSessionKey, showSessions]);

  const showToast = (msg) => {
    setCopiedNotice(msg);
    setTimeout(() => setCopiedNotice(''), 1600);
  };

  const handleCopy = async (msg) => {
    try {
      await navigator.clipboard.writeText(msg.content || '');
      showToast('Nachricht kopiert');
    } catch {}
  };

  const handleCopyCode = async (blocks) => {
    try {
      await navigator.clipboard.writeText(blocks.join('\n\n'));
      showToast('Code kopiert');
    } catch {}
  };

  const handleQuote = (msg) => {
    const quoted = String(msg.content || '')
      .split('\n')
      .map(l => `> ${l}`)
      .join('\n');
    setDraft(prev => (prev ? `${prev}\n${quoted}\n` : `${quoted}\n`));
    inputRef.current?.focus();
  };

  const handleRetry = (msg) => {
    if (msg.role === 'user') {
      sendMessage(msg.content, { retryLocalId: msg.localId });
      return;
    }
    const idx = messages.findIndex(m => m.localId === msg.localId);
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        sendMessage(messages[i].content);
        return;
      }
    }
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || streaming) return;
    setDraft('');
    sendMessage(text);
  };

  const onTouchStartMsg = (msg) => (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    const x = touch.clientX;
    const y = touch.clientY;
    clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      setMenu({ message: msg, x, y });
    }, 480);
  };

  const cancelLongPress = () => {
    clearTimeout(longPressTimer.current);
  };

  const lastFailedUser = [...messages].reverse().find(m => m.role === 'user' && m.status === 'failed');

  const chatBody = (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--n2)]">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[var(--n3)] border-b border-[var(--line2)] shrink-0">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className={`lx-led ${error ? 'down' : streaming ? 'acc' : 'up'}`} aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold text-[var(--txt)] truncate">{assistantName}</span>
              <span className="lx-tag">{sessionBadge(activeSessionKey)}</span>
            </div>
            <div className="lx-num text-[11px] text-[var(--dim)] truncate" title={activeSessionKey}>
              {activeSession?.title || defaultSessionTitle(activeSessionKey)} · {activeSessionKey}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isFull && (
            <button
              type="button"
              onClick={() => setShowSessions(v => !v)}
              aria-pressed={showSessions}
              className={`lx-btn icon ${showSessions ? 'primary' : 'ghost'}`}
              title="Letzte Sessions"
              aria-label="Letzte Sessions anzeigen"
            >
              <History size={16} strokeWidth={1.6} />
            </button>
          )}
          {isFull && (
            <button
              type="button"
              onClick={() => setShowSessions(v => !v)}
              className="lg:hidden lx-btn icon ghost"
              title="Letzte Sessions"
              aria-label="Letzte Sessions anzeigen"
            >
              <History size={16} strokeWidth={1.6} />
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => clearSession(activeSessionKey)}
              className="lx-btn icon ghost"
              title="Session leeren"
              aria-label="Session leeren"
            >
              <Trash2 size={15} strokeWidth={1.6} />
            </button>
          )}
          {!isFull && (
            <Link
              href="/assistant"
              onClick={onClose}
              className="lx-btn icon ghost"
              title="Vollbild (/assistant)"
              aria-label="Im Vollbild öffnen"
            >
              <Maximize2 size={15} strokeWidth={1.6} />
            </Link>
          )}
          {!isFull && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="lx-btn icon ghost"
              title="Schließen (Esc oder .)"
              aria-label="Assistent-Panel schließen"
            >
              <PhIcon name="x" size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Panel / Mobile Session Drawer */}
      {showSessions && (
        <div className="bg-[var(--n1)] border-b border-[var(--line2)] max-h-[260px] overflow-y-auto shrink-0">
          <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--line)]">
            <span className="lx-label">Letzte Sessions ({sessions.length})</span>
            <button
              type="button"
              onClick={() => { selectSession(MAIN_SESSION_KEY); setShowSessions(false); }}
              className="lx-link text-[12px]"
            >
              Haupt-Session
            </button>
          </div>
          <SessionList
            sessions={sessions}
            activeKey={activeSessionKey}
            onSelect={(k) => { selectSession(k); setShowSessions(false); }}
          />
        </div>
      )}

      {/* Messages Area */}
      <div
        ref={listRef}
        data-assistant-messages="true"
        className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3"
      >
        {loadingHistory && messages.length === 0 ? (
          <div className="text-[13px] text-[var(--dim)] py-6 text-center">Verlauf wird geladen…</div>
        ) : messages.length === 0 ? (
          <div className="py-6 space-y-3">
            <div className="lx-panel acc">
              <span className="lx-label acc mb-1">{assistantName}</span>
              <p className="text-[14px] text-[var(--txt2)] m-0">
                Stelle eine Frage oder nutze den „Ask“-Knopf an einem Todo, Projekt, Termin oder Mitschrift-Tag.
              </p>
              <div className="lx-meta mt-2">
                Session: <span className="lx-num text-[var(--txt2)]">{activeSessionKey}</span> · Modell: <span className="lx-num">{assistantModel}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                'Was steht heute und morgen an?',
                'Welche offenen Todos sind am wichtigsten?',
                'Fasse meinen aktuellen Projektstand zusammen.',
              ].map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="lx-chip text-left !whitespace-normal !h-auto py-1.5"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const tools = Array.isArray(msg.meta?.tools) ? msg.meta.tools : [];
            return (
              <div
                key={msg.localId || msg.id}
                data-msg-role={msg.role}
                data-msg-status={msg.status}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ message: msg, x: e.clientX, y: e.clientY });
                }}
                onTouchStart={onTouchStartMsg(msg)}
                onTouchEnd={cancelLongPress}
                onTouchMove={cancelLongPress}
                className={`group relative ${isUser ? 'pl-6' : 'pr-4'}`}
              >
                <div
                  className={`p-3 ${
                    isUser
                      ? 'bg-[var(--acc-tint)] shadow-[inset_0_2px_0_var(--acc)]'
                      : 'bg-[var(--n3)] shadow-[inset_0_1px_0_var(--n5)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className={`lx-label ${isUser ? 'acc' : ''}`}>
                      {isUser ? 'Du' : assistantName}
                    </span>
                    <div className="flex items-center gap-2">
                      {isUser && (
                        <span
                          className={`lx-num text-[11px] ${
                            msg.status === 'failed'
                              ? 'text-[var(--down)]'
                              : msg.status === 'sending'
                                ? 'text-[var(--acc)]'
                                : 'text-[var(--dim)]'
                          }`}
                        >
                          {formatStatusLabel(msg.status)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setMenu({ message: msg, x: rect.left - 160, y: rect.bottom + 4 });
                        }}
                        className="opacity-60 group-hover:opacity-100 focus:opacity-100 bg-transparent border-0 text-[var(--dim)] hover:text-[var(--txt)] cursor-pointer p-0.5"
                        aria-label="Nachrichten-Menü"
                        title="Aktionen (Rechtsklick)"
                      >
                        <MoreVertical size={14} strokeWidth={1.6} />
                      </button>
                    </div>
                  </div>

                  {!isUser && tools.length > 0 && msg.status === 'sent' && (
                    <div className="mb-2 text-[12px] text-[var(--dim)] flex flex-wrap items-center gap-2">
                      {tools.map((t, ti) => (
                        <span key={ti} className="inline-flex items-center gap-1 bg-[var(--n2)] px-2 py-0.5">
                          <span className="lx-led up" aria-hidden="true" />
                          <span>{t.label}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {isUser ? (
                    <div className="text-[14px] text-[var(--txt)] whitespace-pre-wrap break-words leading-relaxed">
                      {msg.content}
                    </div>
                  ) : msg.content ? (
                    <MarkdownView content={msg.content} />
                  ) : (
                    <span className="text-[13px] text-[var(--dim)]">…</span>
                  )}

                  {isUser && msg.status === 'failed' && (
                    <div className="mt-2 pt-2 border-t border-[var(--line)] flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[var(--down)]">Senden fehlgeschlagen</span>
                      <button
                        type="button"
                        onClick={() => handleRetry(msg)}
                        className="lx-btn ghost !min-h-[26px] !px-2 text-[12px]"
                      >
                        <RotateCcw size={12} strokeWidth={1.6} />
                        <span>Erneut senden</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {/* Live tool progress line while streaming */}
        {streaming && (
          <div
            data-assistant-tool-progress="true"
            className="flex items-center gap-2 px-3 py-2 bg-[var(--n1)] border-l-2 border-[var(--acc)] text-[12.5px] text-[var(--txt2)]"
          >
            <span className="lx-led acc animate-pulse" aria-hidden="true" />
            <span className="truncate">
              {toolStatus ? toolStatus.label : `${assistantName} denkt nach…`}
            </span>
          </div>
        )}

        {/* Clear unreachable / error banner */}
        {error && (
          <div
            role="alert"
            data-assistant-error="true"
            className="lx-block text-[13px] text-[var(--down)] space-y-2"
            data-st="down"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle size={16} strokeWidth={1.6} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span className="flex-1 break-words">{error}</span>
            </div>
            <div className="flex items-center gap-2">
              {lastFailedUser && (
                <button
                  type="button"
                  onClick={() => handleRetry(lastFailedUser)}
                  className="lx-btn !min-h-[28px] text-[12px]"
                >
                  <RotateCcw size={13} strokeWidth={1.6} />
                  <span>Erneut versuchen</span>
                </button>
              )}
              <button
                type="button"
                onClick={clearError}
                className="lx-btn ghost !min-h-[28px] text-[12px]"
              >
                Ausblenden
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Copied feedback toast */}
      {copiedNotice && (
        <div className="px-4 py-1.5 bg-[var(--acc2-tint)] text-[var(--acc2)] text-[12px] flex items-center gap-1.5 shrink-0">
          <Check size={13} strokeWidth={1.8} />
          <span>{copiedNotice}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 bg-[var(--n3)] border-t border-[var(--line2)] shrink-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={2}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={`${assistantName} fragen… (Enter senden, Shift+Enter Zeilenumbruch)`}
            aria-label={`Nachricht an ${assistantName}`}
            className="lx-input flex-1 min-w-0 resize-none !min-h-[44px] max-h-[140px]"
          />
          {streaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              className="lx-btn danger icon shrink-0 !min-h-[44px] !min-w-[44px]"
              aria-label="Antwort stoppen"
              title="Stoppen"
            >
              <Square size={15} strokeWidth={1.8} />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              className="lx-btn primary icon shrink-0 !min-h-[44px] !min-w-[44px]"
              aria-label="Senden"
              title="Senden"
            >
              <Send size={15} strokeWidth={1.8} />
            </button>
          )}
        </div>
      </form>

      <MessageContextMenu
        menu={menu}
        onClose={() => setMenu(null)}
        onCopy={handleCopy}
        onCopyCode={handleCopyCode}
        onQuote={handleQuote}
        onRetry={handleRetry}
      />
    </div>
  );

  if (!isFull) {
    return chatBody;
  }

  // Fullscreen layout with persistent session sidebar on desktop
  return (
    <div className="flex-1 min-h-0 flex border-t border-[var(--line)]">
      <aside
        className="hidden lg:flex lg:w-[290px] xl:w-[320px] shrink-0 flex-col bg-[var(--n1)] border-r border-[var(--line2)]"
        aria-label="Assistent-Sessions"
      >
        <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare size={15} strokeWidth={1.6} className="text-[var(--acc)]" />
            <span className="lx-label">Sessions</span>
          </div>
          <button
            type="button"
            onClick={() => selectSession(MAIN_SESSION_KEY)}
            className="lx-link text-[12px]"
          >
            Haupt-Session
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <SessionList
            sessions={sessions}
            activeKey={activeSessionKey}
            onSelect={selectSession}
          />
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        {chatBody}
      </div>
    </div>
  );
}
