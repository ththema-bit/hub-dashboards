export const dynamic = 'force-dynamic';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { SVC_REQ_DIR, SVC_TMP_DIR, readSvcAllow, readSvcResults } from '@/lib/svc-file';

// POST /api/svc {key, action} - Hub-Dienst starten/neustarten. Der Container schreibt nur eine Anfrage-Datei nach
// data/svc-req/<id>.json; ausgefuehrt wird auf dem Host von cockpit-svc.path/.service (feste root-Liste,
// max. 1 Aktion pro Dienst alle 15 s, ComfyUI nicht bei TURBO). GET /api/svc?id=<id> - Ergebnis abfragen.
const ACTIONS = ['start', 'restart'];
const KEY_RE = /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/;
const ID_RE = /^[a-z0-9-]{6,64}$/;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function POST(request) {
  let key = '', action = '';
  try { const b = await request.json(); key = String(b.key || ''); action = String(b.action || ''); } catch {}
  if (!KEY_RE.test(key)) return json({ ok: false, error: 'key muss host:port sein' }, 400);
  if (!ACTIONS.includes(action)) return json({ ok: false, error: 'action muss start oder restart sein' }, 400);
  const svc = readSvcAllow().get(key);
  if (!svc) return json({ ok: false, error: 'Dienst nicht in der Liste' }, 403);
  if (!(svc.actions || []).includes(action)) return json({ ok: false, error: 'Aktion für diesen Dienst nicht erlaubt' }, 403);
  const id = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.mkdirSync(SVC_REQ_DIR, { recursive: true });
    const tmp = path.join(SVC_TMP_DIR, `.svc-req-${id}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify({ key, action }));
    fs.renameSync(tmp, path.join(SVC_REQ_DIR, `${id}.json`));
  } catch (e) {
    return json({ ok: false, error: e.message }, 500);
  }
  return json({ ok: true, id, key, action });
}

export async function GET(request) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!ID_RE.test(id)) return json({ ok: false, error: 'id fehlt' }, 400);
  const r = readSvcResults().find(x => x.id === id);
  if (r) return json({ ok: true, done: true, ...r });
  return json({ ok: true, done: false, pending: fs.existsSync(path.join(SVC_REQ_DIR, `${id}.json`)) });
}
