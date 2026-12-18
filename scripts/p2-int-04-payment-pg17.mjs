// Actual PostgreSQL integration tests. Creates/removes ONLY its unique disposable
// container; accepts no external database URL or existing container name.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { replayPaymentSummaryMigrations } from './payment-summary-migrations.mjs';
const root = new URL('../', import.meta.url);
const name = `aveniq-payment-summary-${randomUUID().slice(0, 8)}`;
const uid = n => `a0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const tenant = uid(100), foreign = uid(101), table = uid(200);
const run = (program, args, input='') => new Promise((resolve,reject) => {
  const p=spawn(program,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
  let out='',err=''; p.stdout.on('data',x=>out+=x); p.stderr.on('data',x=>err+=x);
  p.on('error',reject);p.on('close',code=>resolve({code,out,err}));p.stdin.on('error',()=>{});p.stdin.end(input);
});
const docker = async args => { const r=await run('docker',args);assert.equal(r.code,0,r.err);return r.out.trim(); };
const rawSql = s => run('docker',['exec','-e','PGPASSWORD=postgres','-i',name,'psql','-h','127.0.0.1','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],s);
const sql = async s => {const r=await rawSql(s);assert.equal(r.code,0,r.err);return r.out.trim();};
const asUser = (n,s) => `set role authenticated;select set_config('request.jwt.claim.sub','${uid(n)}',false);select set_config('request.jwt.claims','{"role":"authenticated","sub":"${uid(n)}"}',false);${s}`;
const call = ids => `select public.get_authoritative_order_payment_summaries('${tenant}',array[${ids.map(id=>`'${id}'::uuid`).join(',')}]);`;
const summary = async n => JSON.parse((await sql(asUser(1,call([uid(n)])))).split('\n').at(-1))[0];
let checks=0;const pass=s=>{checks++;console.log(`PASS ${s}`);};
const denied = async (s,pattern) => {const r=await rawSql(s);assert.notEqual(r.code,0,r.out);assert.match(r.err,pattern);checks++;};
const report={database:'actual disposable PostgreSQL; no mocked database',measurements:[],plans:[]};
try {
  await docker(['run','--rm','-d','--name',name,'-e','POSTGRES_USER=supabase_admin','-e','POSTGRES_PASSWORD=postgres','-e','POSTGRES_DB=postgres','public.ecr.aws/supabase/postgres:17.6.1.167']);
  for(let i=0;i<90;i++) {const r=await rawSql("select to_regclass('auth.users') is not null");if(r.code===0&&r.out.trim()==='t')break;if(i===89)throw new Error('local database not ready');await new Promise(r=>setTimeout(r,500));}
  report.migrations = await replayPaymentSummaryMigrations({root,sql});
  pass(`canonical replay ${report.migrations.canonical.length} migrations; ${report.migrations.compatibility.length} compatibility migrations`);
  await sql(`insert into auth.users(id,email) select ('a0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'summary-'||n||'@example.invalid' from generate_series(1,7) n;
insert into public.restaurants(id,name,slug) values('${tenant}','Summary test','summary-test'),('${foreign}','Other tenant','summary-other');
insert into public.restaurant_staff(restaurant_id,user_id,role) values ${['owner','manager','cashier','staff','kitchen'].map((r,i)=>`('${tenant}','${uid(i+1)}','${r}')`).join(',')};
insert into public.tables(id,restaurant_id,table_name,local_id,name,table_token) values('${table}','${tenant}','Test','test','Test','summary-test');
insert into public.orders(id,restaurant_id,table_id,total,subtotal) select ('a0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${tenant}','${table}',100,100 from generate_series(300,314) n;
insert into public.orders(id,restaurant_id,table_id,total,subtotal) values('${uid(400)}','${foreign}','${table}',100,100);`);
  const first=await summary(300);assert.equal(first.total_cents,10000);assert.equal(first.paid_cents,0);assert.equal(first.remaining_cents,10000);assert.equal(first.operation_count,0);assert.equal(first.payment_status,'unpaid');pass('zero payments');
  for(const [order,count] of [[301,1],[302,3],[303,1000],[304,1001],[305,5001],[306,100],[307,5000],[308,10000]]) {
    await sql(`insert into public.payment_operations(restaurant_id,order_id,amount_cents,payment_method,idempotency_key,payload_fingerprint,recorded_by,result_snapshot) select '${tenant}','${uid(order)}',1,'Card',gen_random_uuid(),repeat('a',64),'${uid(1)}','{}' from generate_series(1,${count});`);
    const s=await summary(order);assert.equal(s.paid_cents,count);assert.equal(s.remaining_cents,10000-count);assert.equal(s.operation_count,count);assert.equal(s.payment_status,count===10000?'paid':'partial');pass(`${count} complete ledger operations`);
  }
  for(const actor of [1,2,3]) {await sql(asUser(actor,call([uid(300),uid(304)])));pass(`authorized role ${actor}`);}
  for(const actor of [4,5,6,7]) await denied(asUser(actor,call([uid(300)])),/FINANCIAL_READ_ACCESS_DENIED/);
  await denied(`set role authenticated;${call([uid(300)])}`,/AUTH_REQUIRED/);
  await denied(`set role anon;${call([uid(300)])}`,/permission denied/);
  await denied(`set role service_role;${call([uid(300)])}`,/permission denied/);
  for(const ids of [[uid(300),uid(400)],[uid(999)]]) await denied(asUser(1,call(ids)),/ORDER_RESTAURANT_MISMATCH/);
  for(const array of ["null::uuid[]","'{}'::uuid[]",`array[null::uuid]`,`array['${uid(300)}'::uuid,'${uid(300)}'::uuid]`,`array(select gen_random_uuid() from generate_series(1,101))`]) await denied(asUser(1,`select public.get_authoritative_order_payment_summaries('${tenant}',${array});`),/INVALID_ORDER_IDS/);
  await denied(asUser(1,`select public.get_authoritative_order_payment_summaries(null,array['${uid(300)}'::uuid]);`),/INVALID_RESTAURANT_ID|FINANCIAL_READ_ACCESS_DENIED/);
  const writer=(order,amount,key)=>`select public.record_authoritative_payment('${tenant}','${uid(order)}',${amount},'Card','','','${key}');`;
  const key=randomUUID();const result=JSON.parse((await sql(asUser(1,writer(309,6000,key)))).split('\n').at(-1));assert.equal(result.remaining_cents,4000);
  // Deliberately discard first response: replay same UUID must recover it once.
  const replay=JSON.parse((await sql(asUser(1,writer(309,6000,key)))).split('\n').at(-1));assert.equal(replay.idempotent_replay,true);assert.equal((await summary(309)).operation_count,1);pass('lost response recovered by duplicate UUID without double counting');
  await denied(asUser(1,writer(309,5999,key)),/IDEMPOTENCY_KEY_REUSED/);
  await denied(asUser(1,writer(309,4001,randomUUID())),/PAYMENT_EXCEEDS_REMAINING_BALANCE/);
  const concurrent=await Promise.all([rawSql(asUser(1,writer(310,6000,randomUUID()))),rawSql(asUser(2,writer(310,6000,randomUUID())))]);
  assert.equal(concurrent.filter(r=>r.code===0).length,1);assert.match(concurrent.find(r=>r.code!==0).err,/PAYMENT_EXCEEDS_REMAINING_BALANCE/);assert.equal((await summary(310)).paid_cents,6000);pass('concurrent payment attempts serialize, overpayment prevented');
  await sql(asUser(3,writer(310,4000,randomUUID())));assert.equal((await summary(310)).payment_status,'paid');pass('full settlement after concurrent attempt');
  await sql(`update public.orders set total=-1 where id='${uid(311)}';`);await denied(asUser(1,call([uid(311)])),/INVALID_PAYMENT_LEDGER/);
  await sql(`update public.orders set total=0 where id='${uid(301)}';`);await denied(asUser(1,call([uid(301)])),/INVALID_PAYMENT_LEDGER/);
  await sql('analyze public.payment_operations; analyze public.orders;');
  for(const [order,count] of [[306,100],[303,1000],[307,5000]]) {
    const samples=[];let response;
    for(let i=0;i<10;i++){const start=performance.now();response=await sql(asUser(1,call([uid(order)])));samples.push(performance.now()-start);}
    const plan=JSON.parse(await sql(`explain(analyze,buffers,format json) select o.id,round(o.total*100)::bigint,coalesce(sum(p.amount_cents),0)::bigint,count(p.id) from public.orders o left join public.payment_operations p on p.restaurant_id=o.restaurant_id and p.order_id=o.id where o.restaurant_id='${tenant}' and o.id=any(array['${uid(order)}'::uuid]) group by o.id;`));
    const rpcPlan=JSON.parse((await sql(asUser(1,`explain(analyze,buffers,format json) ${call([uid(order)])}`))).split('\n').slice(2).join('\n'));
    report.measurements.push({operations:count,postgresRpcExecutionMs:rpcPlan[0]['Execution Time'],aggregateExecutionMs:plan[0]['Execution Time'],dockerPsqlRoundTripMs:samples,payloadBytes:Buffer.byteLength(response.split('\n').at(-1))});report.plans.push({operations:count,aggregate:plan,rpc:rpcPlan});
  }
  await sql(`update public.restaurant_staff set is_active=false where restaurant_id='${tenant}' and user_id='${uid(3)}';`);
  await denied(asUser(3,call([uid(300)])),/FINANCIAL_READ_ACCESS_DENIED/);
  await sql(asUser(1,call([uid(300)])));pass('actual Staff Management migration compatibility: suspended member rejected, active owner accepted');
  report.checks=checks;await mkdir(new URL('artifacts/payment-summary/',root),{recursive:true});await writeFile(new URL('artifacts/payment-summary/database-results.json',root),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({checks,measurements:report.measurements},null,2));
} finally {await run('docker',['rm','-f',name]);}
