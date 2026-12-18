// Disposable local HTTP acceptance harness. No external URLs, existing container
// names, production configuration, or service keys are accepted as input.
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { replayPaymentSummaryMigrations } from './payment-summary-migrations.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const tag = `aveniq-summary-http-${randomUUID().slice(0,8)}`;
const names = {db:`${tag}-db`,rest:`${tag}-rest`,network:tag};
const secret = randomBytes(32).toString('hex');
const uid = n => `b0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tenant = uid(100), foreign = uid(101), table = uid(200), otherTable=uid(201);
const uiOrders = {empty:uid(600),partial:uid(601),large:uid(602),pending:uid(603)};
const expires = Math.floor(Date.now()/1000)+4*3600;
const sign = (role,sub) => {
  const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const message=`${enc({alg:'HS256',typ:'JWT'})}.${enc({role,sub,aud:'authenticated',iat:Math.floor(Date.now()/1000)-30,exp:expires})}`;
  return `${message}.${createHmac('sha256',secret).update(message).digest('base64url')}`;
};
const users=['owner','manager','cashier','kitchen','outsider','suspended','revoked'].map((role,i)=>({id:uid(i+1),email:`${role}@summary.invalid`,role,token:sign('authenticated',uid(i+1))}));
const anon=sign('anon');
let server,frontendUrl,restUrl,cleaned=false,summaryMode='normal',losePayment=false,shutting=false;
const stalled=new Set(),events=[],checks=[];
const run=(cmd,args,input='')=>new Promise((res,rej)=>{const p=spawn(cmd,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.once('error',rej);p.once('close',code=>res({code,out,err}));p.stdin.on('error',()=>{});p.stdin.end(input);});
const docker=async args=>{const r=await run('docker',args);assert.equal(r.code,0,r.err);return r.out.trim();};
const sql=async source=>{const r=await run('docker',['exec','-e','PGPASSWORD=postgres','-i',names.db,'psql','-h','127.0.0.1','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],source);assert.equal(r.code,0,r.err);return r.out.trim();};
const pass=(name,evidence={})=>{checks.push({name,...evidence});console.log(`PASS ${name}`);};
const responseJson=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));};
async function cleanup(){if(cleaned)return;cleaned=true;for(const wake of stalled)wake();stalled.clear();if(server)await new Promise(r=>server.close(r));await run('docker',['rm','-f',names.rest,names.db]);await run('docker',['network','rm',names.network]);await rm(resolve(root,'artifacts/payment-summary/acceptance-browser-state.json'),{force:true});}
process.on('SIGINT',()=>cleanup().finally(()=>process.exit(0)));process.on('SIGTERM',()=>cleanup().finally(()=>process.exit(0)));
async function api(path,body,user=users[0],options={}){const start=performance.now();const r=await fetch(`${frontendUrl}/rest/v1/${path}`,{method:body===undefined?'GET':'POST',headers:{authorization:`Bearer ${user?.token||anon}`,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),...options});const text=await r.text();let data;try{data=JSON.parse(text);}catch{data=text;}return{status:r.status,data,ms:performance.now()-start,bytes:Buffer.byteLength(text)};}
const summarize=(ids,user=users[0],restaurantId=tenant,options)=>api('rpc/get_authoritative_order_payment_summaries',{p_restaurant_id:restaurantId,p_order_ids:ids},user,options);
const payment=(orderId,amount,key=randomUUID(),user=users[0])=>api('rpc/record_authoritative_payment',{p_restaurant_id:tenant,p_order_id:orderId,p_amount_cents:amount,p_method:'Card',p_reference:'local acceptance',p_note:'',p_idempotency_key:key},user);
const assertDenied=(r,match)=>{assert.ok(r.status>=400,JSON.stringify(r));assert.match(JSON.stringify(r.data),match);};
async function seedUI(){
  // Fixture reset is restricted to the four known synthetic UI orders.
  const ids=Object.values(uiOrders).map(x=>`'${x}'`).join(',');
  await sql(`delete from public.payment_operations where restaurant_id='${tenant}' and order_id in (${ids});
