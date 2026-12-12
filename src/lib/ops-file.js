// Additional data from the host collector: data/ops.json and data/aion-market.json.
import fs from 'fs';
import path from 'path';

const DATA = path.join(process.cwd(), 'data');
export const OPS_FILE = path.join(DATA, 'ops.json');
export const AION_FILE = path.join(DATA, 'aion-market.json');
export const GPU2_REQUEST = path.join(DATA, 'gpu2.request');

export function readJson(file, fallback = null) {
  try {
    const age = (Date.now() - fs.statSync(file).mtimeMs) / 1000;
    return { ...JSON.parse(fs.readFileSync(file, 'utf8')), age_s: Math.round(age), stale: age > 300 };
  } catch {
    return fallback;
  }
}

export const readOps = () => readJson(OPS_FILE, { error: 'Noch keine Daten vom Sammler' });

export function readAion() {
  const d = readJson(AION_FILE);
  return d ? { meta: d.meta || {}, items: Array.isArray(d.items) ? d.items : [] } : null;
}
