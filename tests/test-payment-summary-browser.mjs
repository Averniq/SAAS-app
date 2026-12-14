// Real Chrome + real local PostgREST/PostgreSQL. Start the disposable HTTP
// harness with --hold first. Only its loopback state file is accepted.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'artifacts/payment-summary');
const state = JSON.parse(await readFile(resolve(output, 'acceptance-browser-state.json'), 'utf8'));
assert.ok(state.session?.access_token&&state.session?.refresh_token,'Payment fixture must provide a complete client session shape');
const origin = new URL(state.frontendUrl);
assert.equal(origin.hostname, '127.0.0.1');
assert.equal(origin.protocol, 'http:');
const delay = ms => new Promise(r => setTimeout(r, ms));
const results = [], errors = [], pending = new Map();
let chrome, ws, profile, nextId = 0, loadEvents = 0, loseNextPaymentResponse = false;
const send = (method, params = {}) => new Promise((resolveResult, reject) => {
  const id = ++nextId;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 30000);
  pending.set(id, { resolve: resolveResult, reject, timer });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
async function waitFor(expression, label, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return;
    await delay(100);
  }
  throw new Error(`Browser wait failed: ${label}`);
}
async function loadPage(method, params) {
  const expected = loadEvents + 1;
  await send(method, params);
  for (let i = 0; i < 150 && loadEvents < expected; i++) await delay(100);
  assert.ok(loadEvents >= expected, 'new document load event must precede bootstrap assertions');
}
async function control(action, extra = {}) {
  const result = await fetch(`${origin.origin}/__acceptance`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...extra })
  });
  assert.equal(result.status, 200, await result.text());
}
async function screenshot(name, width) {
  await evaluate('document.getElementById("markPaid")?.scrollIntoView({block:"center",behavior:"instant"})');
  const result = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(resolve(output, `${name}-${width}.png`), Buffer.from(result.data, 'base64'));
}
async function layout(width, label) {
  const actual = await evaluate(`(() => {
    const controls=[...document.querySelectorAll('#invoicePanel input,#invoicePanel select,#invoicePanel button')];
    return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
      controls:controls.map(n=>({id:n.id,width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height,
        left:n.getBoundingClientRect().left,right:n.getBoundingClientRect().right}))};
  })()`);
  assert.ok(actual.scrollWidth <= actual.width, `${width} ${label}: page horizontal overflow ${JSON.stringify(actual)}`);
  for (const box of actual.controls) {
    assert.ok(box.width > 0 && box.height >= 32 && box.left >= 0 && box.right <= actual.width + 1,
      `${width} ${label}: unusable control ${JSON.stringify(box)}`);
  }
  for (const box of actual.controls) {
    const target = await evaluate(`(() => {const n=document.getElementById(${JSON.stringify(box.id)});n.scrollIntoView({block:'center',behavior:'instant'});const b=n.getBoundingClientRect();const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {reachable:hit===n||n.contains(hit),hit:hit?.id||hit?.className};})()`);
    assert.equal(target.reachable, true, `${width} ${label}: control ${box.id} obscured by ${target.hit}`);
  }
  return actual;
}
async function click(selector) {
  // Tabs sit below the sticky page header. A user scrolls to the page top
  // to reach them; centering their sticky rectangle can put it under header.
  if (selector.startsWith('.tab')) await evaluate('window.scrollTo({top:0,behavior:"instant"})');
  const position = await evaluate(`(() => {const n=document.querySelector(${JSON.stringify(selector)});if(!n)throw new Error('Missing click target');if(!${selector.startsWith('.tab')})n.scrollIntoView({block:'center',behavior:'instant'});const b=n.getBoundingClientRect();const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);if(hit!==n&&!n.contains(hit))throw new Error('Click target obscured: '+${JSON.stringify(selector)}+' '+JSON.stringify({rect:b.toJSON(),hit:hit?.outerHTML.slice(0,250),scrollY}));return {x:b.x+b.width/2,y:b.y+b.height/2};})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...position, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...position, button: 'left', clickCount: 1 });
}
async function snapshot() {
  return evaluate(`({orders:state.orders.map(o=>({id:o.cloudId,status:o.status,summary:o.authoritativePaymentSummary,
    pending:o.paymentAttempt,unavailable:o.financialSyncUnavailable})),
    text:document.getElementById('invoicePanel').innerText,disabled:document.getElementById('markPaid')?.disabled})`);
}
try {
  await mkdir(output, { recursive: true });
  profile = await mkdtemp(resolve(output, 'chrome-profile-'));
  chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; } catch { await delay(100); }
  }
  assert.ok(port, 'Isolated Chrome did not start');
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  ws = new WebSocket(pages.find(x => x.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.id && pending.has(event.id)) {
      const entry = pending.get(event.id); pending.delete(event.id); clearTimeout(entry.timer);
      if (event.error) entry.reject(new Error(JSON.stringify(event.error))); else entry.resolve(event.result);
    } else if (event.method === 'Page.loadEventFired') loadEvents++;
    else if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.text);
    else if (event.method === 'Fetch.requestPaused') {
      // Replace one successful real-writer response with a gateway failure.
      // A socket reset can be transparently retried by Chrome, hiding ambiguity.
      const lost = loseNextPaymentResponse && event.params.responseStatusCode === 200;
      if (lost) loseNextPaymentResponse = false;
      send(lost ? 'Fetch.fulfillRequest' : 'Fetch.continueResponse', lost ? {
        requestId: event.params.requestId, responseCode: 502,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify({ message: 'Local gateway lost the committed payment response' })).toString('base64')
      } : { requestId: event.params.requestId }).catch(error => errors.push(error.message));
    }
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/rest/v1/rpc/record_authoritative_payment', requestStage: 'Response' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    if(location.origin===${JSON.stringify(origin.origin)}) {
      localStorage.setItem('aveniq-owner-session',${JSON.stringify(JSON.stringify(state.session))});
      const originalFetch=window.fetch.bind(window);
      window.fetch=(input,options)=>{
        if(new URL(typeof input==='string'?input:input.url,location.href).origin!==location.origin)throw new Error('External request blocked by acceptance harness');
        return originalFetch(input,options);
      };
    }` });
  for (const width of [375, 390, 768, 1280]) {
    await control('resetUI');
    // Database reset represents a fresh test case; do not reuse a previous
    // case's settled local proof. The within-case reload below retains it.
    await loadPage('Page.navigate',{url:origin.origin+'/__fixture-reset.html?width='+width});
    await waitFor('location.pathname==="/__fixture-reset.html" && !window.TableOrderCloud','inert Payment fixture document');
    await evaluate(`new Promise((resolve,reject)=>{const open=indexedDB.open('aveniq-auth',1);open.onupgradeneeded=()=>{if(!open.result.objectStoreNames.contains('sessions'))open.result.createObjectStore('sessions')};open.onsuccess=()=>{const db=open.result,tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').clear();tx.oncomplete=()=>{db.close();localStorage.clear();resolve(true)};tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)};open.onerror=()=>reject(open.error)})`);
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
    await loadPage('Page.navigate', { url: state.route });
    await waitFor(`typeof staffUser!=='undefined' && staffUser && state.orders.some(o=>o.cloudId===${JSON.stringify(state.orderIds.large)} && o.authoritativePaymentSummary?.operationCount===5001)`, 'authenticated financial hydration');
    await evaluate(`selectedFrontTableId=${JSON.stringify(state.tableLocalId)};renderFrontDesk()`);
    await waitFor('document.getElementById("markPaid") && !document.getElementById("markPaid").disabled', 'payment enabled');
    let actual = await snapshot();
    const ui = actual.orders.filter(o => Object.values(state.orderIds).includes(o.id));
    assert.equal(ui.length, 4);
    assert.equal(ui.reduce((n,o)=>n+o.summary.totalCents,0),13000);
    assert.equal(ui.reduce((n,o)=>n+o.summary.remainingCents,0),7599);
    assert.match(actual.text, /\$130\.00/); assert.match(actual.text, /\$75\.99/);
    const geometry = await layout(width, 'verified'); await screenshot('verified', width);
    // Real form controls preserve typed values across actual polling renders.
    await evaluate(`document.getElementById('paymentMethod').value='Other';document.getElementById('paymentReference').value='LOCAL-REFERENCE';document.getElementById('paymentNote').value='Local terminal';`);
    await evaluate('syncCloudOrders({notify:false})');
    assert.equal(await evaluate('document.getElementById("paymentReference").value'), 'LOCAL-REFERENCE');

    await control('setSummaryMode', { mode: 'error' });
    assert.equal(await evaluate('syncCloudOrders({notify:false})'), false);
    actual = await snapshot(); assert.equal(actual.disabled, true); assert.match(actual.text, /balance unavailable/i);
    assert.ok(!actual.text.includes('Remaining after confirmed payments'));
    await screenshot('financial-error', width);
    // The real Kitchen action handler reaches the real operational RPC while
    // all summary requests fail. No direct mutation of application state.
    await click('.tab[data-view=kitchen]');
    await click('[data-status="acceptance-empty:Preparing"]');
    await waitFor(`state.orders.some(o=>o.cloudId===${JSON.stringify(state.orderIds.empty)} && o.status==='Preparing')`, 'Kitchen action during financial failure');
    await click('.tab[data-view=frontdesk]');
    assert.equal(await evaluate('document.getElementById("markPaid").disabled'), true);

    await control('setSummaryMode', { mode: 'network' });
    assert.equal(await evaluate('syncCloudOrders({notify:false})'), false);
    assert.equal(await evaluate('document.getElementById("markPaid").disabled'), true);
    await control('setSummaryMode', { mode: 'normal' });
    await evaluate('syncCloudOrders({notify:false})');
    await waitFor('!document.getElementById("markPaid").disabled', 'network recovery');

    await control('setSummaryMode', { mode: 'stall' });
    await evaluate('window.acceptancePendingSync=syncCloudOrders({notify:false});void 0');
    await waitFor('!cloudSyncBusy && document.getElementById("markPaid").disabled', 'operations publish during stall');
    await control('advanceKitchen', { orderId: state.orderIds.empty, status: 'ready' });
    await evaluate('syncCloudOrders({notify:false});void 0');
    await waitFor(`state.orders.some(o=>o.cloudId===${JSON.stringify(state.orderIds.empty)} && o.status==='Ready')`, 'ongoing polling during stalled summary');
    await screenshot('stalled', width);
    // The real client timeout must abort and evict the stalled batch. Do not
    // release the stalled response artificially for this recovery assertion.
    await waitFor('paymentFinancialContext.summaryRequests.size===0', '10-second RPC timeout eviction', 14000);
    assert.equal(await evaluate('document.getElementById("markPaid").disabled'), true);
    await control('setSummaryMode', { mode: 'normal' });
    await evaluate('syncCloudOrders({notify:false})');
    await waitFor('!document.getElementById("markPaid").disabled', 'timeout recovery without reload');

    loseNextPaymentResponse = true;
    await evaluate('document.getElementById("paymentMethod").value="Card"');
    await click('#markPaid');
    await waitFor('!paymentSubmissionInProgress && state.orders.some(o=>o.paymentAttempt && o.confirmedPayment?.paymentStatus==="paid")', 'lost payment response retains pending UUID');
    actual = await snapshot(); const unresolved = actual.orders.filter(o=>o.pending);
    assert.equal(unresolved.length, 1); const original = unresolved[0].pending;
    assert.match(actual.text, /Retry payment confirmation/);
    assert.equal(actual.disabled, false);
    await layout(width, 'pending'); await screenshot('pending', width);
    // Reload uses actual session/bootstrap/persisted recovery, then the real
    // writer confirms the exact UUID instead of recording another operation.
    await loadPage('Page.reload', { ignoreCache: true });
    await waitFor(`typeof staffUser!=='undefined' && staffUser && state.orders.some(o=>o.paymentAttempt?.idempotencyKey===${JSON.stringify(original.idempotencyKey)}) && document.getElementById('markPaid') && !document.getElementById('markPaid').disabled`, 'pending UUID after reload');
    const replay = await evaluate(`state.orders.find(o=>o.paymentAttempt?.idempotencyKey===${JSON.stringify(original.idempotencyKey)}).paymentAttempt`);
    assert.deepEqual(replay, original);
    await click('#markPaid');
    await waitFor('!paymentSubmissionInProgress && !state.orders.some(o=>o.paymentAttempt)', 'UUID replay confirmed');
    await waitFor(`state.orders.filter(o=>${JSON.stringify(Object.values(state.orderIds))}.includes(o.cloudId)).every(o=>o.authoritativePaymentSummary?.paymentStatus==='paid')`, 'post-replay financial refresh');
    const final = await snapshot();
    assert.ok(final.orders.filter(o=>Object.values(state.orderIds).includes(o.id)).every(o=>o.summary.paymentStatus==='paid'));
    results.push({ width, status: 'PASS', totalCents: 13000, remainingCents: 7599,
      largeOperationCount: 5001, timeoutRecovery: true, pendingReloadReplay: true, operationalActionDuringFailure: true, geometry });
    console.log(`PASS ${width}px: real summaries, network/error/timeout recovery, Kitchen actions, pending reload/replay, layout`);
  }
  assert.deepEqual(errors, [], 'No uncaught browser exceptions');
  await writeFile(resolve(output, 'browser-results.json'), JSON.stringify({ browser: 'real isolated headless Chrome; real local PostgREST; synthetic signed authenticated identity; no GoTrue refresh claim', results, errors }, null, 2) + '\n');
} catch (error) {
  if (ws) {
    try { const shot = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(resolve(output, 'browser-failure.png'), Buffer.from(shot.data,'base64')); } catch {}
    try { await writeFile(resolve(output, 'browser-failure.json'), JSON.stringify({ message: error.message, snapshot: await snapshot(), errors }, null, 2)); } catch {}
  }
  throw error;
} finally {
  for (const entry of pending.values()) clearTimeout(entry.timer);
  ws?.close();
  if (chrome && chrome.exitCode === null) { chrome.kill(); await Promise.race([new Promise(r=>chrome.once('exit',r)),delay(2000)]); }
  if (profile && resolve(profile).startsWith(output+sep+'chrome-profile-')) await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
