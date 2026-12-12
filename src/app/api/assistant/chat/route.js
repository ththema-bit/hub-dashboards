export const dynamic = 'force-dynamic';
import { getDb } from '@/db/connection';
import { getAssistantConfig } from '@/lib/siteConfig';
import {
  normalizeSessionKey,
  ensureSession,
  saveMessage,
  updateMessage,
  formatToolProgress,
} from '@/lib/assistant';

function formatSse(eventName, payload) {
  const dataStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
  if (eventName) {
    return `event: ${eventName}\ndata: ${dataStr}\n\n`;
  }
  return `data: ${dataStr}\n\n`;
}

function normalizeMessages(body) {
  if (Array.isArray(body?.messages) && body.messages.length > 0) {
    return body.messages
      .filter(m => m && typeof m.content === 'string' && typeof m.role === 'string')
      .map(m => ({ role: m.role, content: m.content }));
  }
  if (typeof body?.message === 'string' && body.message.trim()) {
    return [{ role: 'user', content: body.message.trim() }];
  }
  return [];
}

function classifyToolProgress(eventName, parsed) {
  if (eventName === 'hermes.tool.progress') return true;
  if (!parsed || typeof parsed !== 'object') return false;
  if (parsed.type === 'hermes.tool.progress' || parsed.object === 'hermes.tool.progress' || parsed.event === 'hermes.tool.progress') {
    return true;
  }
  if (parsed.tool && !parsed.choices) return true;
  return false;
}

