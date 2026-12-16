// Actual Chrome tabs, actual disposable GoTrue/PostgREST, controlled browser
// transport faults. No hosted configuration, credentials, or token logs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {observeProcessExit} from './browser-process-exit.mjs';
import {runLocalGate,withLocalBrowserCredentials,withLocalGateDatabase,cleanupLocalGate} from '../scripts/run-local-supabase-integration-gate.mjs';
const root=new URL('../',import.meta.url), output=new URL('artifacts/security-remediation/',root);
const key='aveniq-owner-session', checks=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let chrome,profile,server,db,gateStarted=false,clients=[];
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
function sql(q){const r=spawnSync('docker',['exec','-e','PGPASSWORD=postgres','-i',db,'psql','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],{input:q,encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
function pass(id,label,details={}){checks.push({id,label,status:'PASS',...details});console.log('PASS '+label);}
async function connect(url){
 const ws=new WebSocket(url);await new Promise(r=>ws.addEventListener('open',r,{once:true}));let next=0;const pending=new Map();
 ws.addEventListener('message',({data})=>{const e=JSON.parse(data);if(e.id&&pending.has(e.id)){const p=pending.get(e.id);pending.delete(e.id);clearTimeout(p.timer);e.error?p.reject(new Error(e.error.message)):p.resolve(e.result);}});
 ws.addEventListener('close',()=>{
   for(const request of pending.values()){
     clearTimeout(request.timer);
     request.reject(new Error('CDP connection closed'));
   }
   pending.clear();
 },{once:true});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout '+method))},45000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text));return r.result.value;};
 const wait=async(expression,label,limit=10000)=>{const start=Date.now();while(Date.now()-start<limit){if(await evaluate(expression))return;await delay(25)}throw new Error('Browser wait failed: '+label)};
 const client={ws,send,evaluate,wait};clients.push(client);return client;
}
try{
 const availability=spawnSync('docker',['info','--format','{{.ServerVersion}}'],{encoding:'utf8',timeout:15000,windowsHide:true});
 assert.equal(availability.status,0,'Disposable local Docker runtime unavailable (15s preflight deadline)');
 gateStarted=true;await runLocalGate();await withLocalGateDatabase(n=>{db=n});
 await withLocalBrowserCredentials(async({appUrl,ownerEmail,password,orderId})=>{
  assert.equal(new URL(appUrl).hostname,'127.0.0.1');
  const config=await(await fetch(appUrl+'/supabase-config.js')).text();
  const client=await readFile(new URL('supabase-client.js',root),'utf8');
  // A small adapter page isolates auth timing from unrelated application polling.
  // Every successful Auth/API response still comes from the real local services.
  server=createServer(async(req,res)=>{try{
   const path=new URL(req.url,'http://127.0.0.1').pathname;
   if(path.startsWith('/auth/v1/')||path.startsWith('/rest/v1/')){
    const body=['GET','HEAD'].includes(req.method)?undefined:req;
    const upstream=await fetch(appUrl+req.url,{method:req.method,headers:req.headers,body,...(body?{duplex:'half'}:{})});
    res.writeHead(upstream.status,Object.fromEntries([...upstream.headers].filter(([k])=>!['connection','transfer-encoding'].includes(k))));res.end(Buffer.from(await upstream.arrayBuffer()));return;
   }
   if(path==='/client.js'){res.writeHead(200,{'content-type':'application/javascript'});res.end(client);return;}
   if(path==='/config.js'){res.writeHead(200,{'content-type':'application/javascript'});res.end(config.replaceAll(appUrl,`http://127.0.0.1:${server.address().port}`));return;}
   res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});
   res.end(`<!doctype html><title>Local authentication acceptance</title><h1>Disposable authentication acceptance</h1><script src="/config.js"></script><script src="/client.js"></script>`);
  }catch{res.writeHead(502);res.end('{}')}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  profile=await mkdtemp(join(tmpdir(),'aveniq-security-browser-'));
  chrome=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','about:blank'],{stdio:'ignore',windowsHide:true});
  let port;for(let i=0;i<100;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break}catch{await delay(50)}}assert.ok(port,'Chrome readiness');
  const newTab=async()=>{const target=await(await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(origin+'/login')}`,{method:'PUT'})).json();const c=await connect(target.webSocketDebuggerUrl);await c.wait('Boolean(window.TableOrderCloud)','adapter loaded');return c;};
  const a=await newTab(), b=await newTab();
  const login=async(c,email=ownerEmail)=>c.evaluate(`TableOrderCloud.signInWithPassword(${JSON.stringify(email)},${JSON.stringify(password)}).then(s=>({id:s.user.id,expires:s.expires_at}))`);
  const stored=c=>c.evaluate(`(async()=>{const open=indexedDB.open('aveniq-auth',1),record=await new Promise((resolve,reject)=>{open.onsuccess=()=>{const db=open.result,tx=db.transaction('sessions','readonly'),r=tx.objectStore('sessions').get(${JSON.stringify(key)});r.onsuccess=()=>{db.close();resolve(r.result||null)};r.onerror=()=>reject(r.error)};open.onerror=()=>reject(open.error)}),s=record?.state==='authenticated'?record.session:null;return s?{id:s.user?.id,expires:s.expires_at,refresh:Boolean(s.refresh_token)}:null})()`);
  const expire=async(c=a)=>{await c.evaluate(`(()=>{const nativeNow=Date.now;Date.now=()=>nativeNow()+3601000;const original=TableOrderCloud.getSession.bind(TableOrderCloud);TableOrderCloud.getSession=async(...args)=>{TableOrderCloud.getSession=original;try{return await original(...args)}finally{Date.now=nativeNow}};return true})()`);};
  const installFault=async c=>c.evaluate(`(()=>{
   window.__originalFetch=window.__originalFetch||window.fetch.bind(window);window.__fault='';window.__refreshCount=0;window.__restCount=0;window.__held=false;window.__release=null;
   window.fetch=async(url,options={})=>{
    if(String(url).includes('/rest/v1/'))window.__restCount++;
    if(!String(url).includes('grant_type=refresh_token'))return window.__originalFetch(url,options);
    window.__refreshCount++;
    if(window.__fault==='offline')throw new TypeError('Synthetic disconnected network');
    if(window.__fault==='503')return new Response(JSON.stringify({message:'Synthetic temporary service unavailable'}),{status:503});
    if(window.__fault==='timeout')return new Promise((resolve,reject)=>{const abort=()=>reject(new DOMException('Refresh deadline','AbortError'));if(options.signal?.aborted)abort();else options.signal?.addEventListener('abort',abort,{once:true});});
    const response=await window.__originalFetch(url,options);
    if(window.__fault==='hold'){window.__held=true;await new Promise(resolve=>window.__release=resolve);}
    return response;
   };return true;
  })()`);
  const owner=await login(a);await b.wait(`TableOrderCloud.getSession().then(s=>s?.user?.id===${JSON.stringify(owner.id)})`,'shared login');
  assert.equal((await b.evaluate('TableOrderCloud.getSession().then(s=>({id:s?.user?.id}))')).id,owner.id);
  pass('SEC-04','two live browser tabs acquire the same actual GoTrue account');
  await installFault(a);await installFault(b);
  for(const fault of ['offline','503','timeout']){
   await login(a);await expire();await a.evaluate(`window.__fault=${JSON.stringify(fault)};window.__refreshCount=0`);
   const start=Date.now();const result=await a.evaluate('TableOrderCloud.getSession().then(s=>({returned:Boolean(s)}),e=>({error:true,status:e.status||null}))');const elapsed=Date.now()-start;
   assert.equal(result.error,true,'Temporary failure is surfaced');assert.equal((await stored(a)).refresh,true,'Recoverable refresh credentials preserved');
   const attempts=await a.evaluate('__refreshCount');assert.ok(attempts>=1&&attempts<=3,'Bounded retries');assert.ok(elapsed<26000,'Recovery attempt deadline is bounded');
   await a.evaluate("window.__fault=''");const recovered=await a.evaluate('TableOrderCloud.getSession().then(s=>({id:s?.user?.id}))');assert.equal(recovered.id,owner.id);
   const healthy=await a.evaluate('TableOrderCloud.getMemberships().then(x=>x.length)');assert.ok(healthy>0,'Recovered credentials authorize real PostgREST');
   pass('SEC-02',fault+' refresh failure preserves session and recovers on reconnect',{attempts,elapsedMs:elapsed});
  }
  await login(a);await expire();await a.evaluate("__fault='offline';__refreshCount=0");
  for(let i=0;i<3;i++)await a.evaluate('TableOrderCloud.getSession().catch(()=>null)');
  assert.equal((await stored(a)).refresh,true);assert.ok(await a.evaluate('__refreshCount<=6'));await a.evaluate("__fault=''");assert.equal((await a.evaluate('TableOrderCloud.getSession().then(s=>({id:s?.user?.id}))')).id,owner.id);
  pass('SEC-02','repeated temporary refresh failures remain bounded and retain reconnect recovery');
  // Disconnect the actual Chrome network stack, rather than throwing a fixture error.
  await login(a);await expire();await a.send('Network.enable');
  await a.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'});
  assert.equal(await a.evaluate('TableOrderCloud.getSession().then(()=>false,()=>true)'),true);assert.equal((await stored(a)).refresh,true);
  await a.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'});
  assert.equal((await a.evaluate('TableOrderCloud.getSession().then(s=>({id:s?.user?.id}))')).id,owner.id);
  assert.ok(await a.evaluate('TableOrderCloud.getMemberships().then(x=>x.length>0)'));
  pass('SEC-02','actual Chrome network disconnection retains credentials and real Auth/PostgREST recover after reconnection');
  // Hold an actual successful GoTrue refresh response, then log out in another tab.
  await login(a);await expire();await a.evaluate("__fault='hold';window.__raceDone=false;window.__race=TableOrderCloud.getSession().then(s=>({session:Boolean(s)}),()=>({rejected:true})).then(r=>{__raceDone=true;return r});void 0");
  await a.wait('__held','real refresh response held');await b.evaluate('window.__logoutDone=false;window.__logout=TableOrderCloud.signOut().catch(()=>null).finally(()=>__logoutDone=true);void 0');await b.wait('TableOrderCloud.getSession().then(s=>s===null)','immediate logout');assert.equal(await b.evaluate('TableOrderCloud.getSession()'),null);
  assert.equal(await a.evaluate('TableOrderCloud.getSession()'),null);await a.evaluate('__release();void 0');await b.wait('__logoutDone','queued server logout');await a.wait('__raceDone','late refresh completion');assert.equal(await stored(a),null);assert.equal(await a.evaluate('TableOrderCloud.getSession()'),null);
  pass('SEC-03','late actual refresh response cannot resurrect cross-tab logout');
  // Direct operational and financial adapter calls after logout must not dispatch.
  const restaurantId=sql("select id from public.restaurants where slug='sake-street'");
  await a.evaluate('__restCount=0');
  const denied=await a.evaluate(`Promise.all([TableOrderCloud.loadOrders(${JSON.stringify(restaurantId)}),TableOrderCloud.getAuthoritativeOrderPaymentSummaries([${JSON.stringify(orderId)}],${JSON.stringify(restaurantId)})].map(p=>p.then(()=>false,()=>true)))`);
  assert.deepEqual(denied,[true,true]);assert.equal(await a.evaluate('__restCount'),0);pass('SEC-03','logged-out operational and financial calls stop before transport');
  // Logout propagation must also invalidate a previously read tab cache.
  await a.evaluate("__fault=''");await login(a);await b.evaluate('TableOrderCloud.getSession().then(()=>true)');await a.evaluate('TableOrderCloud.signOut()');await b.wait(`localStorage.getItem(${JSON.stringify(key)})===null`,'logout storage event');assert.equal(await b.evaluate('TableOrderCloud.getSession()'),null);
  pass('SEC-04','logout propagates to an already authenticated second tab');
  // A second actual Auth identity switches both browser tabs without reload.
  const otherId=sql("select id from auth.users where email='manager@local.integration'");
  await login(a);await b.evaluate('TableOrderCloud.getSession().then(()=>true)');await login(a,'manager@local.integration');
  assert.equal((await b.evaluate('TableOrderCloud.getSession().then(s=>({id:s?.user?.id}))')).id,otherId);pass('SEC-04','account switch reconciles cached identity in an existing second tab');
  // Two concurrent tabs refresh one stored session under an actual Web Lock.
  await login(a);await expire();await a.evaluate("__fault='hold';__refreshCount=0;__held=false;window.__firstDone=false;window.__first=TableOrderCloud.getSession().then(s=>({id:s?.user?.id})).finally(()=>__firstDone=true);void 0");await a.wait('__held','first refresh held');
  await b.evaluate("__fault='';__refreshCount=0;window.__secondDone=false;window.__second=TableOrderCloud.getSession().then(s=>({id:s?.user?.id})).finally(()=>__secondDone=true);void 0");await delay(100);assert.equal(await b.evaluate('__refreshCount'),0,'second tab waits for lock');
  await a.evaluate('__release();void 0');await a.wait('__firstDone','first refresh done');await b.wait('__secondDone','second refresh done');assert.equal((await a.evaluate('__first')).id,owner.id);assert.equal((await b.evaluate('__second')).id,owner.id);assert.equal(await a.evaluate('__refreshCount')+await b.evaluate('__refreshCount'),1);pass('SEC-04','simultaneous browser refreshes use one real GoTrue rotation under Web Locks');
  // Actual server revocation rejects refresh, then the invalidation reaches tab B.
  await a.evaluate("__fault=''");await login(a);await b.evaluate('TableOrderCloud.getSession().then(()=>true)');
  sql(`delete from auth.sessions where user_id=${quote(owner.id)};`);await expire();
  assert.equal(await a.evaluate('TableOrderCloud.getSession()'),null);await a.wait('localStorage.getItem('+JSON.stringify(key)+')===null','definitive cleanup completes');assert.equal(await stored(a),null);assert.equal(await b.evaluate('TableOrderCloud.getSession()'),null);pass('SEC-02/04','actual server session revocation rejects refresh and invalidates both tabs');
  // Time-box expiration is checked by GoTrue on refresh using its real session row.
  await login(a);sql(`update auth.sessions set not_after=now()-interval '1 second' where user_id=${quote(owner.id)};`);await expire();
  assert.equal(await a.evaluate('TableOrderCloud.getSession()'),null);assert.equal(await stored(a),null);pass('SEC-02','actual GoTrue session lifetime expiration rejects renewal');
  // A delayed logout from an older session must not revoke a newer login.
  await login(a);await a.evaluate("window.__logoutHeld=false;window.__releaseLogout=null;window.__fetchBeforeLogout=fetch;window.fetch=async(url,options)=>{if(String(url).includes('/auth/v1/logout')){__logoutHeld=true;await new Promise(resolve=>__releaseLogout=resolve);}return __fetchBeforeLogout(url,options)};window.__oldLogoutDone=false;window.__oldLogout=TableOrderCloud.signOut().catch(()=>null).finally(()=>__oldLogoutDone=true);void 0");
  await a.wait('__logoutHeld','old logout delivery held');assert.equal(await a.evaluate('TableOrderCloud.getSession()'),null);
  await b.evaluate("window.__newPasswordSent=false;window.__passwordFetch=fetch;window.fetch=async(url,options)=>{if(String(url).includes('grant_type=password'))__newPasswordSent=true;return __passwordFetch(url,options)};window.__newLoginDone=false;window.__newLogin=TableOrderCloud.signInWithPassword("+JSON.stringify(ownerEmail)+","+JSON.stringify(password)+").finally(()=>__newLoginDone=true);void 0");
  await delay(150);const passwordSentBeforeLogout=await b.evaluate('__newPasswordSent');
  assert.equal(passwordSentBeforeLogout,false,'Password login HTTP waits for old global logout');assert.equal(await b.evaluate('__newLoginDone'),false,'New login remains queued while old logout is held');
  await a.evaluate('__releaseLogout();void 0');await a.wait('__oldLogoutDone','old logout delivered');await b.wait('__newLoginDone','new login after queued logout');await expire();
  assert.equal((await b.evaluate('TableOrderCloud.getSession().then(s=>({id:s?.user?.id}))')).id,owner.id,'Old logout must not revoke newer same-user login');
  pass('SEC-03/04','delayed old logout delivery preserves newer same-user GoTrue login and renewal',{passwordSentBeforeLogout});
  await mkdir(output,{recursive:true});
  await a.send('Page.bringToFront');const shot=await a.send('Page.captureScreenshot',{format:'png'});await writeFile(new URL('session-browser.png',output),Buffer.from(shot.data,'base64'));
 });
 await writeFile(new URL('session-browser-results.json',output),JSON.stringify({kind:'ACTUAL_CHROME_GOTRUE_POSTGREST_WITH_CONTROLLED_TRANSPORT_FAULTS',recordedAt:new Date().toISOString(),checks},null,2)+'\n');
 console.log('SESSION BROWSER ACCEPTANCE PASS '+checks.length);
}catch(error){await mkdir(output,{recursive:true});await writeFile(new URL('session-browser-results.json',output),JSON.stringify({kind:'FAILED_SESSION_BROWSER_ACCEPTANCE',checks,error:String(error.message)},null,2)+'\n');throw error;
}finally{
  try {
    if (chrome) {
      const exit = observeProcessExit(chrome);
      const control = clients.find(client => client.ws.readyState === 1);
      if (control && !exit.state.observed) {
        await Promise.race([control.send('Browser.close').catch(() => {}), exit.promise, delay(2000)]);
      }
      await Promise.race([exit.promise, delay(1000)]);
      if (!exit.state.observed) {
        if (process.platform === 'win32' && chrome.pid) {
          const killed = spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], {windowsHide:true, timeout:10000});
          if (killed.status !== 0 && !exit.state.observed) chrome.kill();
        } else chrome.kill();
        await Promise.race([exit.promise, delay(10000)]);
      }
      assert.equal(exit.state.observed, true, 'Chrome must exit before profile cleanup');
    }
    if (profile) await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  } finally {
    for (const client of clients) client.ws.close();
    try {
      if (server) await new Promise(resolve => {server.close(resolve); server.closeAllConnections();});
    } finally {
      if (gateStarted) await cleanupLocalGate();
    }
  }
}
