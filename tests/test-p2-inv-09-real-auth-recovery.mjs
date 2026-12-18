// Real local GoTrue/PostgREST + shipped AVENIQ staff login in Chrome. Safe
// evidence records state flags and HTTP statuses only, never tokens/passwords.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { observeProcessExit } from './browser-process-exit.mjs';
import { runLocalGate, withLocalBrowserCredentials, withLocalGateDatabase, withLocalGateServerCredentials, cleanupLocalGate } from '../scripts/run-local-supabase-integration-gate.mjs';

const cyclesRequested = Number(process.env.AVENIQ_REAL_AUTH_RESTART_CYCLES || 1);
assert.ok(Number.isInteger(cyclesRequested) && cyclesRequested > 0 && cyclesRequested <= 100, 'cycle count must be 1..100');
const output = new URL('../artifacts/p2-inv-09/', import.meta.url);
const events = [], cycles = [];
let db, chrome, profile, port, clients = [], appOrigin, failure = null, activePhase = 'stack-start';
let storageInterruption = null, refreshInterruption = null, logoutTombstoneResult = null, logoutAfterRestart = null;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
function sql(input) {
  const result = spawnSync('docker', ['exec', '-e', 'PGPASSWORD=postgres', '-i', db, 'psql', '-X', '-qAt', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(result.status, 0, 'LOCAL_TEST_SQL_FAILED');
  return result.stdout.trim();
}
async function waitFor(fn, label, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) { try { if (await fn()) return; } catch (error) { if (error.code !== 'BROWSER_CONTEXT_REPLACED') throw error; } await delay(50); }
  throw new Error('WAIT_' + label);
}
async function startChrome(previousPort = null) {
  chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });
  await waitFor(async () => {
    if (chrome.exitCode !== null) throw new Error('CHROME_EXITED_BEFORE_READY');
    try { const current = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; if (current && current !== previousPort) { port = current; return true; } } catch {}
    return false;
  }, 'CHROME_READY');
}
async function connect(targetUrl) {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(targetUrl)}`, { method: 'PUT' });
  assert.equal(response.status, 200, 'CHROME_NEW_TAB');
  const target = await response.json(), ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let sequence = 0; const pending = new Map(), state = { loads: 0 };
  ws.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.method === 'Page.loadEventFired') state.loads++;
    if (event.method === 'Network.responseReceived') {
      const url = event.params.response.url, parsed = new URL(url);
      if (parsed.pathname.startsWith('/auth/v1/')) events.push({ kind: 'auth-response', path: parsed.pathname.endsWith('/token') ? 'token' : parsed.pathname.endsWith('/user') ? 'user' : parsed.pathname.endsWith('/logout') ? 'logout' : 'other', grant: parsed.searchParams.get('grant_type') || null, status: event.params.response.status });
      if (parsed.pathname.startsWith('/rest/v1/')) events.push({ kind: 'rest-response', resource: parsed.pathname.split('/').at(-1), status: event.params.response.status });
    }
    if (event.method === 'Fetch.requestPaused' && event.params.responseStatusCode && new URL(event.params.request.url).searchParams.get('grant_type') === 'refresh_token') {
      events.push({ kind: 'refresh-response-held-before-client-delivery', status: event.params.responseStatusCode });
      state.refreshResponsePaused?.(event.params.responseStatusCode);
    }
    const item = pending.get(event.id); if (!item) return; pending.delete(event.id); clearTimeout(item.timer);
    if (event.error) {
      const description = String(event.error.message || '');
      const contextChanged = /Execution context was destroyed|Inspected target navigated/i.test(description);
      const error = new Error(contextChanged ? 'BROWSER_CONTEXT_REPLACED' : 'CHROME_PROTOCOL_ERROR');
      error.code = contextChanged ? 'BROWSER_CONTEXT_REPLACED' : 'CHROME_PROTOCOL_ERROR';
      item.reject(error);
    } else item.resolve(event.result);
  });
  ws.addEventListener('close', () => { for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error('CHROME_TARGET_CLOSED')); } pending.clear(); });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(new Error('CHROME_PROTOCOL_TIMEOUT')); }, 20000); pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error('BROWSER_EVALUATION_FAILED'); return result.result.value; };
  const client = { ws, send, evaluate, state }; clients.push(client); await send('Page.enable'); await send('Network.enable');
  await waitFor(() => evaluate('Boolean(window.TableOrderCloud)'), 'AVENIQ_APP_READY');
  return client;
}
async function terminate(force) {
  const child = chrome;
  if (!child) return null;
  const exit=observeProcessExit(child),exitPromise=exit.promise;let taskkillStatus=null;
  if (force) {
    if (globalThis.process.platform === 'win32') {
      const killed = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
      taskkillStatus=killed.status;
      if (killed.status !== 0) child.kill('SIGKILL');
    } else child.kill('SIGKILL');
  } else {
    const control = clients.find(client => client.ws.readyState === 1);
    assert.ok(control, 'NORMAL_RESTART_CDP');
    await Promise.race([control.send('Browser.close').catch(() => {}), exitPromise]);
  }
  await Promise.race([exitPromise, delay(10000)]);
  assert.equal(exit.state.observed,true,'BROWSER_PROCESS_EXIT_OBSERVED');
  if(chrome===child)chrome=null;
  events.push({kind:'browser-process-exit',forced:force,exitObserved:exit.state.observed,exitCode:child.exitCode,signalCode:child.signalCode,taskkillStatus});
  for (const client of clients.splice(0)) client.ws.close();
  const oldPort = port; port = null;
  await rm(join(profile, 'DevToolsActivePort'), { force: true });
  return oldPort;
}
async function state(client, userId, restaurantId) {
  return client.evaluate(`(async()=>{
    const epoch=localStorage.getItem('aveniq-owner-session:epoch');
    const durable=await new Promise((resolve,reject)=>{const open=indexedDB.open('aveniq-auth',1);open.onsuccess=()=>{const db=open.result,tx=db.transaction('sessions','readonly'),request=tx.objectStore('sessions').get('aveniq-owner-session');request.onsuccess=()=>{const value=request.result||null;db.close();resolve(value)};request.onerror=()=>reject(request.error)};open.onerror=()=>reject(open.error)});
    const profile=typeof staffUser==='undefined'?null:staffUser;
    const memberships=typeof TableOrderCloud?.getMemberships==='function'?await TableOrderCloud.getMemberships():[];
    return {recordPresent:Boolean(durable?.state==='authenticated'&&durable.session?.access_token&&durable.session?.refresh_token),epochMatches:Boolean(durable?.state==='authenticated'&&durable.epoch===epoch&&durable.session?._auth_epoch===epoch),legacyCredentialRecordAbsent:localStorage.getItem('aveniq-owner-session')===null,
      sessionActorMatches:durable?.session?.user?.id===${JSON.stringify(userId)},profileActorMatches:profile?.id===${JSON.stringify(userId)},
      tenantMatches:profile?.restaurantId===${JSON.stringify(restaurantId)},membershipCount:memberships.filter(membership=>membership.restaurant_id===${JSON.stringify(restaurantId)}).length,
      appBootstrapComplete:typeof staffUser!=='undefined'&&staffUser?.id===${JSON.stringify(userId)}&&staffUser?.restaurantId===${JSON.stringify(restaurantId)}};
  })()`);
}

try {
  await mkdir(output, { recursive: true });
  activePhase = 'local-integration-gate'; await runLocalGate();
  await withLocalGateDatabase(name => { db = name; });
  await withLocalGateServerCredentials(async ({ serverKey }) => withLocalBrowserCredentials(async ({ appUrl, password }) => {
    for (const url of [appUrl]) assert.equal(new URL(url).hostname, '127.0.0.1', 'LOCAL_ONLY');
    activePhase = 'create-local-staff';
    const email = `qa-p2-inv-09-${randomUUID()}@local.test`;
    const tenant = sql("select id from public.restaurants where slug='sake-street'");
    assert.ok(tenant, 'LOCAL_STAFF_TENANT_SEEDED');
    const keyScript = await (await fetch(appUrl + '/supabase-config.js')).text();
    const configWindow = {}; (await import('node:vm')).default.runInNewContext(keyScript, { window: configWindow });
    const publicKey = configWindow.TABLEORDER_SUPABASE.publishableKey;
    const created = await fetch(appUrl + '/auth/v1/admin/users', { method: 'POST', headers: { apikey: serverKey, authorization: 'Bearer ' + serverKey, 'content-type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
    assert.equal(created.status, 200, 'LOCAL_AUTH_TEST_USER_CREATED');
    const actorId = (await created.json()).id;
    sql(`insert into public.restaurant_staff(restaurant_id,user_id,role,is_active,display_name) values(${quote(tenant)},${quote(actorId)},'staff',true,'P2 INV 09 test')`);

    activePhase = 'launch-browser'; profile = await mkdtemp(join(tmpdir(), 'aveniq-p2-inv-09-'));
    await startChrome(); let client = await connect(appUrl + '/dashboard/sake-street/dashboard');
    await client.evaluate(`window.__p2Inv09AuthEvents=[];window.addEventListener('aveniq:auth-state-change',event=>window.__p2Inv09AuthEvents.push({signedIn:Boolean(event.detail?.signedIn),external:Boolean(event.detail?.external)}))`);
    activePhase = 'storage-interruption';
    await client.evaluate(`window.__p2Inv09OriginalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...args){if(value?.state==='authenticated')throw new DOMException('controlled local storage interruption','UnknownError');return window.__p2Inv09OriginalPut.call(this,value,...args)};document.getElementById('staffEmail').value=${JSON.stringify(email)};document.getElementById('staffPassword').value=${JSON.stringify(password)};document.getElementById('staffLoginForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));true`);
    await waitFor(() => client.evaluate("Boolean(document.getElementById('staffAuthError')?.textContent.trim())"), 'STORAGE_FAILURE_SURFACES_SAFE_LOGIN_ERROR');
    const interrupted = await client.evaluate(`(async()=>{const open=indexedDB.open('aveniq-auth',1);const record=await new Promise((resolve,reject)=>{open.onsuccess=()=>{const db=open.result,tx=db.transaction('sessions','readonly'),r=tx.objectStore('sessions').get('aveniq-owner-session');r.onsuccess=()=>{db.close();resolve(r.result||null)};r.onerror=()=>reject(r.error)};open.onerror=()=>reject(open.error)});return {staffContextAbsent:typeof staffUser==='undefined'||staffUser===null,legacyCredentialRecordAbsent:localStorage.getItem('aveniq-owner-session')===null,durableCredentialAbsent:record?.state!=='authenticated'}})()`);
    assert.deepEqual(interrupted, { staffContextAbsent: true, legacyCredentialRecordAbsent: true, durableCredentialAbsent: true }, 'STORAGE_FAILURE_MUST_NOT_PUBLISH_OR_PERSIST_CREDENTIALS');
    storageInterruption = { safeLoginErrorShown: true, ...interrupted };
    await client.evaluate("IDBObjectStore.prototype.put=window.__p2Inv09OriginalPut;delete window.__p2Inv09OriginalPut;true");
    activePhase = 'authenticate-and-bootstrap';
    await client.evaluate(`(()=>{document.getElementById('staffEmail').value=${JSON.stringify(email)};document.getElementById('staffPassword').value=${JSON.stringify(password)};document.getElementById('staffLoginForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
    await waitFor(() => client.evaluate(`typeof staffUser!=='undefined'&&staffUser?.id===${JSON.stringify(actorId)}&&staffUser?.restaurantId===${JSON.stringify(tenant)}`), 'AUTHENTICATED_STAFF_BOOTSTRAP', 30000);
    await client.evaluate("if(typeof stopCloudOrderSync==='function')stopCloudOrderSync();true");
    await delay(500);
    let before = await state(client, actorId, tenant);
    assert.deepEqual({ recordPresent: before.recordPresent, epochMatches: before.epochMatches, sessionActorMatches: before.sessionActorMatches, profileActorMatches: before.profileActorMatches, tenantMatches: before.tenantMatches, appBootstrapComplete: before.appBootstrapComplete }, { recordPresent: true, epochMatches: true, sessionActorMatches: true, profileActorMatches: true, tenantMatches: true, appBootstrapComplete: true }, 'REAL_AUTH_LOGIN_AND_TENANT_BOOTSTRAP');
    activePhase = 'normal-restart';
    const normalPort = await terminate(false);
    await startChrome(normalPort);
    client = await connect(appUrl + '/dashboard/sake-street/dashboard?restart=normal');
    await waitFor(() => client.evaluate(`document.readyState==='complete'&&(location.pathname==='/login'||(typeof staffUser!=='undefined'&&staffUser?.id===${JSON.stringify(actorId)}))`), 'NORMAL_RESTART_BOOTSTRAP_SETTLED');
    await client.evaluate("if(typeof stopCloudOrderSync==='function')stopCloudOrderSync();true"); await delay(500);
    let normalAfter = await state(client, actorId, tenant);
    cycles.push({ cycle: 0, restartMode: 'normal', processExitObserved: true, before, after: normalAfter });
    assert.equal(normalAfter.recordPresent, true, 'NORMAL_RESTART_SESSION_RECORD_PRESENT');
    assert.equal(normalAfter.epochMatches, true, 'NORMAL_RESTART_SESSION_EPOCH_MATCHES');
    assert.equal(normalAfter.sessionActorMatches, true, 'NORMAL_RESTART_AUTH_ACTOR_RESTORED');
    assert.equal(normalAfter.profileActorMatches, true, 'NORMAL_RESTART_STAFF_MEMBERSHIP_RESTORED');
    assert.equal(normalAfter.tenantMatches, true, 'NORMAL_RESTART_TENANT_RESTORED');
    assert.equal(normalAfter.appBootstrapComplete, true, 'NORMAL_RESTART_APP_BOOTSTRAP_COMPLETED');
    before = normalAfter;
    for (let cycle = 1; cycle <= cyclesRequested; cycle++) {
      activePhase = 'forced-termination-' + cycle;
      const oldPort = await terminate(true);
      activePhase = 'chrome-relaunch-' + cycle;
      await startChrome(oldPort);
      activePhase = 'application-reopen-' + cycle;
      client = await connect(appUrl + `/dashboard/sake-street/dashboard?restart=${cycle}`);
      activePhase = 'session-and-membership-recovery-' + cycle;
      await waitFor(() => client.evaluate(`document.readyState==='complete'&&(location.pathname==='/login'||(typeof staffUser!=='undefined'&&staffUser?.id===${JSON.stringify(actorId)}))`), 'AUTH_BOOTSTRAP_SETTLED');
      await client.evaluate("if(typeof stopCloudOrderSync==='function')stopCloudOrderSync();true");
      await delay(500);
      const after = await state(client, actorId, tenant);
      events.push(...await client.evaluate('window.__p2Inv09AuthEvents||[]').then(values=>values.map(value=>({kind:'auth-state-transition',...value}))));
      cycles.push({ cycle, restartMode: 'forced', processExitObserved: true, before, after });
      assert.equal(after.recordPresent, true, 'RESTART_SESSION_RECORD_PRESENT');
      assert.equal(after.epochMatches, true, 'RESTART_SESSION_EPOCH_MATCHES');
      assert.equal(after.sessionActorMatches, true, 'RESTART_AUTH_ACTOR_RESTORED');
      assert.equal(after.profileActorMatches, true, 'RESTART_STAFF_MEMBERSHIP_RESTORED');
      assert.equal(after.tenantMatches, true, 'RESTART_TENANT_SCOPE_RESTORED');
      assert.equal(after.appBootstrapComplete, true, 'RESTART_APP_BOOTSTRAP_COMPLETED');
      before = after;
      console.log('PASS real Auth forced Chrome restart ' + cycle);
    }
    activePhase = 'refresh-response-interruption';
    let refreshResponsePaused;
    const refreshResponseObserved = new Promise(resolve => { refreshResponsePaused = resolve; });
    client.state.refreshResponsePaused = refreshResponsePaused;
    await client.send('Fetch.enable', { patterns: [{ urlPattern: '*/auth/v1/token?grant_type=refresh_token', requestStage: 'Response' }] });
    await client.evaluate(`(async()=>{const open=indexedDB.open('aveniq-auth',1);const db=await new Promise((resolve,reject)=>{open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error)});const tx=db.transaction('sessions','readwrite',{durability:'strict'});const store=tx.objectStore('sessions');const record=await new Promise((resolve,reject)=>{const r=store.get('aveniq-owner-session');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});record.session.expires_at=1;store.put(record,'aveniq-owner-session');await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});db.close();return true})()`);
    const beforeRefreshLoad = client.state.loads; await client.send('Page.reload', { ignoreCache: true });
    await waitFor(() => client.state.loads > beforeRefreshLoad, 'EXPIRED_SESSION_PAGE_RELOAD');
    const heldStatus = await Promise.race([refreshResponseObserved, delay(15000).then(() => { throw new Error('WAIT_REFRESH_RESPONSE_HELD'); })]);
    assert.ok(heldStatus >= 200 && heldStatus < 300, 'GO_TRUE_REFRESH_ROTATION_COMMITTED_BEFORE_FORCED_EXIT');
    await delay(50);
    const refreshPort = await terminate(true); await startChrome(refreshPort);
    client = await connect(appUrl + '/dashboard/sake-street/dashboard?restart=refresh-interruption');
    await waitFor(() => client.evaluate(`document.readyState==='complete'&&(location.pathname==='/login'||(typeof staffUser!=='undefined'&&staffUser?.id===${JSON.stringify(actorId)}))`), 'REFRESH_RECOVERY_BOOTSTRAP_SETTLED');
    await client.evaluate("if(typeof stopCloudOrderSync==='function')stopCloudOrderSync();true"); await delay(500);
    const refreshState = await state(client, actorId, tenant);
    assert.equal(refreshState.recordPresent, true, 'REFRESH_RECOVERY_SESSION_RECORD_PRESENT');
    assert.equal(refreshState.sessionActorMatches, true, 'REFRESH_RECOVERY_AUTH_ACTOR_MATCHES');
    assert.equal(refreshState.tenantMatches, true, 'REFRESH_RECOVERY_TENANT_MATCHES');
    assert.equal(refreshState.appBootstrapComplete, true, 'REFRESH_RECOVERY_APP_BOOTSTRAP_COMPLETED');
    refreshInterruption = { authResponseCommittedStatus: heldStatus, clientDeliveryInterrupted: true, processExitObserved: true, recovered: true, state: refreshState };
    before = refreshState;
    activePhase = 'explicit-logout';
    await client.evaluate('void handleStaffLogout();true');
    await waitFor(() => client.evaluate("document.readyState==='complete'&&location.pathname==='/login'"), 'EXPLICIT_LOGOUT_ROUTE');
    const loggedOut = await client.evaluate(`(async()=>{const open=indexedDB.open('aveniq-auth',1);const record=await new Promise((resolve,reject)=>{open.onsuccess=()=>{const db=open.result,tx=db.transaction('sessions','readonly'),r=tx.objectStore('sessions').get('aveniq-owner-session');r.onsuccess=()=>{db.close();resolve(r.result||null)};r.onerror=()=>reject(r.error)};open.onerror=()=>reject(open.error)});return {durableTombstone:record?.state==='signed_out',legacyCredentialRecordAbsent:localStorage.getItem('aveniq-owner-session')===null,sessionAbsent:await TableOrderCloud.getSession().then(s=>s===null),staffContextCleared:typeof staffUser==='undefined'||staffUser===null}})()`);
    assert.deepEqual(loggedOut, { durableTombstone: true, legacyCredentialRecordAbsent: true, sessionAbsent: true, staffContextCleared: true }, 'EXPLICIT_LOGOUT_MUST_CLEAR_DURABLE_SESSION_AND_AUTH_CONTEXT');
    logoutTombstoneResult = loggedOut;
    const logoutPort = await terminate(true); await startChrome(logoutPort); client = await connect(appUrl + '/login');
    const afterLogoutRestart = await client.evaluate(`(async()=>({sessionAbsent:await TableOrderCloud.getSession().then(s=>s===null),staffContextCleared:typeof staffUser==='undefined'||staffUser===null,legacyCredentialRecordAbsent:localStorage.getItem('aveniq-owner-session')===null}))()`);
    assert.deepEqual(afterLogoutRestart, { sessionAbsent: true, staffContextCleared: true, legacyCredentialRecordAbsent: true }, 'LOGOUT_MUST_NOT_RESURRECT_AFTER_FORCED_RESTART');
    logoutAfterRestart = afterLogoutRestart;
    events.push({ kind: 'explicit-logout', status: loggedOut.durableTombstone && afterLogoutRestart.sessionAbsent ? 'PASS' : 'FAIL' });
  }));
} catch (error) {
  process.exitCode = 1;
  const label = String(error?.message || '').split(/\r?\n/, 1)[0];
  failure = /^[A-Z][A-Z0-9_ -]{0,100}$/.test(label) ? label : 'DETAIL_SUPPRESSED';
  failure += '_PHASE_' + activePhase.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 80);
  console.error('FAIL real Auth restart check=' + failure);
} finally {
  await mkdir(output, { recursive: true });
  await (await import('node:fs/promises')).writeFile(new URL('real-auth-restart-results.json', output), JSON.stringify({
    scope: 'real AVENIQ staff login, local GoTrue Auth/PostgREST and same-profile Chrome process termination',
    requestedCycles: cyclesRequested, completedCycles: cycles.length, failures: failure ? 1 : 0,
    failure: failure ? { check: failure, lastCompletedCycle: cycles.at(-1)?.cycle || 0 } : null,
    cycles, storageInterruption, refreshInterruption, logoutTombstoneResult, logoutAfterRestart, authAndApiEvents: events, credentialPolicy: 'No email, password, access token, refresh token, JWT, Auth body or request body recorded.'
  }, null, 2) + '\n');
  if (chrome) await terminate(false).catch(() => {});
  if (profile) await rm(profile, { recursive: true, force: true }).catch(() => {});
  await cleanupLocalGate();
}
