import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import vm from 'node:vm';
import {runLocalGate,withLocalGateDatabase,withLocalBrowserCredentials,cleanupLocalGate} from '../scripts/run-local-supabase-integration-gate.mjs';
const checks=[];const pass=name=>{checks.push(name);console.log('PASS '+name)};
try{
 await runLocalGate();let db;await withLocalGateDatabase(name=>{db=name});
 const sql=input=>{const result=spawnSync('docker',['exec','-e','PGPASSWORD=postgres','-i',db,'psql','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',windowsHide:true});assert.equal(result.status,0,'LOCAL_SQL_FAILED');return result.stdout.trim()};
 await withLocalBrowserCredentials(async({appUrl,password})=>{
  assert.equal(new URL(appUrl).hostname,'127.0.0.1');const configWindow={};vm.runInNewContext(await(await fetch(appUrl+'/supabase-config.js')).text(),{window:configWindow});const config=configWindow.TABLEORDER_SUPABASE;
  const auth=await fetch(appUrl+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:config.publishableKey,'content-type':'application/json'},body:JSON.stringify({email:'platform-owner@local.integration',password})});assert.equal(auth.status,200);const session=await auth.json();
  const tenant=sql("select id from public.restaurants where slug='sake-street'");
  const api=async(path,body)=>{const response=await fetch(appUrl+'/rest/v1/'+path,{method:body?'POST':'GET',headers:{apikey:config.publishableKey,authorization:'Bearer '+session.access_token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()}};
  const storage=new Map([['aveniq-owner-session',JSON.stringify(session)]]);const window={TABLEORDER_SUPABASE:config,location:{pathname:'/dashboard/sake-street/dashboard',search:'',hash:''},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}};
  vm.runInNewContext(await readFile(new URL('../supabase-client.js',import.meta.url),'utf8'),{window,fetch,URL,URLSearchParams,AbortController,AbortSignal,setTimeout,clearTimeout,console});
  const client=window.TableOrderCloud;
  await assert.rejects(client.getPlatformDashboardProfile('sake-street'),error=>error.code==='PLATFORM_RESTAURANT_ACCESS_DENIED');pass('platform-only identity cannot obtain tenant workspace profile');
  for(const table of ['tables','orders']){const response=await api(`${table}?restaurant_id=eq.${tenant}`);assert.equal(response.status,200);assert.deepEqual(response.data,[])}
  let response=await api('rpc/get_public_qr_table_token_metadata',{p_restaurant_id:tenant});assert.equal(response.status,400);assert.equal(response.data.message,'RESTAURANT_ACCESS_DENIED');pass('direct PostgREST tenant data and QR RPC denied without membership');
  sql(`insert into public.restaurant_staff(restaurant_id,user_id,role,is_active) values('${tenant}','${session.user.id}','cashier',true)`);
  const profile=await client.getPlatformDashboardProfile('sake-street');assert.equal(profile.role,'cashier');assert.equal(profile.restaurantId,tenant);pass('active membership grants workspace with stored cashier role');
  response=await api(`tables?restaurant_id=eq.${tenant}`);assert.equal(response.status,200);assert.ok(response.data.length>0);pass('valid tenant membership reads authorized rows');
  response=await api('rpc/get_public_qr_table_token_metadata',{p_restaurant_id:tenant});assert.equal(response.status,400);assert.equal(response.data.message,'RESTAURANT_ACCESS_DENIED');pass('platform privilege does not elevate cashier QR administration');
  sql(`update public.restaurant_staff set is_active=false where restaurant_id='${tenant}' and user_id='${session.user.id}'`);
  await assert.rejects(client.getPlatformDashboardProfile('sake-street'),error=>error.code==='PLATFORM_RESTAURANT_ACCESS_DENIED');response=await api(`tables?restaurant_id=eq.${tenant}`);assert.equal(response.status,200);assert.deepEqual(response.data,[]);pass('inactive membership immediately revokes workspace and direct rows for existing JWT');
  const foreign='55555555-5555-4555-8555-555555555559';sql(`insert into public.restaurants(id,name,slug,status) values('${foreign}','SEC09 foreign','sec09-foreign','active');insert into public.restaurant_staff(restaurant_id,user_id,role,is_active) values('${foreign}','${session.user.id}','manager',true)`);
  await assert.rejects(client.getPlatformDashboardProfile('sake-street'),error=>error.code==='PLATFORM_RESTAURANT_ACCESS_DENIED');response=await api(`tables?restaurant_id=eq.${tenant}`);assert.equal(response.status,200);assert.deepEqual(response.data,[]);pass('foreign tenant manager membership cannot authorize target workspace or rows');
  sql(`do $$ declare c uuid; t uuid; m uuid; o uuid; begin
   insert into public.categories(restaurant_id,name) values('${foreign}','Foreign') returning id into c;
   insert into public.tables(restaurant_id,table_name,local_id,name,table_token) values('${foreign}','Foreign','foreign','Foreign','sec09-foreign-token') returning id into t;
   insert into public.menu_items(restaurant_id,category_id,name,price,local_id,category) values('${foreign}',c,'Foreign',10,'foreign','Foreign') returning id into m;
   insert into public.orders(restaurant_id,table_id,total,subtotal) values('${foreign}',t,10,10) returning id into o;
   insert into public.order_items(restaurant_id,order_id,menu_item_id,item_name,name_snapshot,quantity,price) values('${foreign}',o,m,'Foreign','Foreign',1,10);
  end $$`);
  const probeOrder=sql(`insert into public.orders(restaurant_id,table_id,status,total,subtotal) select '${tenant}',id,'completed',10,10 from public.tables where restaurant_id='${tenant}' limit 1 returning id`);
  const probeBefore=sql(`select row_to_json(o)::text from public.orders o where id='${probeOrder}'`);
  const env={...process.env,AVENIQ_SUPABASE_URL:appUrl,AVENIQ_SUPABASE_PUBLISHABLE_KEY:config.publishableKey,AVENIQ_REQUIRE_ROLE_TESTS:'1',AVENIQ_OTHER_RESTAURANT_ID:foreign};
  for(const [prefix,email] of Object.entries({MANAGER:'manager',ALLROUND:'staff',KITCHEN:'kitchen',CASHIER:'cashier',OWNER:'owner'})){env[`AVENIQ_${prefix}_EMAIL`]=email+'@local.integration';env[`AVENIQ_${prefix}_PASSWORD`]=password;env[`AVENIQ_${prefix}_RESTAURANT_ID`]=tenant;env[`AVENIQ_${prefix}_ORDER_ID`]=probeOrder}
  let output='';const verifierCode=await new Promise(resolve=>{const child=spawn(process.execPath,['scripts/test-authorization.mjs'],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>output+=data);child.on('close',resolve)});
  await mkdir('docs/evidence/p2-sec-09',{recursive:true});await writeFile('docs/evidence/p2-sec-09/live-verifier.log',output);assert.equal(verifierCode,0,'CURRENT_CANONICAL_VERIFIER_MUST_PASS_WITH_ALL_ROLES_REQUIRED');assert.equal(sql(`select row_to_json(o)::text from public.orders o where id='${probeOrder}'`),probeBefore);assert.equal(sql(`select count(*) from public.payment_operations where order_id='${probeOrder}'`),'0');pass('SEC04 verifier executes current canonical contracts with all role tests required and leaves probe order/payment ledger unchanged');
 });
 await mkdir('docs/evidence/p2-sec-09',{recursive:true});await writeFile('docs/evidence/p2-sec-09/live-membership-results.json',JSON.stringify({scope:'actual disposable GoTrue/PostgREST/PostgreSQL',checks,credentialsRecorded:false},null,2)+'\n');
}finally{await cleanupLocalGate()}
