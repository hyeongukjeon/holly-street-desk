// Loads FORGE_EMAIL / FORGE_API_TOKEN from ../.env and exposes a tiny REST client for the demo site.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const line of readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
export const SITE = process.env.SITE_URL || 'https://one-atlas-gzmr.atlassian.net';
const auth = 'Basic ' + Buffer.from(`${process.env.FORGE_EMAIL}:${process.env.FORGE_API_TOKEN}`).toString('base64');

export async function api(method, url, body, { ok404 = false } = {}) {
  const full = url.startsWith('http') ? url : SITE + url;
  const res = await fetch(full, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json', 'X-ExperimentalApi': 'opt-in' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok && !(ok404 && res.status === 404)) {
    const err = new Error(`${method} ${url} -> ${res.status}: ${typeof data === 'string' ? data.slice(0, 400) : JSON.stringify(data).slice(0, 400)}`);
    err.status = res.status; err.data = data; throw err;
  }
  return data;
}
