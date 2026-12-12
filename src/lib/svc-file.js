// Start/restart buttons in Hub: files shared with the host service controller.
// Der Container schreibt NUR Anfragen nach data/svc-req/. Die echte Allowlist liegt root-owned auf dem Host,
// data/svc-allowlist.json ist nur die oeffentliche Kopie fuer die Anzeige.
import fs from 'fs';
import path from 'path';

const DATA = path.join(process.cwd(), 'data');
export const SVC_REQ_DIR = path.join(DATA, 'svc-req');
export const SVC_ALLOW = path.join(DATA, 'svc-allowlist.json');
export const SVC_RESULTS = path.join(DATA, 'svc-results.json');
export const SVC_TMP_DIR = DATA; // tmp-Datei ausserhalb von svc-req, dann rename (die .path-Unit sieht nie halbe Dateien)

// Map key ("192.0.2.20:8097") -> {key, name, host, actions}
export function readSvcAllow() {
  try {
    const d = JSON.parse(fs.readFileSync(SVC_ALLOW, 'utf8'));
    return new Map((d.services || []).map(s => [s.key, s]));
  } catch {
    return new Map();
  }
}

// host:port aus einer Hub-URL, Standardport nach Schema
export function svcKey(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || (u.protocol === 'https:' ? '443' : '80')}`;
  } catch {
    return null;
  }
}

export function readSvcResults() {
  try {
    return JSON.parse(fs.readFileSync(SVC_RESULTS, 'utf8')).results || [];
  } catch {
    return [];
  }
}
