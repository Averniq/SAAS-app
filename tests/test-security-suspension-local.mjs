import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {runLocalGate,withLocalBrowserCredentials,withLocalGateDatabase,withLocalGateServerCredentials,cleanupLocalGate} from '../scripts/run-local-supabase-integration-gate.mjs';
const results=[];const pass=label=>{results.push(label);console.log('PASS '+label)};
const docker=(args,input)=>{const r=spawnSync('docker',args,{input,encoding:'utf8',timeout:60000,windowsHide:true});assert.equal(r.status,0,r.stderr);return r.stdout.trim()};
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
try {
 await runLocalGate();
 let db;await withLocalGateDatabase(x=>{db=x});
 const sql=source=>docker(['exec','-e','PGPASSWORD=postgres','-i',db,'psql','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],source);
 await withLocalBrowserCredentials(async({appUrl,ownerEmail,password,token:publicToken})=>{
  assert.equal(new URL(appUrl).hostname,'127.0.0.1');
  const window={};vm.runInNewContext(await(await fetch(appUrl+'/supabase-config.js')).text(),{window});const key=window.TABLEORDER_SUPABASE.publishableKey;
  const api=async(path,user,body,method='POST')=>{const r=await fetch(appUrl+'/rest/v1/'+path,{method,headers:{apikey:key,...(user?{authorization:'Bearer '+user.token}:{}),'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
  const login=async email=>{const r=await fetch(appUrl+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'content-type':'application/json'},body:JSON.stringify({email,password})});assert.equal(r.status,200);const s=await r.json();return {id:s.user.id,token:s.access_token}};
  const owner=await login(ownerEmail);const tenant=sql("select id from public.restaurants where slug='sake-street'");
  const other=randomUUID();sql(`insert into public.restaurants(id,name,slug,status) values(${q(other)},'Security other tenant',${q(other)},'active');`);
  let serverKey;await withLocalGateServerCredentials(x=>{serverKey=x.serverKey});
  const create=async(name,role,active=true)=>{const email=name+'@suspension.local';const r=await fetch(appUrl+'/auth/v1/admin/users',{method:'POST',headers:{apikey:serverKey,authorization:'Bearer '+serverKey,'content-type':'application/json'},body:JSON.stringify({email,password,email_confirm:true})});assert.equal(r.status,200);const user=await login(email);if(role)sql(`insert into public.restaurant_staff(restaurant_id,user_id,role,is_active) values(${q(tenant)},${q(user.id)},${q(role)},${active});`);return user};
  const manager=await create('manager','manager'),staff=await create('staff','staff'),suspended=await create('suspended','manager',false),outsider=await create('outsider'),admin=await create('admin');sql(`insert into public.platform_admins(user_id) values(${q(admin.id)});`);
  const patch=(user,body,target=tenant)=>api('restaurants?id=eq.'+target,user,body,'PATCH');
  const lifecycle=(user,status,reason='Local acceptance reason')=>api('rpc/set_platform_restaurant_lifecycle',user,{p_restaurant_id:tenant,p_status:status,p_reason:reason});
  // This assertion is RED against the accepted baseline; direct API exploit must be denied.
  sql(`update public.restaurants set status='suspended',is_active=false,is_open=false where id=${q(tenant)};`);
  for(const [label,user] of [['Owner',owner],['Manager',manager],['Staff',staff],['suspended Manager',suspended],['nonmember',outsider],['anonymous',null]]){
   for(const body of [{status:'active',is_active:true,is_open:true},{status:'onboarding'},{is_active:true}]){
    const r=await patch(user,body);assert.ok(r.status>=400||r.data.length===0,label+' must not reverse suspension');
    assert.equal(sql(`select status||'|'||is_active::text from public.restaurants where id=${q(tenant)}`),'suspended|false');
   }
   const r=await lifecycle(user,'active');assert.ok(r.status>=400,label+' lifecycle RPC denied');pass(label+' direct API bypass and lifecycle RPC denied');
  }
  for(const [label,user] of [['Owner',owner],['Manager',manager],['Staff',staff],['suspended member',suspended],['nonmember',outsider]]){
   const attempt=spawnSync('docker',['exec','-e','PGPASSWORD=postgres','-i',db,'psql','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],{input:`set role authenticated; select set_config('request.jwt.claim.sub',${q(user.id)},false); select set_config('request.jwt.claims',${q(JSON.stringify({sub:user.id,role:'authenticated'}))},false); update public.restaurants set status='active',is_active=true where id=${q(tenant)};`,encoding:'utf8',timeout:60000,windowsHide:true});
   if(['Owner','Manager'].includes(label)){assert.notEqual(attempt.status,0);assert.match(attempt.stderr,/PLATFORM_RESTAURANT_LIFECYCLE_REQUIRED/)}else{assert.equal(attempt.status,0)}
   assert.equal(sql(`select status||'|'||is_active::text from public.restaurants where id=${q(tenant)}`),'suspended|false');pass(label+' direct authenticated PostgreSQL role cannot bypass');
  }
  let serviceAttempt=await patch({token:serverKey},{status:'active',is_active:true});assert.ok(serviceAttempt.status>=400);pass('service API role cannot replace authorized platform actor');
  for(const user of [owner,manager]){const r=await patch(user,{phone:'local acceptance',is_open:true});assert.equal(r.status,200);assert.equal(r.data.length,1);assert.equal(r.data[0].status,'suspended');pass('tenant management preserved without lifecycle release')}
  const blockedQr=await api('rpc/get_public_qr_order_context',null,{p_token:publicToken});assert.ok(blockedQr.status>=400);assert.match(JSON.stringify(blockedQr.data),/PUBLIC_TOKEN_NOT_FOUND/);pass('public QR remains suspended even after tenant sets is_open true');
  let r=await lifecycle(admin,'active','Administrator reactivates local fixture');assert.equal(r.status,200);assert.equal(r.data.status,'active');assert.equal(r.data.is_active,true);pass('membership-free authorized platform administrator reactivates');
  const restoredQr=await api('rpc/get_public_qr_order_context',null,{p_token:publicToken});assert.equal(restoredQr.status,200);pass('authorized platform reactivation restores existing public QR context');

  r=await lifecycle(admin,'suspended','Administrator suspends local fixture');assert.equal(r.status,200);assert.equal(r.data.status,'suspended');assert.equal(r.data.is_active,false);pass('platform administrator suspension RPC');
  const auditCount=sql(`select count(*) from public.restaurant_lifecycle_audit where restaurant_id=${q(tenant)}`);r=await lifecycle(admin,'suspended','Repeated suspension');assert.equal(r.status,200);assert.equal(sql(`select count(*) from public.restaurant_lifecycle_audit where restaurant_id=${q(tenant)}`),auditCount);pass('repeated suspension is idempotent without duplicate lifecycle audit');

  for(const reason of [' ','\t\r\n','\u00a0\ufeff','x'.repeat(1001)]){r=await lifecycle(admin,'active',reason);assert.ok(r.status>=400)}pass('blank whitespace Unicode whitespace and oversized reasons rejected');
  r=await patch(admin,{status:'active',is_active:true});assert.equal(r.status,200);pass('direct authorized platform update audited');
  for(const [label,user] of [['Owner',owner],['Manager',manager]]){
   r=await patch(user,{status:'onboarding'});assert.ok(r.status>=400);r=await patch(user,{is_active:false});assert.ok(r.status>=400);
   r=await patch(user,{status:'suspended'});assert.ok(r.status>=400);pass(label+' cannot rewrite active platform lifecycle');
   r=await patch(user,{name:'Cross-tenant forbidden'},other);assert.equal(r.status,200);assert.equal(r.data.length,0);pass(label+' cross-tenant update denied by RLS');
  }
  // Existing onboarding completion remains valid only for an active onboarding tenant.
  sql(`update public.restaurants set status='onboarding',is_active=true where id=${q(tenant)};`);
  r=await patch(owner,{status:'active',is_active:true,is_open:true});assert.equal(r.status,200);pass('existing onboarding activation remains supported');
  // Platform role is database authoritative and takes effect without token renewal.
  sql(`delete from public.platform_admins where user_id=${q(admin.id)};`);r=await lifecycle(admin,'suspended');assert.ok(r.status>=400);pass('retained platform JWT denied after admin revocation');sql(`insert into public.platform_admins(user_id) values(${q(admin.id)});`);
  const audit=JSON.parse(sql(`select jsonb_agg(to_jsonb(a)) from public.restaurant_lifecycle_audit a where restaurant_id=${q(tenant)}`));
  assert.ok(audit.some(a=>a.actor_user_id===admin.id&&a.after_state.status==='suspended'&&a.reason==='Administrator suspends local fixture'));
  assert.ok(audit.some(a=>a.actor_user_id===admin.id&&a.after_state.status==='active'&&a.reason==='Direct platform lifecycle update'));
  assert.ok(audit.every(a=>a.created_at&&a.before_state&&a.after_state&&a.reason));pass('atomic actor/time/reason/before/after audit retained');
  for(const user of [owner,manager,staff,suspended,outsider]){r=await api('restaurant_lifecycle_audit',user,undefined,'GET');assert.equal(r.status,200);assert.equal(r.data.length,0)}pass('lifecycle audit visible only to platform admin');
  r=await api('restaurant_lifecycle_audit',admin,undefined,'GET');assert.equal(r.status,200);assert.ok(r.data.length>0);
  for(const method of ['POST','PATCH','DELETE']){r=await api('restaurant_lifecycle_audit',admin,method==='DELETE'?undefined:{reason:'tampered'},method);assert.ok(r.status>=400)}pass('audit cannot be inserted edited or removed through Data API');
  const grants=sql("select has_function_privilege('anon','public.set_platform_restaurant_lifecycle(uuid,text,text)','execute'),has_function_privilege('authenticated','public.set_platform_restaurant_lifecycle(uuid,text,text)','execute'),has_table_privilege('authenticated','public.restaurant_lifecycle_audit','update');");assert.equal(grants,'f|t|f');pass('narrow RPC/audit grants verified in actual PostgreSQL');
 });
 mkdirSync(new URL('../artifacts/security-remediation/',import.meta.url),{recursive:true});writeFileSync(new URL('../artifacts/security-remediation/suspension-results.json',import.meta.url),JSON.stringify({result:'PASS',kind:'ACTUAL_LOCAL_GOTRUE_POSTGREST_POSTGRESQL',checks:results.length,results},null,2)+'\n');
 console.log('SEC01 LOCAL PASS '+results.length);
}finally{await cleanupLocalGate()}
