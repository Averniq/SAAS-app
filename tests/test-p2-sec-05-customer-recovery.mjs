import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const app=readFileSync('app.js','utf8'),client=readFileSync('supabase-client.js','utf8');
const extract=name=>{const start=app.search(new RegExp(`^(?:async )?function ${name}\\(`,'m'));return start<0?'':app.slice(start,app.indexOf('\n}',start)+2)};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const reply=data=>new Response(JSON.stringify(data));
const authoritative={id:'healthy',order_number:7,status:'ready',items:[{menu_item_id:'menu-a',name:'Ramen',quantity:2,base_price:15,unit_price:15,options:[]}]};
function tracking(handler){const orders=[{id:'a',cloudId:'missing',status:'New',customerTracked:true},{id:'b',cloudId:'healthy',status:'New',customerTracked:true,items:[{price:10,quantity:2}],total:20}];const c=vm.createContext({state:{orders},customerStatusBusy:false,document:{hidden:false},activeView:'customer',staffUser:null,selectedTableId:'table-a',lockedTableToken:'token-a',qrSessionGeneration:1,trackedCustomerOrders:()=>orders,currentTable:()=>({token:'token-a'}),customerStatusError:'',window:{TableOrderCloud:{loadCustomerOrderStatus:handler}},persistPublicOrderTracking(){},saveState(){},renderCustomerOrderStatus(){},renderOrderConfirmation(){},renderCart(){},orderLineTotal:o=>o.items.reduce((n,i)=>n+i.price*i.quantity,0)});vm.runInContext(['reconcileCustomerOrder','customerOrderAmount','orderTotal','syncCustomerOrderStatuses'].map(extract).join('\n'),c);return {c,orders}}
function transport(fetch){const key='aveniq-owner-session',storage=new Map([[key,JSON.stringify({access_token:'staff',refresh_token:'refresh',expires_at:Date.now()/1000+3600,user:{id:'one'}})]]);const timers=[];const window={TABLEORDER_SUPABASE:{url:'http://127.0.0.1:1',publishableKey:'public'},location:{pathname:'/order/token-a',search:''},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},addEventListener(){}};vm.runInNewContext(client,{window,fetch,URLSearchParams,URL,AbortController,AbortSignal,setTimeout:(fn,ms)=>{const t=setTimeout(fn,Math.min(ms,15));timers.push(t);return t},clearTimeout,console});return {api:window.TableOrderCloud,storage,timers}}

test('REC-04 rejected order does not suppress healthy status and repriced items',async()=>{const f=tracking(async id=>{if(id==='missing')throw Error('unavailable');return authoritative});await f.c.syncCustomerOrderStatuses();assert.equal(f.orders[1].status,'Ready');assert.equal(f.c.orderTotal(f.orders[1]),30);assert.match(f.c.customerStatusError,/unavailable/)});
for(const path of ['rpc/get_public_qr_order_status','orders?select=*'])for(const body of [false,true])test(`REC-05 bounds ${path} stalled ${body?'body':'headers'}, retains session and recovers`,async()=>{let online=false;const late=deferred();const f=transport(async()=>online?reply([]):body?{ok:true,text:()=>late.promise}:late.promise);const first=f.api.request(path,{accessToken:'staff'}).then(()=> 'resolved',e=>e);const result=await Promise.race([first,new Promise(r=>setTimeout(()=>r('STALLED'),100))]);assert.notEqual(result,'STALLED');assert.ok(result instanceof Error || result?.message);assert.ok(f.storage.has('aveniq-owner-session'));online=true;assert.equal(JSON.stringify(await f.api.request(path,{accessToken:'staff'})),'[]');late.resolve(body?'[]':reply([{late:true}]));});
test('QR-C01 submit adapter retrieves authoritative snapshot without changing original UUID',async()=>{const calls=[];const f=transport(async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return reply(url.endsWith('submit_public_qr_order')?{id:'healthy',order_number:7}:authoritative)});const result=await f.api.submitOrder({idempotencyKey:'10000000-1000-4000-8000-100000000001',items:[{menuItemCloudId:'menu-a',price:10,quantity:2}]});assert.deepEqual(JSON.parse(JSON.stringify(result.snapshot)),authoritative);assert.equal(calls[0].body.p_idempotency_key,'10000000-1000-4000-8000-100000000001');});
test('QR-C01 failed snapshot read preserves acknowledged submission with pending amounts',async()=>{const f=transport(async url=>{if(url.endsWith('submit_public_qr_order'))return reply({id:'healthy',order_number:7});throw Error('offline')});const result=await f.api.submitOrder({idempotencyKey:'10000000-1000-4000-8000-100000000001',items:[]});assert.equal(result.id,'healthy');assert.equal(result.snapshot,null)});
test('REC-05 delayed tracking cannot publish into switched customer context',async()=>{const d=deferred(),f=tracking(()=>d.promise);const p=f.c.syncCustomerOrderStatuses();f.c.selectedTableId='table-b';d.resolve(authoritative);await p;assert.equal(f.orders[1].status,'New')});

test('REC-04 healthy result publishes while a sibling is still pending',async()=>{
  const d=deferred(),f=tracking(id=>id==='missing'?d.promise:Promise.resolve(authoritative));
  const p=f.c.syncCustomerOrderStatuses();for(let i=0;i<12;i++)await Promise.resolve();
  assert.equal(f.orders[1].status,'Ready');assert.equal(f.c.customerStatusBusy,true);
  d.resolve({...authoritative,id:'missing'});await p;
});
test('REC-05 actual bounded adapter releases tracking guard and late response cannot overwrite recovery',async()=>{
  const late=deferred();let online=false;
  const f=transport(async(_url,options)=>online?reply({...authoritative,id:JSON.parse(options.body).p_order_id}):late.promise);
  const tracked=tracking(f.api.loadCustomerOrderStatus);
  await tracked.c.syncCustomerOrderStatuses();assert.equal(tracked.c.customerStatusBusy,false);
  assert.match(tracked.c.customerStatusError,/timed out/);
  online=true;await tracked.c.syncCustomerOrderStatuses();assert.equal(tracked.orders[1].status,'Ready');
  late.resolve(reply({...authoritative,status:'new'}));for(let i=0;i<12;i++)await Promise.resolve();
  assert.equal(tracked.orders[1].status,'Ready');
});
test('QR-C01 rejects null prices and mismatched snapshots, preserving unavailable amounts',()=>{
  const f=tracking(async()=>null),order=f.orders[1];order.customerAmountsPending=true;
  for(const status of [null,{...authoritative,id:'other'},{...authoritative,items:[null]},{...authoritative,items:[{unit_price:null,quantity:2}]}]){
    assert.equal(f.c.reconcileCustomerOrder(order,status),false);assert.equal(order.customerAmountsPending,true);
  }
});
test('QR-C01 pending amount never formats the saved quote',()=>{
  const f=tracking(async()=>null);f.c.money=value=>'$'+value;
  assert.equal(f.c.customerOrderAmount({...f.orders[1],customerAmountsPending:true}),'Amount updating…');
});