// POST /api/assistant/chat
// Proxies OpenAI-compatible streaming Chat Completions to the configured Hermes API server,
// keeping the API key strictly server-side, forwarding X-Hermes-Session-Key, skipping
// SSE keepalive comments (":"), and passing through hermes.tool.progress events.
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Ungültiges JSON im Request-Body' }, { status: 400 });
  }

  const messages = normalizeMessages(body);
  if (messages.length === 0) {
    return Response.json({ error: 'Mindestens eine Nachricht ist erforderlich' }, { status: 400 });
  }

  const sessionKey = normalizeSessionKey(body?.sessionKey || request.headers.get('x-hermes-session-key'));
  const sessionTitle = typeof body?.title === 'string' ? body.title.trim() : '';
  const contextType = typeof body?.contextType === 'string' ? body.contextType.trim() : '';
  const contextId = body?.contextId != null ? String(body.contextId) : '';
  const shouldSave = body?.save !== false;

  const cfg = getAssistantConfig();
  if (!cfg.baseUrl) {
    return Response.json(
      { error: 'Kein Assistent-Server konfiguriert (assistant.baseUrl fehlt).', code: 'NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  const db = getDb();
  let userMsgId = null;
  const lastUser = [...messages].reverse().find(m => m.role === 'user');
  if (shouldSave) {
    ensureSession(db, { sessionKey, title: sessionTitle, contextType, contextId });
    if (lastUser && !body?.skipSaveUser) {
      userMsgId = saveMessage(db, {
        sessionKey,
        role: 'user',
        content: lastUser.content,
        status: 'sending',
      });
    }
  }

  const upstreamUrl = `${cfg.baseUrl}/chat/completions`;
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    'X-Hermes-Session-Key': sessionKey,
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const upstreamPayload = {
    model: cfg.model,
    messages,
    stream: true,
  };

  let upstreamRes;
  try {
    upstreamRes = await fetch(upstreamUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(upstreamPayload),
      signal: request.signal,
    });
  } catch (err) {
    if (userMsgId) updateMessage(db, userMsgId, { status: 'failed' });
    const isAbort = err?.name === 'AbortError';
    const detail = err?.cause?.code || err?.message || 'Verbindung fehlgeschlagen';
    return Response.json(
      {
        error: isAbort
          ? 'Anfrage abgebrochen.'
          : `${cfg.name} ist derzeit nicht erreichbar (${detail}).`,
        code: isAbort ? 'ABORTED' : 'UNREACHABLE',
        userMessageId: userMsgId,
      },
      { status: isAbort ? 499 : 503 }
    );
  }

  if (!upstreamRes.ok) {
    if (userMsgId) updateMessage(db, userMsgId, { status: 'failed' });
    let errDetail = `HTTP ${upstreamRes.status}`;
    try {
      const text = await upstreamRes.text();
      if (text) {
        try {
          const j = JSON.parse(text);
          errDetail = j?.error?.message || j?.error || j?.detail || errDetail;
        } catch {
          errDetail = text.slice(0, 200);
        }
      }
    } catch {}
    return Response.json(
      {
        error: `${cfg.name}-Server meldet Fehler (${upstreamRes.status}): ${errDetail}`,
        code: 'UPSTREAM_ERROR',
        userMessageId: userMsgId,
      },
      { status: upstreamRes.status >= 400 && upstreamRes.status < 600 ? upstreamRes.status : 502 }
    );
  }

  if (userMsgId) {
    updateMessage(db, userMsgId, { status: 'sent' });
  }

  const contentType = upstreamRes.headers.get('content-type') || '';

  // Non-streaming JSON fallback if upstream ignored stream: true
  if (contentType.includes('application/json')) {
    try {
      const data = await upstreamRes.json();
      const text = data?.choices?.[0]?.message?.content || '';
      let assistantMsgId = null;
      if (shouldSave && text) {
        assistantMsgId = saveMessage(db, {
          sessionKey,
          role: 'assistant',
          content: text,
          status: 'sent',
        });
      }
      const encoder = new TextEncoder();
      const oneShot = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(formatSse('meta', { sessionKey, userMessageId: userMsgId })));
          if (text) {
            controller.enqueue(encoder.encode(formatSse(null, { choices: [{ delta: { content: text } }] })));
          }
          controller.enqueue(encoder.encode(formatSse('done', { sessionKey, assistantMessageId: assistantMsgId })));
          controller.close();
        },
      });
      return new Response(oneShot, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    } catch (err) {
      return Response.json(
        { error: `Antwort von ${cfg.name} konnte nicht gelesen werden: ${err?.message || err}`, code: 'BAD_RESPONSE' },
        { status: 502 }
      );
    }
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstreamRes.body?.getReader();
      if (!reader) {
        controller.enqueue(encoder.encode(formatSse('error', { error: 'Leerer Antwort-Stream' })));
        controller.close();
        return;
      }

      controller.enqueue(encoder.encode(formatSse('meta', { sessionKey, userMessageId: userMsgId })));

      let buffer = '';
      let currentEvent = '';
      let dataLines = [];
      let fullText = '';
      const toolTrace = [];
      let finished = false;

      const dispatchFrame = () => {
        if (dataLines.length === 0) {
          currentEvent = '';
          return;
        }
        const rawData = dataLines.join('\n').trim();
        const evName = currentEvent;
        currentEvent = '';
        dataLines = [];

        if (!rawData) return;
        if (rawData === '[DONE]') {
          finished = true;
          return;
        }

        let parsed = null;
        try {
          parsed = JSON.parse(rawData);
        } catch {
          return;
        }

        if (classifyToolProgress(evName, parsed)) {
          const text = formatToolProgress(parsed);
          const payload = {
            ...parsed,
            display: text,
          };
          toolTrace.push({
            tool: parsed.tool || '',
            emoji: parsed.emoji || '',
            label: text,
            status: parsed.status || 'running',
            toolCallId: parsed.toolCallId || '',
          });
          controller.enqueue(encoder.encode(formatSse('hermes.tool.progress', payload)));
          return;
        }

        const delta = parsed?.choices?.[0]?.delta;
        if (delta && typeof delta.content === 'string' && delta.content.length > 0) {
          fullText += delta.content;
        }
        controller.enqueue(encoder.encode(formatSse(null, parsed)));
      };

      const processLine = (rawLine) => {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
        // Skip SSE keepalive comments (": ...")
        if (line.startsWith(':')) return;
        if (line === '') {
          dispatchFrame();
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

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            processLine(line);
          }
          if (finished) break;
        }
        if (buffer.length > 0) {
          processLine(buffer);
        }
        dispatchFrame();

        let assistantMsgId = null;
        if (shouldSave && fullText.length > 0) {
          assistantMsgId = saveMessage(db, {
            sessionKey,
            role: 'assistant',
            content: fullText,
            status: 'sent',
            meta: toolTrace.length > 0 ? { tools: toolTrace } : {},
          });
        }
        controller.enqueue(
          encoder.encode(formatSse('done', { sessionKey, assistantMessageId: assistantMsgId }))
        );
      } catch (err) {
        if (err?.name !== 'AbortError') {
          controller.enqueue(
            encoder.encode(
              formatSse('error', {
                error: `Stream unterbrochen: ${err?.message || 'Verbindungsfehler'}`,
              })
            )
          );
        }
      } finally {
        try { reader.releaseLock(); } catch {}
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