update public.orders set status='new',total=case when id='${uiOrders.large}' then 100 else 10 end,subtotal=case when id='${uiOrders.large}' then 100 else 10 end,paid_at=null,closed_at=null,payment_method=null where restaurant_id='${tenant}' and id in (${ids});
insert into public.payment_operations(restaurant_id,order_id,amount_cents,payment_method,idempotency_key,payload_fingerprint,recorded_by,result_snapshot) values('${tenant}','${uiOrders.partial}',400,'Card',gen_random_uuid(),repeat('a',64),'${uid(1)}','{}');
insert into public.payment_operations(restaurant_id,order_id,amount_cents,payment_method,idempotency_key,payload_fingerprint,recorded_by,result_snapshot) select '${tenant}','${uiOrders.large}',1,'Card',gen_random_uuid(),repeat('a',64),'${uid(1)}','{}' from generate_series(1,5001);`);
  summaryMode='normal';losePayment=false;for(const wake of stalled)wake();stalled.clear();
}
async function handle(req,res){
  const url=new URL(req.url,frontendUrl);const path=url.pathname;
  if(path==='/__fixture-reset.html'){res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});res.end('<!doctype html><title>Isolated Payment fixture reset</title>');return;}
  if(path==='/__acceptance'){
    if(req.method==='GET')return responseJson(res,200,{summaryMode,losePayment,stalled:stalled.size,events});
    let raw='';for await(const part of req)raw+=part;const body=JSON.parse(raw||'{}');
    if(body.action==='setSummaryMode'){assert.ok(['normal','error','stall','network'].includes(body.mode));summaryMode=body.mode;}
    else if(body.action==='releaseStall'){summaryMode='normal';for(const wake of stalled)wake();stalled.clear();}
    else if(body.action==='paymentResponseLostOnce')losePayment=true;
    else if(body.action==='resetUI'||body.action==='seedUI')await seedUI();
    else if(body.action==='advanceKitchen'){assert.ok(Object.values(uiOrders).includes(body.orderId));assert.ok(['new','preparing','ready','completed'].includes(body.status));await sql(`update public.orders set status='${body.status}',updated_at=clock_timestamp() where id='${body.orderId}' and restaurant_id='${tenant}';`);}
    else if(body.action==='shutdown'){shutting=true;setTimeout(()=>cleanup().finally(()=>process.exit(0)),50);}
    else throw new Error('unknown acceptance action');
    return responseJson(res,200,{ok:true,summaryMode});
  }
  if(path==='/supabase-config.js'){res.writeHead(200,{'content-type':'application/javascript','cache-control':'no-store'});return res.end(`window.TABLEORDER_SUPABASE=${JSON.stringify({url:frontendUrl,publishableKey:anon,restaurantSlug:'summary-acceptance'})};`);}
  // Fixture identity bootstrap only; actual RPC JWT verification/authorization is
  // performed by PostgREST/PostgreSQL, not by this identity response.
  if(path==='/auth/v1/user'){const token=req.headers.authorization?.replace(/^Bearer /,'');const u=users.find(x=>x.token===token);return responseJson(res,u?200:401,u?{id:u.id,email:u.email}:{message:'unknown local fixture session'});}
  if(path==='/auth/v1/logout')return responseJson(res,200,{});
  if(path.startsWith('/rest/v1/')){
    const isSummary=path.endsWith('/get_authoritative_order_payment_summaries');
    const event={path,method:req.method,at:new Date().toISOString(),mode:isSummary?summaryMode:undefined};events.push(event);if(events.length>3000)events.shift();
    if(isSummary&&summaryMode==='error')return responseJson(res,503,{code:'LOCAL_SUMMARY_FAILURE',message:'Injected local database gateway failure'});
    if(isSummary&&summaryMode==='network'){res.destroy();return;}
    if(isSummary&&summaryMode==='stall')await new Promise(resolveWait=>{const wake=()=>{stalled.delete(wake);resolveWait();};stalled.add(wake);req.once('aborted',wake);res.once('close',wake);});
    if(res.destroyed||shutting)return;
    let body; if(!['GET','HEAD'].includes(req.method)){const parts=[];for await(const part of req)parts.push(part);body=Buffer.concat(parts);}
    const headers={...req.headers};delete headers.host;delete headers.connection;delete headers['content-length'];
    const upstream=await fetch(`${restUrl}${path.slice('/rest/v1'.length)}${url.search}`,{method:req.method,headers,body});const data=Buffer.from(await upstream.arrayBuffer());event.status=upstream.status;event.bytes=data.length;
    if(path.endsWith('/record_authoritative_payment')&&losePayment&&upstream.ok){losePayment=false;event.responseLost=true;res.destroy();return;}
    res.writeHead(upstream.status,Object.fromEntries([...upstream.headers].filter(([k])=>!['connection','transfer-encoding','content-length','content-encoding'].includes(k))));return res.end(data);
  }
  const dist=resolve(root,'dist');let file=resolve(dist,'.'+decodeURIComponent(path));if(file!==dist&&!file.startsWith(dist+sep))return responseJson(res,400,{message:'invalid path'});
  try{const info=await readFile(file);res.writeHead(200,{'content-type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.json':'application/json','.webmanifest':'application/manifest+json'})[extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(info);}
  catch{res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});res.end(await readFile(resolve(dist,'index.html')));}
}
try{
  await docker(['network','create',names.network]);
  await docker(['run','--rm','-d','--name',names.db,'--network',names.network,'--network-alias','db','-e','POSTGRES_USER=supabase_admin','-e','POSTGRES_PASSWORD=postgres','-e','POSTGRES_DB=postgres','public.ecr.aws/supabase/postgres:15.8.1.085']);
  for(let i=0;i<90;i++){try{if(await sql("select to_regclass('auth.users') is not null")==='t')break;}catch{}if(i===89)throw new Error('disposable DB readiness timeout');await new Promise(r=>setTimeout(r,500));}
  // This cached 2024 database image bootstraps legacy auth.uid() (individual
  // claim GUC only). Modern PostgREST supplies request.jwt.claims JSON instead.
  // Reproduce Supabase's claim compatibility in this disposable framework
  // bootstrap. Identity still derives only from verified PostgREST JWT claims.
  await sql(`create or replace function auth.uid() returns uuid language sql stable as $$
