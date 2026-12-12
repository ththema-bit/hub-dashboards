// Server status written by the host collector (systemd timer, every minute) as JSON.
// Im Container gehen die Pruefungen nicht (kein nvidia-smi/curl, SSH-Rechte), deshalb nur lesen.
import fs from 'fs';
import path from 'path';

const DATA = path.join(process.cwd(), 'data');
export const STATUS_FILE = path.join(DATA, 'server-status.json');
export const REQUEST_FILE = path.join(DATA, 'check.request');

export function readStatus() {
  try {
    const list = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
    const age = (Date.now() - fs.statSync(STATUS_FILE).mtimeMs) / 1000;
    return list.map(s => ({
      ...s,
      // Wenn der Sammler laenger als 5 min nichts geschrieben hat, ist der Stand unsicher
      status: age > 300 && s.status === 'online' ? 'unknown' : s.status,
      details: typeof s.details === 'string' ? s.details : JSON.stringify(s.details ?? {}),
      stale: age > 300,
    }));
  } catch {
    return [];
  }
}

export function statusMtime() {
  try { return fs.statSync(STATUS_FILE).mtimeMs; } catch { return 0; }
}

// Sammler sofort anstossen (systemd .path-Unit auf dem Host beobachtet die Datei) und kurz auf das Ergebnis warten
export async function requestCheck(maxMs = 25000) {
  const before = statusMtime();
  try { fs.writeFileSync(REQUEST_FILE, String(Date.now())); } catch {}
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    await new Promise(r => setTimeout(r, 750));
    if (statusMtime() > before) break;
  }
  return readStatus();
}
