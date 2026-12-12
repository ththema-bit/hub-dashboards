'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useSiteConfig } from '@/components/SiteConfigProvider';
import { MAIN_SESSION_KEY, buildAskContext, formatToolProgress, normalizeSessionKey } from '@/lib/assistant';

const AssistantContext = createContext(null);

let localSeq = 1;
const nextLocalId = () => `local-${Date.now()}-${localSeq++}`;

function isEditableTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (el.isContentEditable) return true;
  return false;
}

export function AssistantProvider({ children }) {
  const pathname = usePathname() || '/';
  const site = useSiteConfig();
  const assistantName = site.assistant?.name || 'Assistant';
  const assistantModel = site.assistant?.model || 'assistant';

  const [isOpen, setIsOpen] = useState(false);
  const [activeSessionKey, setActiveSessionKey] = useState(MAIN_SESSION_KEY);
  const [sessions, setSessions] = useState([
    { session_key: MAIN_SESSION_KEY, title: 'Haupt-Session', context_type: 'main', message_count: 0, last_message: '' },
  ]);
  const [messagesBySession, setMessagesBySession] = useState({});
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [streamingSession, setStreamingSession] = useState(null);
  const [toolStatus, setToolStatus] = useState(null);
  const [errorBySession, setErrorBySession] = useState({});
  const [draft, setDraft] = useState('');

  const abortRef = useRef(null);
  const messagesRef = useRef(messagesBySession);
  messagesRef.current = messagesBySession;

  const isFullscreenPage = pathname === '/assistant' || pathname.startsWith('/assistant/');

  const refreshSessions = useCallback(async () => {
    try {
      const r = await fetch('/api/assistant/sessions', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      if (Array.isArray(d.sessions)) setSessions(d.sessions);
    } catch {}
  }, []);

  const loadHistory = useCallback(async (rawKey) => {
    const key = normalizeSessionKey(rawKey);
    setLoadingHistory(true);
    try {
      const r = await fetch(`/api/assistant/history?sessionKey=${encodeURIComponent(key)}`, { cache: 'no-store' });
      if (!r.ok) return [];
      const d = await r.json();
      const loaded = Array.isArray(d.messages)
        ? d.messages.map(m => ({ ...m, localId: `db-${m.id}` }))
        : [];
      setMessagesBySession(prev => ({ ...prev, [key]: loaded }));
      return loaded;
    } catch {
      return [];
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen || isFullscreenPage) {
      refreshSessions();
      if (!messagesRef.current[activeSessionKey]) {
        loadHistory(activeSessionKey);
      }
    }
  }, [isOpen, isFullscreenPage, activeSessionKey, refreshSessions, loadHistory]);

  // Global keyboard shortcut: "." toggles panel, Escape closes it
  useEffect(() => {
    const onKeyDown = (e) => {
      if (isFullscreenPage) return;
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        return;
      }
      if (e.key === '.' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableTarget(e.target)) {
        e.preventDefault();
        setIsOpen(v => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFullscreenPage]);

  const stopStreaming = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStreamingSession(null);
    setToolStatus(null);
  }, []);

  const selectSession = useCallback(async (rawKey) => {
    const key = normalizeSessionKey(rawKey);
    setActiveSessionKey(key);
    await loadHistory(key);
  }, [loadHistory]);

  const openPanel = useCallback((rawKey) => {
    if (rawKey) {
      const key = normalizeSessionKey(rawKey);
      setActiveSessionKey(key);
      loadHistory(key);
    }
    if (!isFullscreenPage) setIsOpen(true);
  }, [isFullscreenPage, loadHistory]);

  const closePanel = useCallback(() => setIsOpen(false), []);
  const togglePanel = useCallback(() => {
    if (!isFullscreenPage) setIsOpen(v => !v);
  }, [isFullscreenPage]);

  const clearSession = useCallback(async (rawKey) => {
    const key = normalizeSessionKey(rawKey || activeSessionKey);
    if (streamingSession === key) stopStreaming();
    try {
      await fetch(`/api/assistant/history?sessionKey=${encodeURIComponent(key)}`, { method: 'DELETE' });
    } catch {}
    setMessagesBySession(prev => ({ ...prev, [key]: [] }));
    setErrorBySession(prev => ({ ...prev, [key]: null }));
    if (key !== MAIN_SESSION_KEY && activeSessionKey === key) {
      setActiveSessionKey(MAIN_SESSION_KEY);
    }
    await refreshSessions();
  }, [activeSessionKey, streamingSession, stopStreaming, refreshSessions]);

  const sendMessage = useCallback(async (text, opts = {}) => {
    const content = String(text || '').trim();
    if (!content) return;

    const key = normalizeSessionKey(opts.sessionKey || activeSessionKey);
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    let existing = messagesRef.current[key];
    if (!existing) {
      existing = await loadHistory(key);
    }

    const userLocalId = opts.retryLocalId || nextLocalId();
    const assistantLocalId = nextLocalId();

    const baseHistory = opts.retryLocalId
      ? (existing || []).filter(m => m.localId !== opts.retryLocalId)
      : (existing || []);

    // Local Echo: immediately show user's message as "sending"
    const userMsg = {
      localId: userLocalId,
      role: 'user',
      content,
      status: 'sending',
      created_at: new Date().toISOString(),
    };

    const apiMessages = [
      ...baseHistory
        .filter(m => (m.role === 'user' || m.role === 'assistant') && m.status !== 'failed' && m.content)
        .slice(-20)
        .map(m => ({ role: m.role, content: m.content })),
      { role: 'user', content },
    ];

    setMessagesBySession(prev => ({
      ...prev,
      [key]: [...baseHistory, userMsg],
    }));
    setErrorBySession(prev => ({ ...prev, [key]: null }));
    setStreamingSession(key);
    setToolStatus(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionKey: key,
          title: opts.title || '',
          contextType: opts.contextType || '',
          contextId: opts.contextId || '',
          messages: apiMessages,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let errText = `${assistantName} nicht erreichbar (HTTP ${res.status})`;
        try {
          const j = await res.json();
          if (j?.error) errText = j.error;
        } catch {}
        setMessagesBySession(prev => ({
          ...prev,
          [key]: (prev[key] || []).map(m => (m.localId === userLocalId ? { ...m, status: 'failed' } : m)),
        }));
        setErrorBySession(prev => ({ ...prev, [key]: errText }));
        setStreamingSession(null);
        setToolStatus(null);
        return;
      }

      // Mark user message sent and prepare streaming assistant message
      setMessagesBySession(prev => ({
        ...prev,
        [key]: [
          ...(prev[key] || []).map(m => (m.localId === userLocalId ? { ...m, status: 'sent' } : m)),
          {
            localId: assistantLocalId,
            role: 'assistant',
            content: '',
            status: 'sending',
            meta: { tools: [] },
            created_at: new Date().toISOString(),
          },
        ],
      }));

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Antwort-Stream konnte nicht geöffnet werden');

      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = '';
      let dataLines = [];
      let streamError = null;

      const handleFrame = () => {
        if (dataLines.length === 0) {
          currentEvent = '';
          return;
        }
        const raw = dataLines.join('\n').trim();
        const evName = currentEvent;
        currentEvent = '';
        dataLines = [];
        if (!raw || raw === '[DONE]') return;

        let parsed = null;
        try { parsed = JSON.parse(raw); } catch { return; }

        if (evName === 'error') {
          streamError = parsed?.error || 'Stream-Fehler';
          return;
        }
        if (evName === 'meta' || evName === 'done') {
          return;
        }
        if (evName === 'hermes.tool.progress' || parsed?.type === 'hermes.tool.progress') {
          const label = parsed.display || formatToolProgress(parsed);
          const toolEntry = {
            tool: parsed.tool || '',
            emoji: parsed.emoji || '',
            label,
            status: parsed.status || 'running',
          };
          setToolStatus(toolEntry);
          setMessagesBySession(prev => ({
            ...prev,
            [key]: (prev[key] || []).map(m => {
              if (m.localId !== assistantLocalId) return m;
              const prevTools = Array.isArray(m.meta?.tools) ? m.meta.tools : [];
              return { ...m, meta: { ...m.meta, tools: [...prevTools, toolEntry] } };
            }),
          }));
          return;
        }

        const deltaText = parsed?.choices?.[0]?.delta?.content;
        if (typeof deltaText === 'string' && deltaText.length > 0) {
          setMessagesBySession(prev => ({
            ...prev,
            [key]: (prev[key] || []).map(m =>
              m.localId === assistantLocalId ? { ...m, content: (m.content || '') + deltaText } : m
            ),
          }));
        }
      };

      const feedLine = (rawLine) => {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
        if (line.startsWith(':')) return;
        if (line === '') {
          handleFrame();
          return;
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
          return;
        }
        if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) feedLine(line);
      }
      if (buffer.length > 0) feedLine(buffer);
      handleFrame();

      setMessagesBySession(prev => ({
        ...prev,
        [key]: (prev[key] || []).map(m =>
          m.localId === assistantLocalId ? { ...m, status: streamError ? 'failed' : 'sent' } : m
        ),
      }));

      if (streamError) {
        setErrorBySession(prev => ({ ...prev, [key]: streamError }));
      }
      await refreshSessions();
    } catch (err) {
      if (err?.name === 'AbortError') {
        setMessagesBySession(prev => ({
          ...prev,
          [key]: (prev[key] || []).map(m =>
            m.localId === assistantLocalId ? { ...m, status: 'sent' } : m
          ),
        }));
      } else {
        setMessagesBySession(prev => ({
          ...prev,
          [key]: (prev[key] || []).map(m =>
            m.localId === userLocalId ? { ...m, status: 'failed' } : m
          ),
        }));
        setErrorBySession(prev => ({
          ...prev,
          [key]: `${assistantName} nicht erreichbar (${err?.message || 'Netzwerkfehler'})`,
        }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreamingSession(null);
      setToolStatus(null);
    }
  }, [activeSessionKey, assistantName, loadHistory, refreshSessions]);

  const askAbout = useCallback(async (context) => {
    const built = buildAskContext(context);
    setActiveSessionKey(built.sessionKey);
    if (!isFullscreenPage) setIsOpen(true);
    await loadHistory(built.sessionKey);
    await sendMessage(built.prompt, {
      sessionKey: built.sessionKey,
      title: built.sessionTitle,
      contextType: built.contextType,
      contextId: built.contextId,
    });
  }, [isFullscreenPage, loadHistory, sendMessage]);

  const value = {
    assistantName,
    assistantModel,
    isOpen,
    isFullscreenPage,
    activeSessionKey,
    sessions,
    messages: messagesBySession[activeSessionKey] || [],
    loadingHistory,
    streaming: streamingSession === activeSessionKey,
    streamingAny: Boolean(streamingSession),
    toolStatus: streamingSession === activeSessionKey ? toolStatus : null,
    error: errorBySession[activeSessionKey] || null,
    draft,
    setDraft,
    openPanel,
    closePanel,
    togglePanel,
    selectSession,
    sendMessage,
    stopStreaming,
    clearSession,
    askAbout,
    refreshSessions,
    clearError: () => setErrorBySession(prev => ({ ...prev, [activeSessionKey]: null })),
  };

  return (
    <AssistantContext.Provider value={value}>
      {children}
    </AssistantContext.Provider>
  );
}

export function useAssistant() {
  const ctx = useContext(AssistantContext);
  if (!ctx) {
    return {
      assistantName: 'Assistant',
      assistantModel: 'assistant',
      isOpen: false,
      isFullscreenPage: false,
      activeSessionKey: MAIN_SESSION_KEY,
      sessions: [],
      messages: [],
      loadingHistory: false,
      streaming: false,
      streamingAny: false,
      toolStatus: null,
      error: null,
      draft: '',
      setDraft: () => {},
      openPanel: () => {},
      closePanel: () => {},
      togglePanel: () => {},
      selectSession: () => {},
      sendMessage: () => {},
      stopStreaming: () => {},
      clearSession: () => {},
      askAbout: () => {},
      refreshSessions: () => {},
      clearError: () => {},
    };
  }
  return ctx;
}
