// Real disposable PostgreSQL/PostgREST only. No configurable external endpoint.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID,createHmac,createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {replayPaymentSummaryMigrations} from '../scripts/payment-summary-migrations.mjs';
const root=new URL('../',import.meta.url), baseline=process.argv.includes('--baseline');
const version=process.argv.includes('--pg17')?'17':'15';
const tag='aveniq-sec05-cancel-'+randomUUID().slice(0,8), db=tag+'-db',rest=tag+'-rest';
const image=version==='17'?'public.ecr.aws/supabase/postgres:17.6.1.167':'public.ecr.aws/supabase/postgres:15.8.1.085';
const uid=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tenant=uid(100),foreign=uid(101),table=uid(200),secret=randomBytes(32).toString('hex');
const run=(cmd,args,input='')=>new Promise((resolve,reject)=>{const p=spawn(cmd,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);p.on('close',code=>resolve({code,out,err}));p.stdin.on('error',()=>{});p.stdin.end(input);});
const docker=async args=>{const r=await run('docker',args);assert.equal(r.code,0,r.err);return r.out.trim();};
const raw=s=>run('docker',['exec','-e','PGPASSWORD=postgres','-i',db,'psql','-h','127.0.0.1','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],s);
const sql=async s=>{const r=await raw(s);assert.equal(r.code,0,r.err);return r.out.trim();};
const as=(n,s)=>`set role authenticated;select set_config('request.jwt.claims','{"role":"authenticated","sub":"${uid(n)}"}',false);select set_config('request.jwt.claim.sub','${uid(n)}',false);${s}`;
const call=(n,reason,restaurant=tenant,action='Cancelled')=>`select public.update_restaurant_order_status('${restaurant}','${uid(n)}','${action}'${reason===undefined?'':",'"+reason.replaceAll("'","''")+"'"});`;
const checks=[];const pass=name=>{checks.push(name);console.log('PASS '+name);};
const denied=async(s,re)=>{const r=await raw(s);assert.notEqual(r.code,0);assert.match(r.err,re);};
const token=(role,n)=>{const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const m=b({alg:'HS256',typ:'JWT'})+'.'+b({role,sub:n?uid(n):undefined,exp:Math.floor(Date.now()/1000)+3600});return m+'.'+createHmac('sha256',secret).update(m).digest('base64url');};
let url;
const api=async(path,n,body,method=body===undefined?'GET':'POST')=>{const r=await fetch(url+'/'+path,{method,headers:{authorization:'Bearer '+token(n?'authenticated':'anon',n),'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
const cancel=(id,n=1,reason='Customer requested correction',restaurant=tenant)=>api('rpc/update_restaurant_order_status',n,{p_restaurant_id:restaurant,p_order_id:uid(id),p_action:'Cancelled',...(reason===undefined?{}:{p_cancellation_reason:reason})});
const denyHttp=(r,re)=>{assert.ok(r.status>=400,JSON.stringify(r));assert.match(JSON.stringify(r.body),re);};
try{
 await docker(['network','create',tag]);await docker(['run','--rm','-d','--name',db,'--network',tag,'--network-alias','db','-e','POSTGRES_USER=supabase_admin','-e','POSTGRES_PASSWORD=postgres','-e','POSTGRES_DB=postgres',image]);
 for(let i=0;i<90;i++){const r=await raw("select to_regclass('auth.users') is not null");if(r.code===0&&r.out.trim()==='t')break;if(i===89)throw Error('database readiness timeout');await new Promise(r=>setTimeout(r,500));}
 await sql(`create or replace function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;`);
 let migrations;
 if(baseline){
  const inventory=JSON.parse(await readFile(new URL('supabase/p2-int-04-test-inventory.json',root),'utf8'));
  for(const [directory,entries] of [['migrations',inventory.canonicalChain],['kitchen-print-candidates',inventory.printingCandidates]])for(const entry of entries){
   const source=await readFile(new URL(`supabase/${directory}/${entry.filename}`,root),'utf8');
   assert.equal(createHash('sha256').update(source.replace(/\r\n/g,'\n')).digest('hex'),entry.sha256);await sql(source);
  }
  migrations={canonical:inventory.canonicalChain.map(x=>x.filename),printing:inventory.printingCandidates.map(x=>x.filename)};
 }else migrations=await replayPaymentSummaryMigrations({root,sql,includePrinting:true});
 await sql(`alter role authenticator password 'postgres';insert into auth.users(id,email) select ('c0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'cancel-'||n||'@example.invalid' from generate_series(1,8)n;
 insert into public.restaurants(id,name,slug)values('${tenant}','Cancellation fixture','cancel-fixture'),('${foreign}','Other','cancel-foreign');
 insert into public.restaurant_staff(restaurant_id,user_id,role)values${['owner','manager','staff','kitchen','cashier'].map((r,i)=>`('${tenant}','${uid(i+1)}','${r}')`).join(',')},('${foreign}','${uid(6)}','owner'),('${tenant}','${uid(7)}','manager');
 update public.restaurant_staff set is_active=false where user_id='${uid(7)}';
 insert into public.tables(id,restaurant_id,table_name,local_id,name,table_token)values('${table}','${tenant}','Test','test','Test','cancel-test');
 insert into public.orders(id,restaurant_id,table_id,total,subtotal)select ('c0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${tenant}','${table}',100,100 from generate_series(300,329)n;`);
 if(baseline){await sql(as(1,call(300)));assert.equal(await sql(`select status||':'||(closed_at is not null)::text from public.orders where id='${uid(300)}'`),'cancelled:true');assert.equal(await sql("select to_regclass('public.order_cancellation_audit') is null"),'t');pass('BASELINE DEFECT: reasonless cancellation succeeds with no actor/reason audit');}
 else{
  await denied(as(1,call(300)),/CANCELLATION_REASON_REQUIRED/);await denied(as(1,call(300,'   ')),/CANCELLATION_REASON_REQUIRED/);await denied(as(1,call(300,'x'.repeat(501))),/INVALID_CANCELLATION_REASON/);pass('missing/blank/overlength reason rejected atomically');
  for(const n of [3,4,5,6,7,8])await denied(as(n,call(300,'Reason')),/CANCELLATION_ROLE_REQUIRED|RESTAURANT_ACCESS_DENIED/);
  await denied(`set role anon;${call(300,'Reason')}`,/permission denied/);await denied(`set role authenticated;${call(300,'Reason')}`,/AUTH_REQUIRED/);
  await denied(as(1,call(300,'Reason',foreign)),/RESTAURANT_ACCESS_DENIED/);pass('staff/kitchen/cashier/suspended/nonmember/anonymous/foreign tenant denied');
  await sql(as(1,call(300,'  Incorrect item  ')));await sql(as(2,call(301,'Duplicate order')));
  const audit=JSON.parse(await sql(`select json_agg(a) from public.order_cancellation_audit a where order_id='${uid(300)}'`));assert.equal(audit.length,1);assert.equal(audit[0].actor_user_id,uid(1));assert.equal(audit[0].reason,'Incorrect item');assert.equal(audit[0].prior_status,'new');assert.equal(audit[0].new_status,'cancelled');assert.ok(audit[0].created_at);assert.equal(await sql(`select (a.created_at=o.closed_at)::text from public.order_cancellation_audit a join public.orders o on o.id=a.order_id where o.id='${uid(300)}'`),'true');pass('Owner/Manager audit actor/server time/normalized reason and before/after recorded');
  await denied(as(1,call(300,'Changed reason')),/INVALID_KITCHEN_TRANSITION/);assert.equal(await sql(`select count(*) from public.order_cancellation_audit where order_id='${uid(300)}'`),'1');
  const races=await Promise.all([raw(as(1,call(302,'Owner reason'))),raw(as(2,call(302,'Manager reason')))]);assert.equal(races.filter(x=>x.code===0).length,1);assert.match(races.find(x=>x.code!==0).err,/INVALID_KITCHEN_TRANSITION/);assert.equal(await sql(`select count(*) from public.order_cancellation_audit where order_id='${uid(302)}'`),'1');pass('repeated/concurrent requests produce exactly one retained event');
  await denied(as(1,`update public.orders set status='cancelled' where id='${uid(303)}';`),/permission denied/);
  for(const statement of [`insert into public.order_cancellation_audit(restaurant_id,order_id,actor_user_id,reason,prior_status)values('${tenant}','${uid(303)}','${uid(2)}','forged','new')`,`update public.order_cancellation_audit set reason='changed'`,`delete from public.order_cancellation_audit`,`truncate public.order_cancellation_audit`])await denied(as(1,statement),/permission denied/);
  await denied(`update public.order_cancellation_audit set reason='admin rewrite'`,/CANCELLATION_AUDIT_IMMUTABLE/);await denied(`delete from public.order_cancellation_audit`,/CANCELLATION_AUDIT_IMMUTABLE/);await denied(`truncate public.order_cancellation_audit`,/CANCELLATION_AUDIT_IMMUTABLE/);pass('direct order mutation/forged audit blocked; privileged audit update/delete/truncate rejected');
  await sql(as(1,`select public.record_authoritative_payment('${tenant}','${uid(304)}',10000,'Card','','','${randomUUID()}');`));await denied(as(1,call(304,'Paid cancellation')),/PAID_ORDER_CANNOT_BE_CANCELLED/);
  await sql(as(1,`select public.record_authoritative_payment('${tenant}','${uid(305)}',1000,'Card','','','${randomUUID()}');`));const ledger=await sql(`select row_to_json(p) from public.payment_operations p where order_id='${uid(305)}'`);await sql(as(1,call(305,'Partial correction')));assert.equal(await sql(`select row_to_json(p) from public.payment_operations p where order_id='${uid(305)}'`),ledger);pass('paid order rejected; accepted partial-payment cancellation retains immutable ledger bytes');
  for(const action of ['Preparing','Ready','Served'])await sql(as(4,call(306,undefined,tenant,action)));assert.equal(await sql(`select status from public.orders where id='${uid(306)}'`),'completed');await denied(as(1,call(306,'Closed')),/INVALID_KITCHEN_TRANSITION/);await sql(as(4,call(307,undefined,tenant,'Preparing')));await sql(as(2,call(307,'Preparing correction')));pass('unchanged Kitchen progression and cancellation transition boundaries');
  await sql(`create function public.sec05_fail_audit() returns trigger language plpgsql as $$begin raise exception 'TEST_AUDIT_FAILURE';end$$;create trigger sec05_fail_audit before insert on public.order_cancellation_audit for each row execute function public.sec05_fail_audit();`);await denied(as(1,call(308,'Atomic failure')),/TEST_AUDIT_FAILURE/);assert.equal(await sql(`select status||':'||(closed_at is null)::text from public.orders where id='${uid(308)}'`),'new:true');await sql(`drop trigger sec05_fail_audit on public.order_cancellation_audit;drop function public.sec05_fail_audit();`);pass('audit failure rolls back status/closed timestamp atomically');
  // Existing queued/claimed/dispatched tickets are retained immutable snapshots.
  for(const [i,state] of ['queued','leased','dispatching','transmitted'].entries()){
   await sql(`insert into public.kitchen_printers(id,restaurant_id,name)values('${uid(700+i)}','${tenant}','Printer ${i}');insert into public.kitchen_print_jobs(restaurant_id,order_id,printer_id,kind,dispatch_key,snapshot,state)values('${tenant}','${uid(320+i)}','${uid(700+i)}','automatic','cancel-policy-${i}','{"orderNumber":320,"items":[{"name":"Existing ticket"}]}','${state}')`);
   const before=await sql(`select row_to_json(j) from public.kitchen_print_jobs j where order_id='${uid(320+i)}'`);
   await sql(as(1,call(320+i,'Correction after print queue')));
   assert.equal(await sql(`select row_to_json(j) from public.kitchen_print_jobs j where order_id='${uid(320+i)}'`),before);
  }
  pass('cancellation retains queued/leased/dispatching/transmitted ticket states and immutable snapshots');
  await docker(['run','--rm','-d','--name',rest,'--network',tag,'-p','127.0.0.1::3000','-e','PGRST_DB_URI=postgres://authenticator:postgres@db:5432/postgres','-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e',`PGRST_JWT_SECRET=${secret}`,'public.ecr.aws/supabase/postgrest:v16.1']);const port=(await docker(['port',rest,'3000/tcp'])).split(':').at(-1);url='http://127.0.0.1:'+port;
  for(let i=0;i<80;i++){try{if((await fetch(url)).ok)break;}catch{}if(i===79)throw Error('PostgREST readiness timeout');await new Promise(r=>setTimeout(r,250));}
  assert.equal((await cancel(310)).status,200);denyHttp(await api('rpc/update_restaurant_order_status',1,{p_restaurant_id:tenant,p_order_id:uid(311),p_action:'Cancelled'}),/CANCELLATION_REASON_REQUIRED/);denyHttp(await cancel(311,1,''),/CANCELLATION_REASON_REQUIRED/);for(const n of [3,4,5,6,7,8,0])denyHttp(await cancel(311,n),/CANCELLATION_ROLE_REQUIRED|RESTAURANT_ACCESS_DENIED|permission denied/);denyHttp(await cancel(311,1,'Tenant attempt',foreign),/RESTAURANT_ACCESS_DENIED/);
  denyHttp(await api('orders?id=eq.'+uid(311),1,{status:'cancelled'},'PATCH'),/permission denied/);for(const method of ['POST','PATCH','DELETE'])denyHttp(await api('order_cancellation_audit?order_id=eq.'+uid(310),1,method==='DELETE'?undefined:{reason:'forged'},method),/permission denied/);
  const own=await api('order_cancellation_audit',1);assert.equal(own.status,200);assert.ok(own.body.length>=5);assert.deepEqual((await api('order_cancellation_audit',6)).body,[]);assert.deepEqual((await api('order_cancellation_audit',3)).body,[]);pass('real PostgREST JWT verification, RPC authorization/direct-write denials and tenant audit reads');
  const hr=await Promise.all([cancel(312,1,'First HTTP'),cancel(312,2,'Second HTTP')]);assert.equal(hr.filter(x=>x.status===200).length,1);assert.equal(await sql(`select count(*) from public.order_cancellation_audit where order_id='${uid(312)}'`),'1');pass('concurrent PostgREST requests serialize one cancellation audit');
  await sql(`update public.restaurant_staff set is_active=false where user_id='${uid(2)}' and restaurant_id='${tenant}'`);denyHttp(await cancel(313,2),/RESTAURANT_ACCESS_DENIED/);pass('existing signed JWT loses cancellation permission immediately after membership suspension');
 }
 const report={baseline,version,image,migrations,checks,identity:'synthetic signed JWTs verified by actual local PostgREST; no GoTrue session lifecycle claim',limitations:['physical printer not exercised','printing claim/begin/ACK and actual hardware covered separately by integrated acceptance']};await mkdir(new URL('artifacts/p2-sec-05/cancellation/',root),{recursive:true});await writeFile(new URL(`artifacts/p2-sec-05/cancellation/${baseline?'baseline':'acceptance'}-pg${version}.json`,root),JSON.stringify(report,null,2)+'\n');
}finally{await run('docker',['rm','-f',rest,db]);await run('docker',['network','rm',tag]);}
