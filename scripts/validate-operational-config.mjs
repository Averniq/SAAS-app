#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';
import { validateSupabaseOrigin, isPublishableCredential, isServiceCredential } from './supabase-origin.mjs';

const environments = ['development', 'preview', 'production'];
const identityKeys = ['origin', 'projectRef', 'publicKeySha256'];
const commonKeys = ['version', 'environment', 'supabase', 'appOrigin', 'recoveryCallback', 'native'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exactKeys = (value, allowed) => object(value) && Object.keys(value).every(key => allowed.includes(key));
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');

function identitySchema(value) {
  return exactKeys(value, identityKeys) && typeof value.origin === 'string'
    && typeof value.projectRef === 'string' && digest(value.publicKeySha256);
}

function schema(value, policy) {
  return exactKeys(value, [...commonKeys, policy ? 'approved' : 'publicKey'])
    && value.version === 1 && environments.includes(value.environment)
    && identitySchema(value.supabase) && typeof value.appOrigin === 'string'
    && typeof value.recoveryCallback === 'string'
    && (value.native === undefined || identitySchema(value.native))
    && (policy ? typeof value.approved === 'boolean' : value.publicKey === undefined || typeof value.publicKey === 'string');
}

function backend(value) {
  try {
    const origin = validateSupabaseOrigin(value.supabase.origin, { allowLocal: value.environment === 'development' });
    const url = new URL(origin);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (value.environment === 'development') return local && value.supabase.projectRef === 'local' ? origin : null;
    return !local && value.supabase.projectRef === url.hostname.slice(0, -'.supabase.co'.length) ? origin : null;
  } catch { return null; }
}

function appOrigin(value) {
  try {
    const url = new URL(value.appOrigin);
    if (value.appOrigin !== url.origin || url.username || url.password) return null;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (value.environment === 'development') return local && ['http:', 'https:'].includes(url.protocol) ? url.origin : null;
    const host = url.hostname;
    const hostedName = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) && !isIP(host)
      && !host.endsWith('.localhost') && !host.endsWith('.local');
    return hostedName && url.protocol === 'https:' ? url.origin : null;
  } catch { return null; }
}

function callback(value) {
  const origin = appOrigin(value);
  return Boolean(origin && value.recoveryCallback === origin + '/reset-password');
}

// This checks declarations against supplied policy; it does not authenticate the
// policy's author or grant release/hosted-operation approval. Service, payment,
// Storage, hardware and recovery execution evidence belongs to release preflight.
export function validateOperationalConfig(config, policy) {
  const rows = [];
  const add = (id, status) => rows.push({ id, status });
  const configValid = schema(config, false), policyValid = schema(policy, true);
  add('config-schema', config == null ? 'BLOCKED' : configValid ? 'PASS' : 'FAIL');
  add('policy-schema', policy == null ? 'BLOCKED' : policyValid ? 'PASS' : 'FAIL');
  add('policy-approval', policyValid && policy.approved === true ? 'PASS' : 'BLOCKED');
  const ready = configValid && policyValid;
  add('environment-binding', !ready ? 'BLOCKED' : config.environment === policy.environment ? 'PASS' : 'FAIL');
  const configBackend = configValid ? backend(config) : null;
  const policyBackend = policyValid ? backend(policy) : null;
  add('backend-binding', !ready ? 'BLOCKED' : configBackend && policyBackend
    && configBackend === policyBackend && config.supabase.projectRef === policy.supabase.projectRef ? 'PASS' : 'FAIL');
  const credential = configValid ? config.publicKey : undefined;
  add('public-credential', !ready || credential === undefined || credential === '' ? 'BLOCKED'
    : !isServiceCredential(credential) && isPublishableCredential(credential)
      && hash(credential) === config.supabase.publicKeySha256 && hash(credential) === policy.supabase.publicKeySha256 ? 'PASS' : 'FAIL');
  const configApp = configValid ? appOrigin(config) : null;
  const policyApp = policyValid ? appOrigin(policy) : null;
  add('app-binding', !ready ? 'BLOCKED' : configApp && policyApp && configApp === policyApp ? 'PASS' : 'FAIL');
  add('recovery-callback', !ready ? 'BLOCKED' : callback(config) && callback(policy)
    && config.recoveryCallback === policy.recoveryCallback ? 'PASS' : 'FAIL');
  let nativeStatus = 'BLOCKED';
  if (ready) {
    if (config.native === undefined && policy.native === undefined) nativeStatus = 'PASS';
    else if (config.native !== undefined && policy.native !== undefined) {
      const identities = [config.native, policy.native, config.supabase, policy.supabase];
      nativeStatus = configBackend && identities.every(value => {
        try {
          return validateSupabaseOrigin(value.origin, { allowLocal: config.environment === 'development' }) === configBackend
            && value.projectRef === config.supabase.projectRef && value.publicKeySha256 === config.supabase.publicKeySha256;
        } catch { return false; }
      }) ? 'PASS' : 'FAIL';
    }
  }
  add('native-binding', nativeStatus);
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let result;
  try {
    if (process.argv.length !== 4) throw new Error();
    const config = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    const policy = JSON.parse(readFileSync(process.argv[3], 'utf8'));
    // Config files contain fingerprints only. Actual public material remains
    // transient and is never included in results; no other env values are read.
    if (!object(config) || Object.hasOwn(config, 'publicKey')) throw new Error();
    result = validateOperationalConfig({ ...config, publicKey: process.env.AVENIQ_SUPABASE_PUBLISHABLE_KEY }, policy);
  } catch {
    result = [{ id: 'config-input', status: 'FAIL' }];
  }
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = result.every(row => row.status === 'PASS') ? 0 : 1;
}
