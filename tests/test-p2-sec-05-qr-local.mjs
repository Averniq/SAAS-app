// Independent QR-C01 acceptance: shipped app/adapter + disposable GoTrue/PostgREST/PG + Chrome.
// --baseline serves only immutable 7a142aa app/client and expects the original stale-price witness.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {verifyCommittedResponseLoss} from './customer-order-ack-loss.mjs';
import {runLocalGate,withLocalBrowserCredentials,withLocalGateDatabase,withLocalGateServerCredentials,cleanupLocalGate} from '../scripts/run-local-supabase-integration-gate.mjs';
const root=new URL('../',import.meta.url), baseline=process.argv.includes('--baseline');
const lostAck=process.argv.includes('--atlas-ack-loss');
const restartBrowser=process.argv.includes('--atlas-browser-restart');
assert.ok(!(baseline && lostAck), 'Use the current candidate for the interrupted acknowledgement exercise');
assert.ok(!restartBrowser || lostAck, 'Browser restart qualifies the committed acknowledgement case');
const output=lostAck
 ? pathToFileURL(await mkdtemp(join(tmpdir(),'aveniq-atlas-ack-receipt-'))+'/')
 : new URL('artifacts/p2-sec-05/qa-qr-'+(baseline?'baseline':'current')+'/',root);
