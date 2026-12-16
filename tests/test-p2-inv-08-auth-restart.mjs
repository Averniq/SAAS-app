// Actual Chrome profile restart loop for the shipped Auth adapter. Auth HTTP is
// synthetic loopback; this characterizes browser storage, not GoTrue behavior.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const baseline=process.argv.includes('--baseline');
const indexedDbProbe=process.argv.includes('--indexeddb-probe');
const cyclesRequested=Number(process.env.AVENIQ_RESTART_CYCLES||100);
assert.ok(Number.isInteger(cyclesRequested)&&cyclesRequested>0&&cyclesRequested<=200,'restart cycle count must be 1..200');
const output=new URL('../artifacts/p2-inv-08/',import.meta.url);
const outputName=indexedDbProbe?'forced-restart-indexeddb-probe-results.json':baseline?'forced-restart-baseline-results.json':'forced-restart-results.json';
const sessionKey='aveniq-owner-session';
const safeCycles=[];
let activeProbe=null;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const clientSource=baseline
  ?execFileSync('git',['show','64d3fb753ccd630defb27b6d79f566d3eae875ae:supabase-client.js'],{encoding:'utf8',windowsHide:true})
  :await readFile(new URL('../supabase-client.js',import.meta.url),'utf8');
const profile=await mkdtemp(join(tmpdir(),'aveniq-p2-inv-08-restart-'));
let server,chrome,debugPort,tab;
let origin;
const clients=[];

