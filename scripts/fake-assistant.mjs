#!/usr/bin/env node
/**
 * Fake OpenAI/Hermes-kompatibler SSE-Server für lokale Tests des Assistent-Panels.
 *
 * Aufruf:
 *   node scripts/fake-assistant.mjs [--port=8643] [--host=127.0.0.1] [--key=secret] [--delay=35]
 *
 * Unterstützt:
 *   - GET  /health
 *   - GET  /v1/models
 *   - POST /v1/chat/completions (SSE mit Keepalive-Kommentar ":", event: hermes.tool.progress, OpenAI chunks, [DONE])
 */

import http from 'http';

const args = process.argv.slice(2);
function getArg(name, fallback) {
  const prefix = `--${name}=`;
  const hit = args.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const PORT = Number(getArg('port', process.env.PORT || '8643'));
const HOST = getArg('host', process.env.HOST || '127.0.0.1');
const EXPECTED_KEY = getArg('key', process.env.ASSISTANT_API_KEY || '');
const CHUNK_DELAY_MS = Math.max(0, Number(getArg('delay', process.env.DELAY_MS || '30')));

const sleep = ms => new Promise(r => setTimeout(r, ms));

function buildReply(userText, sessionKey) {
  const clean = String(userText || '').trim();
  const shortLine = clean.split('\n').find(l => l.startsWith('- Titel:'))?.replace('- Titel:', '').trim()
    || clean.slice(0, 80);

  if (sessionKey.startsWith('hub:todo:')) {
    return [
      `Ich habe mir **${shortLine}** in Session \`${sessionKey}\` angesehen.`,
      '',
      '### Einschätzung',
      '- Der Kontext ist klar abgegrenzt und direkt umsetzbar.',
      '- Nächster sinnvoller Schritt: kurz prüfen, ob Abhängigkeiten offen sind, und den ersten Teilblock terminieren.',
      '',
      '```bash',
      `# Beispiel-Check für ${sessionKey}`,
      'echo "Todo geprüft"',
      '```',
    ].join('\n');
  }

  return [
    `Antwort aus Test-Server (\`${sessionKey}\`):`,
    '',
    `Du hast geschrieben: **${shortLine || '(leer)'}**`,
    '',
    '- Punkt 1: Kalender und Projekte sind im Blick.',
    '- Punkt 2: Bereit für den nächsten Schritt.',
    '',
    '```js',
    `const session = "${sessionKey}";`,
    '```',
  ].join('\n');
}

function chooseToolSteps(sessionKey) {
  if (sessionKey.startsWith('hub:todo:') || sessionKey.startsWith('hub:project:')) {
    return [
      { tool: 'vault_search', emoji: '🔍', label: 'durchsucht Projekt-Notizen…', toolCallId: 'call_1', status: 'running' },
      { tool: 'calendar', emoji: '📅', label: 'schaut im Kalender nach…', toolCallId: 'call_2', status: 'running' },
    ];
  }
  return [
    { tool: 'calendar', emoji: '📅', label: 'schaut im Kalender nach…', toolCallId: 'call_1', status: 'running' },
  ];
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, fake: true }));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/v1/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'assistant', object: 'model' }] }));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
    if (EXPECTED_KEY) {
      const auth = req.headers.authorization || '';
      if (auth !== `Bearer ${EXPECTED_KEY}`) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Invalid API key' } }));
        return;
      }
    }

    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Invalid JSON' } }));
      return;
    }

    const sessionKey = String(req.headers['x-hermes-session-key'] || 'hub:main');
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const lastUser = [...messages].reverse().find(m => m?.role === 'user')?.content || '';
    const reply = buildReply(lastUser, sessionKey);
    const id = `chatcmpl-fake-${Date.now()}`;
    const model = body.model || 'assistant';

    if (body.stream === false) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model,
        choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
      }));
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    // SSE keepalive comment (must be skipped by proxy/client)
    res.write(': keepalive\n\n');

    const steps = chooseToolSteps(sessionKey);
    for (const step of steps) {
      res.write(`event: hermes.tool.progress\ndata: ${JSON.stringify(step)}\n\n`);
      await sleep(Math.max(CHUNK_DELAY_MS * 3, 60));
    }

    res.write(': ping\n\n');

    const pieces = reply.match(/.{1,18}(\s|$)|\n/g) || [reply];
    for (const part of pieces) {
      if (res.writableEnded) break;
      const chunkObj = {
        id,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model,
        choices: [{ index: 0, delta: { content: part }, finish_reason: null }],
      };
      res.write(`data: ${JSON.stringify(chunkObj)}\n\n`);
      if (CHUNK_DELAY_MS > 0) await sleep(CHUNK_DELAY_MS);
    }

    const stopObj = {
      id,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    };
    res.write(`data: ${JSON.stringify(stopObj)}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, HOST, () => {
  console.log(`fake-assistant listening on http://${HOST}:${PORT}/v1`);
});
