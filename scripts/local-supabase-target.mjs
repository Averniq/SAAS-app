import process from 'node:process';
import { isPublishableCredential } from './supabase-origin.mjs';

export function requireLoopbackSupabaseUrl(rawUrl, envName = 'AVENIQ_SUPABASE_URL') {
  if (!rawUrl) throw new Error(`${envName} is required and must target a local disposable Supabase instance.`);
  let target;
  try { target = new URL(rawUrl); }
  catch { throw new Error(`${envName} must be a valid loopback HTTP URL.`); }
  const hostname = target.hostname.toLowerCase();
  const loopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  if (target.protocol !== 'http:' || !loopback) throw new Error(`${envName} must use HTTP and a loopback host (localhost, 127.0.0.1, or ::1).`);
  if (target.username || target.password) throw new Error(`${envName} must not contain URL credentials.`);
  if (target.pathname !== '/' || target.search || target.hash) throw new Error(`${envName} must not contain a path, query, or fragment.`);
  return target.origin.replace(/\/$/, '');
}

export function resolveLocalSupabaseTarget(env = process.env) {
  const supabaseUrl = requireLoopbackSupabaseUrl(env.AVENIQ_SUPABASE_URL);
  const apiKey = String(env.AVENIQ_SUPABASE_PUBLISHABLE_KEY || '').trim();
  if (!apiKey) throw new Error('AVENIQ_SUPABASE_PUBLISHABLE_KEY is required.');
  if (!isPublishableCredential(apiKey)) throw new Error('AVENIQ_SUPABASE_PUBLISHABLE_KEY must be an anon or publishable credential, never a service credential.');
  return { supabaseUrl, apiKey };
}

export function fetchLocalSupabase(url, options = {}) {
  const target = new URL(url);
  requireLoopbackSupabaseUrl(target.origin);
  return fetch(target, { ...options, redirect: 'error' });
}