function respond(res,status,body,contentType='application/json'){
  res.writeHead(status,{'content-type':contentType,'cache-control':'no-store'});
  res.end(typeof body==='string'?body:JSON.stringify(body));
}
async function waitFor(fn,label,limit=10000){
  const start=Date.now();
  while(Date.now()-start<limit){if(await fn())return;await delay(25)}
  throw new Error('WAIT_'+label);
}
async function startChrome(previousPort=null){
  chrome=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',[
    '--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,
    '--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','about:blank'
  ],{stdio:'ignore',windowsHide:true});
  await waitFor(async()=>{
    if(chrome.exitCode!==null)throw new Error('CHROME_EXITED_BEFORE_READY');
    try{
      const value=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];
      if(value&&value!==previousPort){debugPort=value;return true}
    }catch{}
    return false;
  },'CHROME_READY');
}
async function closeChromeForced(){
  const browserProcess=chrome;chrome=null;
  if(browserProcess){
    const exited=new Promise(resolve=>browserProcess.once('exit',resolve));
    if(globalThis.process.platform==='win32'){
      const killed=spawnSync('taskkill',['/PID',String(browserProcess.pid),'/T','/F'],{encoding:'utf8',windowsHide:true,timeout:10000});
      if(activeProbe)activeProbe.taskkillStatus=killed.status??null;
      if(killed.status!==0)browserProcess.kill('SIGKILL');
    }else browserProcess.kill('SIGKILL');
    await Promise.race([exited,delay(10000)]);
    assert.notEqual(browserProcess.exitCode,null,'FORCED_RESTART_PROCESS_EXIT_REQUIRED');
  }
  for(const client of clients.splice(0))client.ws.close();
  const previousPort=debugPort;debugPort=null;tab=null;
  await rm(join(profile,'DevToolsActivePort'),{force:true});
  return previousPort;
}
async function newTab(){
  const response=await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(origin+'/login')}`,{method:'PUT'});
  assert.equal(response.status,200,'CHROME_NEW_TAB');
  const target=await response.json();
  const ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  let nextId=0;const pending=new Map();
  ws.addEventListener('message',({data})=>{
    const message=JSON.parse(data);const current=pending.get(message.id);if(!current)return;
    pending.delete(message.id);clearTimeout(current.timer);
    if(message.error)current.reject(new Error('CHROME_PROTOCOL_ERROR'));else current.resolve(message.result);
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++nextId,timer=setTimeout(()=>{pending.delete(id);reject(new Error('CHROME_PROTOCOL_TIMEOUT'))},15000);
    pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
  });
  const evaluate=async expression=>{
    const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails)throw new Error('BROWSER_EVALUATION_FAILED');
    return result.result.value;
  };
  const client={ws,send,evaluate};clients.push(client);tab=client;
  await send('Page.enable');
  await waitFor(()=>evaluate('Boolean(window.TableOrderCloud)'), 'APP_LOADED');
  return client;
}

try{
  server=createServer(async(req,res)=>{
    const path=new URL(req.url,'http://127.0.0.1').pathname;
    if(path==='/config.js')return respond(res,200,
      `window.TABLEORDER_SUPABASE={url:${JSON.stringify(origin)},publishableKey:'synthetic-public'};`,'application/javascript');
    if(path==='/client.js')return respond(res,200,clientSource,'application/javascript');
    if(path==='/login')return respond(res,200,
      '<!doctype html><meta charset="utf-8"><title>Session restart probe</title><script src="/config.js"></script><script src="/client.js"></script>','text/html');
    if(path==='/auth/v1/token'&&new URL(req.url,'http://127.0.0.1').searchParams.get('grant_type')==='password'){
      return respond(res,200,{access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,
        token_type:'bearer',user:{id:'synthetic-restart-user',email:'restart@example.invalid'}});
    }
    if(path==='/auth/v1/token')return respond(res,400,{code:'invalid_grant'});
    if(path==='/auth/v1/logout'){res.writeHead(204);return res.end()}
    if(path==='/auth/v1/user')return respond(res,200,{id:'synthetic-restart-user',email:'restart@example.invalid'});
    return respond(res,404,{message:'not found'});
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  await startChrome();
  tab=await newTab();
  const login=await tab.evaluate("TableOrderCloud.signInWithPassword('restart@example.invalid','synthetic-password').then(s=>s.user.id)");
  assert.equal(login,'synthetic-restart-user','SYNTHETIC_LOGIN');
  if(indexedDbProbe)await tab.evaluate(`(async()=>{
    const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('aveniq-restart-durability-probe',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('sessions');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
    const record=JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)}));
    await new Promise((resolve,reject)=>{const tx=db.transaction('sessions','readwrite',{durability:'strict'});
      tx.objectStore('sessions').put(record,'current');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
    db.close();return true;
  })()`);
  const sessionState=()=>tab.evaluate(`(async()=>{
    const record=JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)})||'null');
    const restored=await TableOrderCloud.getSession();
    let durableRecordPresent=false;
    if(${indexedDbProbe}){
      const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('aveniq-restart-durability-probe',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('sessions');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
      durableRecordPresent=await new Promise((resolve,reject)=>{const tx=db.transaction('sessions','readonly');
        const request=tx.objectStore('sessions').get('current');request.onsuccess=()=>resolve(Boolean(request.result?.access_token&&request.result?.refresh_token));request.onerror=()=>reject(request.error)});
      db.close();
    }
    return {recordPresent:Boolean(record?.access_token&&record?.refresh_token),
      epochMatches:Boolean(record&&record._auth_epoch===localStorage.getItem(${JSON.stringify(sessionKey+':epoch')})),
      actorMatches:restored?.user?.id==='synthetic-restart-user',...( ${indexedDbProbe} ? {durableRecordPresent} : {})};
  })()`);

  for(let cycle=1;cycle<=cyclesRequested;cycle++){
    const before=await sessionState();
    activeProbe={cycle,before,after:null,processExitObserved:false};
    if(indexedDbProbe)assert.equal(before.durableRecordPresent,true,'BEFORE_FORCED_RESTART_DURABLE_RECORD');
    else assert.deepEqual(before,{recordPresent:true,epochMatches:true,actorMatches:true},'BEFORE_FORCED_RESTART');
    const priorPort=await closeChromeForced();
    activeProbe.processExitObserved=true;
    await startChrome(priorPort);
    tab=await newTab();
    const after=await sessionState();
    activeProbe.after=after;
    if(indexedDbProbe)assert.equal(after.durableRecordPresent,true,'AFTER_FORCED_RESTART_DURABLE_RECORD');
    else assert.deepEqual(after,{recordPresent:true,epochMatches:true,actorMatches:true},'AFTER_FORCED_RESTART');
    safeCycles.push({cycle,processExitObserved:true,...after});
    if(cycle%10===0)console.log('PASS forced Chrome restart '+cycle);
  }
  await mkdir(output,{recursive:true});
  await writeFile(new URL(outputName,output),JSON.stringify({
    scope:'actual Chrome process termination and same-profile session restoration; synthetic loopback Auth, not GoTrue',
    source:baseline?'immutable P2-INV-07 supabase-client.js':'P2-INV-08 supabase-client.js',
    requestedCycles:cyclesRequested,completedCycles:safeCycles.length,failures:0,cycles:safeCycles,
    credentialPolicy:'no access tokens, refresh tokens, passwords, or Auth response bodies recorded'
  },null,2)+'\n');
  console.log('PASS forced Chrome restart cycles '+safeCycles.length);
}catch(error){
  const firstLine=String(error?.message||'').split(/\r?\n/,1)[0];
  const safeCheck=/^[A-Z][A-Z0-9_ -]{0,80}$/.test(firstLine)?firstLine:(error?.code==='ENOENT'?'REQUIRED_TOOL_UNAVAILABLE':'DETAIL_SUPPRESSED');
  await mkdir(output,{recursive:true});
  await writeFile(new URL(outputName,output),JSON.stringify({
    scope:'actual Chrome process termination and same-profile session restoration; synthetic loopback Auth, not GoTrue',
    source:baseline?'immutable P2-INV-07 supabase-client.js':'P2-INV-08 supabase-client.js',
    requestedCycles:cyclesRequested,completedCycles:safeCycles.length,failures:1,
    failure:{cycle:safeCycles.length+1,class:error?.name||'Error',check:safeCheck,state:activeProbe},
    cycles:safeCycles,credentialPolicy:'no access tokens, refresh tokens, passwords, or Auth response bodies recorded'
  },null,2)+'\n');
  process.exitCode=1;
  console.error('FAIL forced Chrome restart at cycle '+(safeCycles.length+1)+' check='+safeCheck);
}finally{
  if(chrome){try{await closeChromeForced()}catch{}}
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100}).catch(()=>{});
}
