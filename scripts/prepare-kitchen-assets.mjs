#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateOperationalConfig } from './validate-operational-config.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const webConfigPath = resolve(root, 'android/app/src/main/assets/public/supabase-config.js');
const nativeConfigPath = resolve(root, 'android/app/src/main/assets/kitchen-backend.json');
const header = '// Generated at build time from AVENIQ_SUPABASE_URL and AVENIQ_SUPABASE_PUBLISHABLE_KEY; safe for browser delivery.\nwindow.TABLEORDER_SUPABASE = ';
const footer = ';\n';
const webKeys = ['url', 'publishableKey', 'restaurantSlug', 'staffUsername', 'staffEmail'];

function webConfig(source) {
  if (!source.startsWith(header) || !source.endsWith(footer)) throw new Error();
  const config = JSON.parse(source.slice(header.length, -footer.length));
  if (config === null || typeof config !== 'object' || Array.isArray(config)) throw new Error();
  if (JSON.stringify(config) !== source.slice(header.length, -footer.length)) throw new Error();
  if (Object.keys(config).join(',') !== webKeys.join(',')) throw new Error();
  if (typeof config.url !== 'string' || !config.url || typeof config.publishableKey !== 'string' || !config.publishableKey) throw new Error();
  if (config.restaurantSlug !== '' || config.staffUsername !== '' || config.staffEmail !== '') throw new Error();
  return config;
}

function containsPublicKey(value) {
  if (value === null || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) => key === 'publicKey' || containsPublicKey(child));
}

async function main() {
  const preview = process.argv.length === 5 && process.argv[4] === '--preview';
  if (process.argv.length !== 4 && !preview) throw new Error();
  const environment = preview ? 'preview' : 'production';
  const [observed, policy, source] = await Promise.all([
    readFile(process.argv[2], 'utf8').then(JSON.parse),
    readFile(process.argv[3], 'utf8').then(JSON.parse),
    readFile(webConfigPath, 'utf8')
  ]);
  if (containsPublicKey(observed)) throw new Error();
  const web = webConfig(source);
  if (observed?.environment !== environment || policy?.environment !== environment) throw new Error();
  if (observed.native === undefined || policy.native === undefined) throw new Error();
  const checks = validateOperationalConfig({ ...observed, publicKey: web.publishableKey }, policy);
  if (checks.some(row => row.status !== 'PASS')) throw new Error();
  if (web.url !== observed.supabase.origin || web.url !== policy.supabase.origin) throw new Error();

  const payload = JSON.stringify({ url: web.url, publishableKey: web.publishableKey }) + '\n';
  if (Buffer.byteLength(payload, 'utf8') > 16384) throw new Error();
  await writeFile(nativeConfigPath, payload, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
}

try {
  await main();
} catch {
  process.stderr.write('Kitchen asset preparation failed.\n');
  process.exitCode = 1;
}
