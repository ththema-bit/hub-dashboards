export const dynamic = 'force-dynamic';
import fs from 'fs';
import { GPU2_REQUEST } from '@/lib/ops-file';

// POST /api/gpu2 {mode: 'comfyui' | 'worker'} - GPU 2 umschalten. Der Container schreibt nur die Anfrage-Datei;
// ausgefuehrt wird auf dem Host von cockpit-gpu2.path/.service (feste Liste, max. 1 Wechsel pro 20 s, nicht bei TURBO).
const ALLOWED = ['comfyui', 'worker'];

export async function POST(request) {
  let mode = '';
  try { mode = String((await request.json()).mode || ''); } catch {}
  if (!ALLOWED.includes(mode)) {
    return new Response(JSON.stringify({ ok: false, error: 'mode muss comfyui oder worker sein' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }
  try {
    fs.writeFileSync(GPU2_REQUEST, `${mode}\n`);
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response(JSON.stringify({ ok: true, queued: mode }), { headers: { 'Content-Type': 'application/json' } });
}
