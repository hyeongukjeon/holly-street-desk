// File-backed stand-in for Forge KVS, for running app logic locally.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const FILE = new URL('../data/local-kvs.json', import.meta.url);
const load = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {});
export const store = {
  async get(k) { return load()[k]; },
  async set(k, v) { const d = load(); d[k] = v; writeFileSync(FILE, JSON.stringify(d, null, 1)); },
  async delete(k) { const d = load(); delete d[k]; writeFileSync(FILE, JSON.stringify(d, null, 1)); },
};