select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid;
$$;`);
  const replay=await replayPaymentSummaryMigrations({root,sql});
  pass('canonical and required Staff compatibility migrations replayed',{migrations:replay.applied.length,canonical:replay.canonical,compatibility:replay.compatibility});
  await sql(`alter role authenticator password 'postgres';
insert into auth.users(id,email) values ${users.map(u=>`('${u.id}','${u.email}')`).join(',')};
insert into public.restaurants(id,name,slug,status,owner_user_id) values('${tenant}','Summary Acceptance','summary-acceptance','active','${uid(1)}'),('${foreign}','Foreign','summary-foreign','active','${uid(5)}');
insert into public.restaurant_staff(restaurant_id,user_id,role,display_name) values ${users.filter(u=>u.role!=='outsider').map(u=>`('${tenant}','${u.id}','${['suspended','revoked'].includes(u.role)?'cashier':u.role}','${u.role}')`).join(',')},('${foreign}','${uid(5)}','owner','Foreign owner');
update public.restaurant_staff set is_active=false where user_id='${uid(6)}';delete from public.restaurant_staff where user_id='${uid(7)}';
insert into public.tables(id,restaurant_id,table_name,local_id,name,table_token,table_number) values('${table}','${tenant}','Table 1','acceptance-table','Table 1','summary-acceptance-table',1),('${otherTable}','${foreign}','Foreign','foreign-table','Foreign','summary-foreign-table',1);
insert into public.orders(id,restaurant_id,table_id,total,subtotal,order_number) select ('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${tenant}','${table}',100,100,n from generate_series(300,310) n;
insert into public.orders(id,restaurant_id,table_id,total,subtotal,order_number) values('${uid(400)}','${foreign}','${otherTable}',100,100,400);
insert into public.orders(id,restaurant_id,table_id,total,subtotal,order_number,local_id) values ${Object.entries(uiOrders).map(([key,id],i)=>`('${id}','${tenant}','${table}',10,10,${600+i},'acceptance-${key}')`).join(',')};
insert into public.order_items(restaurant_id,order_id,item_name,name_snapshot,price,unit_price,base_price,quantity) values ${Object.entries(uiOrders).map(([key,id])=>`('${tenant}','${id}','Acceptance ${key}','Acceptance ${key}',${key==='large'?100:10},${key==='large'?100:10},${key==='large'?100:10},1)`).join(',')};`);
  await seedUI();
  await docker(['run','--rm','-d','--name',names.rest,'--network',names.network,'-p','127.0.0.1::3000','-e','PGRST_DB_URI=postgresql://authenticator:postgres@db:5432/postgres','-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_DB_MAX_ROWS=1000','-e',`PGRST_JWT_SECRET=${secret}`,'-e','PGRST_JWT_AUD=authenticated','public.ecr.aws/supabase/postgrest:v16.2']);
  const mapping=await docker(['port',names.rest,'3000/tcp']);restUrl=`http://${mapping.trim().split('\n')[0]}`;
  for(let i=0;i<60;i++){try{const r=await fetch(restUrl);if(r.status<500)break;}catch{}if(i===59)throw new Error('PostgREST readiness timeout');await new Promise(r=>setTimeout(r,500));}
  server=createServer((req,res)=>handle(req,res).catch(err=>{if(!res.destroyed)responseJson(res,500,{message:err.message});}));await new Promise(r=>server.listen(0,'127.0.0.1',r));frontendUrl=`http://127.0.0.1:${server.address().port}`;
  for(const user of users.slice(0,3)){const r=await summarize([uid(300)],user);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data[0].remaining_cents,10000);pass(`actual HTTP authorized ${user.role}`);}
  for(const user of users.slice(3)){assertDenied(await summarize([uid(300)],user),/FINANCIAL_READ_ACCESS_DENIED/);pass(`actual HTTP rejected ${user.role}`);}
  assertDenied(await summarize([uid(300)],null),/permission denied/);pass('anonymous HTTP denied');
  assertDenied(await summarize([uid(300),uid(400)]),/ORDER_RESTAURANT_MISMATCH/);assertDenied(await summarize([uid(400)],users[0],foreign),/FINANCIAL_READ_ACCESS_DENIED/);pass('cross-tenant order and membership requests denied');
  let r=await summarize([uid(300)]);assert.equal(r.data[0].operation_count,0);assert.equal(r.data[0].payment_status,'unpaid');pass('HTTP empty ledger');
  const key=randomUUID();r=await payment(uid(300),4000,key);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.remaining_cents,6000);
  r=await summarize([uid(300)]);assert.equal(r.data[0].paid_cents,4000);assert.equal(r.data[0].remaining_cents,6000);pass('HTTP partial payment authoritative balance');
  r=await payment(uid(300),4000,key);assert.equal(r.status,200);assert.equal(r.data.idempotent_replay,true);assert.equal((await summarize([uid(300)])).data[0].operation_count,1);pass('HTTP duplicate UUID preserves one operation');
  assertDenied(await payment(uid(300),6001),/PAYMENT_EXCEEDS_REMAINING_BALANCE/);pass('HTTP overpayment rejected');
  const concurrent=await Promise.all([payment(uid(301),6000),payment(uid(301),6000,randomUUID(),users[1])]);assert.equal(concurrent.filter(x=>x.status===200).length,1);assertDenied(concurrent.find(x=>x.status!==200),/PAYMENT_EXCEEDS_REMAINING_BALANCE/);pass('HTTP concurrent writers prevent overpayment');
  r=await payment(uid(300),2000);assert.equal(r.status,200);r=await payment(uid(300),4000);assert.equal(r.status,200);r=await summarize([uid(300)]);assert.equal(r.data[0].paid_cents,10000);assert.equal(r.data[0].remaining_cents,0);assert.equal(r.data[0].payment_status,'paid');assert.equal(r.data[0].operation_count,3);pass('HTTP split tenders preserve original total and settle');
  r=await summarize([uiOrders.large]);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data[0].operation_count,5001);assert.equal(r.data[0].paid_cents,5001);assert.equal(r.data[0].remaining_cents,4999);pass('HTTP 5001-operation summary escapes PostgREST 1000-row cap',{ms:r.ms,payloadBytes:r.bytes});
  const lostKey=randomUUID();losePayment=true;await assert.rejects(payment(uid(302),1000,lostKey));r=await payment(uid(302),1000,lostKey);assert.equal(r.status,200);assert.equal(r.data.idempotent_replay,true);assert.equal((await summarize([uid(302)])).data[0].operation_count,1);pass('HTTP committed payment response loss recovers same UUID');
  summaryMode='error';r=await summarize([uid(303)]);assert.equal(r.status,503);summaryMode='network';await assert.rejects(summarize([uid(303)]));pass('proxy-injected gateway and network failures observable');
  summaryMode='stall';let done=false;const pending=summarize([uid(303)]).then(x=>{done=true;return x;});await new Promise(r=>setTimeout(r,300));assert.equal(done,false);r=await api(`orders?id=eq.${uid(303)}&select=id,status`);assert.equal(r.status,200);summaryMode='normal';for(const wake of stalled)wake();stalled.clear();assert.equal((await pending).status,200);pass('stalled summary leaves operational HTTP reads available');
  summaryMode='stall';await assert.rejects(summarize([uid(303)],users[0],tenant,{signal:AbortSignal.timeout(100)}));summaryMode='normal';for(const wake of stalled)wake();stalled.clear();assert.equal((await summarize([uid(303)])).status,200);pass('HTTP caller timeout abort and recovery after stalled summary');
  await seedUI();
  await sql(`update public.orders set status='cancelled' where restaurant_id='${tenant}' and id in (${Array.from({length:11},(_,i)=>`'${uid(300+i)}'`).join(',')});`);
  const output=resolve(root,'artifacts/payment-summary');await mkdir(output,{recursive:true});
  await writeFile(resolve(output,'postgrest-results.json'),JSON.stringify({environment:'unique disposable PostgreSQL + actual PostgREST v16.2; synthetic signed JWTs; fixture-only /auth/v1/user bootstrap; cached image legacy auth.uid() test-framework repair adds verified claims JSON fallback; injected proxy transport failures',checks,events:events.filter(e=>e.path.startsWith('/rest/v1/rpc/'))},null,2)+'\n');
  await writeFile(resolve(output,'acceptance-browser-state.json'),JSON.stringify({frontendUrl,route:`${frontendUrl}/dashboard/summary-acceptance/frontdesk`,tenantId:tenant,tableId:table,tableLocalId:'acceptance-table',orderIds:uiOrders,session:{access_token:users[0].token,refresh_token:'synthetic-nonrenewing-payment-fixture',expires_at:expires,user:{id:users[0].id,email:users[0].email}},identityScope:'locally signed JWT; refresh field is nonrenewing synthetic fixture, not GoTrue',controlUrl:`${frontendUrl}/__acceptance`},null,2)+'\n');
  console.log(`READY ${frontendUrl} (${checks.length} actual HTTP checks passed)`);
  if(process.argv.includes('--hold'))await new Promise(()=>{});
}finally{await cleanup();}