let droppedOrder=null;
const checks=[], requests=[],stalledResponses=[];let abortedStalls=0;const delay=ms=>new Promise(r=>setTimeout(r,ms));
let db,chrome,profile,server,client,origin,mode='normal',faultOrder=null;
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
function sql(input){const r=spawnSync('docker',['exec','-e','PGPASSWORD=postgres','-i',db,'psql','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
function pass(label,data={}){checks.push({label,status:'PASS',...data});console.log('PASS '+label);}
async function connect(url){const ws=new WebSocket(url);await new Promise(r=>ws.addEventListener('open',r,{once:true}));let seq=0;const pending=new Map();ws.addEventListener('message',({data})=>{const e=JSON.parse(data),p=pending.get(e.id);if(p){pending.delete(e.id);clearTimeout(p.timer);e.error?p.reject(Error(e.error.message)):p.resolve(e.result)}});const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},45000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}))});const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert.ok(!r.exceptionDetails,r.exceptionDetails?.exception?.description||r.exceptionDetails?.text);return r.result.value};const wait=async(expression,label,limit=20000)=>{const start=Date.now();while(Date.now()-start<limit){if(await evaluate(expression))return;await delay(50)}throw Error('Browser wait '+label)};return {ws,send,evaluate,wait};}
try{
 await mkdir(output,{recursive:true});await runLocalGate();await withLocalGateDatabase(n=>{db=n});
 await withLocalGateServerCredentials(async({serverKey})=>withLocalBrowserCredentials(async({appUrl,ownerEmail,password,token})=>{
  assert.equal(new URL(appUrl).hostname,'127.0.0.1');
  const config=await(await fetch(appUrl+'/supabase-config.js')).text();const window={};const {default:vm}=await import('node:vm');vm.runInNewContext(config,{window});const key=window.TABLEORDER_SUPABASE.publishableKey;
  const api=async(path,body,user,method='POST',service=false)=>{const r=await fetch(appUrl+path,{method,headers:{apikey:service?serverKey:key,...(user?{authorization:'Bearer '+user}:{}),'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
  const tenant=sql("select id from public.restaurants where slug='sake-street'");
  const table=sql(`select table_id from public.public_order_tokens where token_hash=encode(extensions.digest(${q(token)},'sha256'),'hex')`);
  const managerEmail='qa-manager@local.integration';const created=await api('/auth/v1/admin/users',{email:managerEmail,password,email_confirm:true},serverKey,'POST',true);assert.equal(created.status,200);const managerId=created.data.id;
  sql(`insert into public.restaurant_staff(restaurant_id,user_id,role) values(${q(tenant)},${q(managerId)},'manager')`);
  const login=await api('/auth/v1/token?grant_type=password',{email:managerEmail,password});assert.equal(login.status,200);const manager=login.data.access_token;
  const item=sql(`select id from public.menu_items where restaurant_id=${q(tenant)} and is_active and is_available and not sold_out order by id limit 1`);
  const options=price=>[{id:'qa-extra',name:'Extra',choices:[{id:'qa-choice',name:'QA topping',price}]}];
  const reprice=async(base,extra)=>{const r=await api('/rest/v1/menu_items?id=eq.'+item,{price:base,option_config:options(extra)},manager,'PATCH');assert.equal(r.status,200);assert.equal(Number(r.data[0].price),base)};
  await reprice(10,2);pass('authorized Manager sets initial base and option prices through real PostgREST');
  let appSource,clientSource;if(baseline){appSource=execFileSync('git',['show','7a142aa:app.js'],{encoding:'utf8',windowsHide:true});clientSource=execFileSync('git',['show','7a142aa:supabase-client.js'],{encoding:'utf8',windowsHide:true});}
  server=createServer(async(req,res)=>{try{
   const path=new URL(req.url,'http://127.0.0.1').pathname;
   if(path==='/supabase-config.js'){res.writeHead(200,{'content-type':'application/javascript','cache-control':'no-store'});res.end(config.replaceAll(appUrl,origin));return}
   if(baseline&&['/app.js','/supabase-client.js'].includes(path)){res.writeHead(200,{'content-type':'application/javascript','cache-control':'no-store'});res.end(path==='/app.js'?appSource:clientSource);return}
   let body;if(!['GET','HEAD'].includes(req.method)){const chunks=[];for await(const c of req)chunks.push(c);body=Buffer.concat(chunks)}
   if(path.endsWith('/submit_public_qr_order')&&body){const b=JSON.parse(body);requests.push({items:b.p_items,note:b.p_note,customerName:b.p_customer_name,key:b.p_idempotency_key})}
   if((path.endsWith('/get_public_qr_order_status')||path.endsWith('/get_public_qr_receipt'))&&mode!=='normal'){
    const b=JSON.parse(body);if(!faultOrder||b.p_order_id===faultOrder){if(mode==='fail'){res.writeHead(503,{'content-type':'application/json'});res.end('{"message":"controlled QA snapshot unavailable"}');return}if(mode==='stall'){stalledResponses.push({res,orderId:b.p_order_id});res.on('close',()=>{abortedStalls++});res.writeHead(200,{'content-type':'application/json'});res.write(' ');return}}
   }
   const upstream=await fetch(appUrl+req.url,{method:req.method,headers:req.headers,body,redirect:'manual'});
   if(lostAck && !droppedOrder && path.endsWith('/submit_public_qr_order') && upstream.ok){
    const accepted=await upstream.json();
    assert.match(accepted.id,/^[0-9a-f-]{36}$/);
    droppedOrder=accepted.id;
    res.writeHead(200,{'content-type':'application/json','content-length':'100','cache-control':'no-store'});
    res.write('{',()=>res.destroy());
    return;
   }
   const headers=Object.fromEntries([...upstream.headers].filter(([k])=>!['connection','transfer-encoding','content-length'].includes(k)));headers['cache-control']='no-store';res.writeHead(upstream.status,headers);res.end(Buffer.from(await upstream.arrayBuffer()));
  }catch{if(!res.headersSent)res.writeHead(502);res.end('{}')}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
  profile=await mkdtemp(join(tmpdir(),'aveniq-qr-qa-'));
  const pageUrl=origin+'/order/'+token;
  async function startBrowser(restore) {
   chrome=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check',
     '--disable-background-networking','--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
     restore?'--restore-last-session':pageUrl],{stdio:'ignore',windowsHide:true});
   const deadline=Date.now()+20000;
   while(Date.now()<deadline){
    let target;
    try {
     const port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];
     const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(1000)})).json();
     target=targets.find(entry=>entry.type==='page'&&entry.url===pageUrl);
    } catch { /* The new debugger or restored tab is not yet available. */ }
    if(target?.webSocketDebuggerUrl)return connect(target.webSocketDebuggerUrl);
    await delay(100);
   }
   throw new Error(restore?'Restored Chrome tab unavailable':'Chrome debugging endpoint unavailable');
  }
  client=await startBrowser(false);
  await client.wait(`typeof allMenuItems==='function'&&allMenuItems().some(x=>x.cloudId===${JSON.stringify(item)})&&restaurant().cloudId`, 'real customer catalogue');
  if(lostAck){
   const restart=restartBrowser?async previous=>{
    const exited=once(chrome,'exit',{signal:AbortSignal.timeout(10000)});
    previous.send('Browser.close').catch(()=>{});
    await exited;
    previous.ws.close();
    client=await startBrowser(true);
    return client;
   }:undefined;
   await verifyCommittedResponseLoss({client,requests,sql,tenant,droppedOrder:()=>droppedOrder,restart});
   pass('actual browser '+(restartBrowser?'restart with restored tab':'reload')+' and same-key replay recover a truncated committed PostgreSQL response with exactly one order and one operation');
   return;
  }
  await client.evaluate('window.clearInterval(customerStatusTimer)');
  const draft=await client.evaluate(`(()=>{const i=allMenuItems().find(x=>x.cloudId===${JSON.stringify(item)});state.cart=[{id:'qa-line',itemId:i.id,quantity:2,options:[{groupId:'qa-extra',groupName:'Extra',choiceId:'qa-choice',choiceName:'QA topping',price:2}]}];document.getElementById('orderNote').value='QA repricing';renderCart();persistPublicOrderDraft();return {total:cartTotal(),display:document.getElementById('cartTotal').textContent}})()`);
  assert.equal(draft.total,24);await reprice(15,3);pass('open browser cart remains24 while Manager reprices base and option to authoritative36',draft);
  await client.evaluate('submitOrder()');await client.wait('state.orders.some(x=>x.cloudId)','accepted customer order');
  const snap=()=>client.evaluate(`(()=>{const o=state.orders.find(x=>x.cloudId);return {id:o.cloudId,key:o.idempotencyKey,total:orderTotal(o),pending:o.customerAmountsPending||false,items:o.items,confirmation:document.getElementById('orderConfirmation').textContent,tracking:document.getElementById('customerOrderStatus').textContent}})()`);
  const first=await snap();const stored=JSON.parse(sql(`select json_build_object('total',total,'tax',tax,'subtotal',subtotal,'items',(select json_agg(json_build_object('unit',unit_price,'base',base_price,'options',options)) from public.order_items where order_id=${q(first.id)})) from public.orders where id=${q(first.id)}`));assert.equal(Number(stored.total),36);assert.equal(Number(stored.items[0].unit),18);assert.equal(Number(stored.items[0].options[0].price),3);
  if(baseline){assert.equal(first.total,24);await client.evaluate('syncCustomerOrderStatuses()');assert.equal((await snap()).total,24);await client.send('Page.reload',{ignoreCache:true});await client.wait(`typeof state!=='undefined'&&state.orders.some(x=>x.cloudId===${JSON.stringify(first.id)})`,'restored baseline');assert.equal((await snap()).total,24);pass('BASELINE RED witness: database36 but shipped confirmation/poll/reload24',{acceptedTotal:36,displayTotal:24});return;}
  assert.equal(first.total,36);assert.equal(first.pending,false);assert.match(first.confirmation,/36\.00/);assert.match(first.tracking,/36\.00/);pass('confirmation and tracking show accepted36 with canonical option snapshot',{acceptedTotal:36,displayTotal:first.total,tax:stored.tax,subtotal:stored.subtotal});
  await reprice(19,5);const original=requests[0];const replay=await api('/rest/v1/rpc/submit_public_qr_order',{p_token:token,p_items:original.items,p_note:original.note,p_customer_name:original.customerName,p_idempotency_key:original.key});assert.equal(replay.status,200);assert.equal(replay.data.id,first.id);assert.equal(replay.data.idempotent_replay,true);assert.equal(sql(`select count(*) from public.public_qr_order_operations where order_id=${q(first.id)}`),'1');await client.evaluate('syncCustomerOrderStatuses()');assert.equal((await snap()).total,36);pass('replay after further catalogue repricing preserves original accepted order and total');
  const foreign=randomUUID(),foreignTable=randomUUID(),foreignToken=randomUUID();sql(`insert into public.restaurants(id,name,slug,status) values(${q(foreign)},'QA foreign',${q('qa-'+foreign)},'active');insert into public.tables(id,restaurant_id,table_number,table_name,local_id,name,table_token) values(${q(foreignTable)},${q(foreign)},1,'Foreign','qa-foreign','Foreign',${q(randomUUID())});insert into public.public_order_tokens(restaurant_id,table_id,token_hash,created_by) values(${q(foreign)},${q(foreignTable)},encode(extensions.digest(${q(foreignToken)},'sha256'),'hex'),${q(managerId)});`);
  for(const t of [foreignToken,randomUUID()]){const denied=await api('/rest/v1/rpc/get_public_qr_order_status',{p_token:t,p_order_id:first.id});assert.ok(denied.status>=400);assert.ok(!denied.data.items)}pass('cross-tenant token and invalid-token snapshot reads fail closed');
  // An acknowledged order must survive missing postcommit snapshot without showing its old quote.
  mode='fail';await client.evaluate(`(()=>{const i=allMenuItems().find(x=>x.cloudId===${JSON.stringify(item)});state.cart=[{id:'qa-second',itemId:i.id,quantity:1,options:[{groupId:'qa-extra',groupName:'Extra',choiceId:'qa-choice',choiceName:'QA topping',price:2}]}];renderCart()})()`);await client.evaluate('submitOrder()');const second=await snap();faultOrder=second.id;assert.notEqual(second.id,first.id);assert.equal(second.pending,true);assert.match(second.confirmation,/Amount updating/);assert.ok(!second.confirmation.includes('$12.00'));pass('postcommit snapshot503 retains acknowledged order but hides stale quote');
  await client.wait('!customerStatusBusy','postsubmit background poll settled',15000);mode='stall';const beforeStall=await snap(),started=Date.now();await client.evaluate('syncCustomerOrderStatuses()');const elapsedMs=Date.now()-started;assert.ok(elapsedMs>=14500&&elapsedMs<=18000,'product15000ms deadline plus <=3000ms browser/IPC scheduling allowance: '+elapsedMs);assert.equal(await client.evaluate('customerStatusBusy'),false);assert.match((await snap()).confirmation,/Amount updating/);await delay(150);assert.ok(abortedStalls>=1,'Chrome abort closes stalled body');for(const {res,orderId} of stalledResponses){res.end(JSON.stringify({id:orderId,status:'paid',items:[{menu_item_id:item,name:'Late wrong snapshot',quantity:1,base_price:999,unit_price:999,options:[]}]}))}await delay(150);assert.equal((await snap()).total,beforeStall.total,'late timed-out body cannot publish amount');assert.equal((await snap()).pending,true);pass('stalled real response BODY times out, aborts, releases busy guard and ignores late completion',{configuredDeadlineMs:15000,schedulingAllowanceMs:3000,elapsedMs,abortedStalls});
  mode='fail';await client.send('Page.reload',{ignoreCache:true});await client.wait(`typeof state!=='undefined'&&state.orders.some(x=>x.cloudId===${JSON.stringify(second.id)})`,'reload retains accepted pending order');await client.wait(`document.getElementById('customerOrderStatus').textContent.includes('Amount updating')`,'reload hides unreconciled amount');pass('reload under snapshot failure retains order identity with unavailable amount');
  mode='normal';await client.evaluate('window.clearInterval(customerStatusTimer)');await client.wait('!customerStatusBusy','reload poll settled',15000);await client.evaluate('syncCustomerOrderStatuses()');assert.equal((await snap()).total,24);assert.equal((await snap()).pending,false);assert.match((await snap()).tracking,/24\.00/);assert.equal(Number(sql(`select total from public.orders where id=${q(second.id)}`)),24);pass('reconnect reconciles accepted24 from current canonical snapshots after reload');
  await client.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await client.evaluate('renderCustomerOrderStatus();renderOrderConfirmation()');const image=await client.send('Page.captureScreenshot',{format:'png'});await writeFile(new URL('customer-reconciled-390.png',output),Buffer.from(image.data,'base64'));
  await writeFile(new URL('snapshots.json',output),JSON.stringify({first,accepted:stored,secondAfterRecovery:await snap()},null,2));
 }));
}catch(error){await mkdir(output,{recursive:true});await writeFile(new URL('failure.txt',output),String(error.stack));throw error}
finally{await mkdir(output,{recursive:true});await writeFile(new URL('results.json',output),JSON.stringify({baseline,scope:'actual disposable GoTrue/PostgREST/PG and shipped Chrome app; controlled loopback snapshot faults',checks},null,2));client?.ws.close();if(chrome)chrome.kill();if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}await cleanupLocalGate();if(profile){await delay(300);await rm(profile,{recursive:true,force:true}).catch(()=>{})}}
