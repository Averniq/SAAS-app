// SECURITY CHARACTERIZATION ONLY. A successful run below reproduces OPEN
// findings; it is not a security-acceptance PASS. Uses only a unique disposable
// local database and synthetic identities. No external database URL accepted.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const container=`aveniq-p1-security-${randomUUID().slice(0,8)}`;
const run=(program,args,input='')=>new Promise((resolve,reject)=>{
 const process=spawn(program,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
 let stdout='',stderr='';process.stdout.on('data',part=>stdout+=part);process.stderr.on('data',part=>stderr+=part);
 process.once('error',reject);process.once('close',code=>resolve({code,stdout,stderr}));
 process.stdin.on('error',()=>{});process.stdin.end(input);
});
const sql=async source=>{const result=await run('docker',['exec','-e','PGPASSWORD=postgres','-i',container,'psql','-h','127.0.0.1','-X','-qAt','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1'],source);assert.equal(result.code,0,result.stderr);return result.stdout.trim();};
const id=n=>`d1000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const result={kind:'KNOWN_FINDINGS_REPRODUCED_NOT_SECURITY_ACCEPTANCE',recordedAt:new Date().toISOString(),findings:[]};
try{
 const created=await run('docker',['run','--rm','-d','--name',container,'-e','POSTGRES_USER=supabase_admin','-e','POSTGRES_PASSWORD=postgres','-e','POSTGRES_DB=postgres','public.ecr.aws/supabase/postgres:15.8.1.085']);assert.equal(created.code,0,created.stderr);
 for(let attempt=0;attempt<90;attempt++){
  try{if(await sql("select to_regclass('auth.users') is not null")==='t')break;}catch{}
  if(attempt===89)throw new Error('Disposable security database readiness timeout');
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 const migrations=(await readdir(new URL('supabase/migrations/',root))).filter(name=>name.endsWith('.sql')).sort();
 assert.equal(migrations.length,25,'Characterize the exact combined 25-migration chain');
 for(const name of migrations)await sql(await readFile(new URL(`supabase/migrations/${name}`,root),'utf8'));
 result.migrations=migrations;
 await sql(`insert into auth.users(id,email) values('${id(1)}','owner@security.invalid'),('${id(2)}','manager@security.invalid'),('${id(3)}','staff@security.invalid');
 insert into public.restaurants(id,name,slug,status,is_active,is_open) values('${id(100)}','Security synthetic fixture','p1-security-fixture','suspended',false,false);
 insert into public.restaurant_staff(restaurant_id,user_id,role) values('${id(100)}','${id(1)}','owner'),('${id(100)}','${id(2)}','manager'),('${id(100)}','${id(3)}','staff');`);
 for(const [actor,role] of [[1,'owner'],[2,'manager'],[3,'staff']]){
  await sql(`update public.restaurants set status='suspended',is_active=false,is_open=false where id='${id(100)}';`);
  const observed=(await sql(`set role authenticated;select set_config('request.jwt.claim.sub','${id(actor)}',false);select set_config('request.jwt.claims','{"role":"authenticated","sub":"${id(actor)}"}',false);
  update public.restaurants set status='active',is_active=true,is_open=true where id='${id(100)}';
  select status||'|'||is_active::text||'|'||is_open::text from public.restaurants where id='${id(100)}';`)).split('\n').at(-1);
  assert.equal(observed,role==='staff'?'suspended|false|false':'active|true|true');
  if(role!=='staff')result.findings.push({id:'SEC-01',severity:'P1',role,status:'OPEN_REPRODUCED_IN_ACTUAL_POSTGRESQL',observed:'Active restaurant member can reverse platform restaurant suspension through table UPDATE'});
  else result.staffControl='Ordinary staff cannot perform this UPDATE';
 }
 const auth=await run(process.execPath,['--test','tests/test-p1-integration-auth-characterization.mjs']);assert.equal(auth.code,0,auth.stderr||auth.stdout);
 result.authCharacterization={cases:6,status:'OPEN_FINDINGS_REPRODUCED',stdout:auth.stdout};
 await mkdir(new URL('artifacts/p1-integration/',root),{recursive:true});
 await writeFile(new URL('artifacts/p1-integration/security-characterization.json',root),JSON.stringify(result,null,2)+'\n');
 console.log('SECURITY CHARACTERIZATION: SEC-01 reproduced for owner and manager; staff control denied. Six existing auth/customer findings reproduced. These findings remain OPEN.');
}finally{const removed=await run('docker',['rm','-f',container]);assert.equal(removed.code,0,removed.stderr);}
