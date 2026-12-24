import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8').replaceAll('\r\n','\n');
const baseline=n=>execFileSync('git',['show','0b9692f:'+n],{cwd:root,encoding:'utf8',windowsHide:true}).replaceAll('\r\n','\n');
const app=read('app.js'),client=read('supabase-client.js');
const uid=n=>'e0000000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=uid(1);
function api(handler,{signedIn=true}={}){
 const calls=[];const window={TABLEORDER_SUPABASE:{url:'https://security.local.invalid',publishableKey:'fake-local-key'},location:{pathname:'/dashboard/test/kitchen',search:'',hash:''},localStorage:{getItem:key=>signedIn&&key==='aveniq-owner-session'?JSON.stringify({access_token:'fake-local-token',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:uid(2)}}):null}};
 vm.runInNewContext(client,{window,URL,URLSearchParams,AbortController,AbortSignal,setTimeout,clearTimeout,fetch:async(address,options)=>{const url=new URL(address);calls.push({url,options});return {ok:true,text:async()=>JSON.stringify(await handler(url,options,calls.length))};}});
 return {cloud:window.TableOrderCloud,calls};
}
test('security contract: complete application source exactly composes accepted remediation tips',async()=>{
 const {assertPilotSource}=await import('./pilot-source-checkpoint.mjs');
 assertPilotSource(app,'app.js');assertPilotSource(client,'supabase-client.js');
});
test('security contract: native printing matches the reviewed pilot delta exactly',async()=>{
 const {pilot}=await import('./pilot-source-checkpoint.mjs');
 const paths=['src/kitchen-printing','supabase/kitchen-print-candidates','android'];
 const diff=(...revs)=>execFileSync('git',['diff','--name-only',...revs,'--',...paths],{cwd:root,encoding:'utf8',windowsHide:true}).trim();
 assert.deepEqual(diff('f2de7e51425acad5fc8ea27afb296fdeac2dfd5a',pilot).split(/\r?\n/),[
  'android/AGENTS.md',
  'android/app/src/androidTest/java/com/aveniq/kitchen/printing/PrintingInstrumentedTest.java',
  'android/app/src/main/java/com/aveniq/kitchen/printing/PrintAgent.java',
  'android/app/src/main/java/com/aveniq/kitchen/printing/PrintApi.java',
  'android/capacitor.settings.gradle',
  'src/kitchen-printing/printer-settings.js',
  'src/kitchen-printing/printer-status.js'
 ]);
 assert.equal(diff(pilot),'');
});

test('kitchenOnly cannot bypass the existing signed-in-session requirement',async()=>{
 const f=api(()=>{throw new Error('must not request');},{signedIn:false});
 await assert.rejects(()=>f.cloud.loadOrders(tenant,{kitchenOnly:true}),/Staff login is required/);assert.equal(f.calls.length,0);
});
test('kitchenOnly preserves bearer/tenant scoping and rejects a substituted tenant response',async()=>{
 const f=api((url,options)=>{assert.equal(url.searchParams.get('restaurant_id'),'eq.'+tenant);assert.equal(options.headers.Authorization,'Bearer fake-local-token');return [{id:uid(3),restaurant_id:uid(999),status:'new',created_at:'2026-10-30'}];});
 await assert.rejects(()=>f.cloud.loadOrders(tenant,{kitchenOnly:true}),/verified for this tenant/);assert.equal(f.calls.length,1);
});
test('kitchenOnly fails closed on nonadvancing operational cursors',async()=>{
 const f=api(()=>[{id:uid(3),restaurant_id:tenant,status:'new',created_at:'2026-10-30'}]);
 await assert.rejects(()=>f.cloud.loadOrders(tenant,{kitchenOnly:true}),/pagination cursor/);assert.equal(f.calls.length,2);
});
test('kitchenOnly retains completed-unclosed orders and verifies an empty terminal page even under a one-row server cap',async()=>{
 const rows=[{id:uid(3),restaurant_id:tenant,status:'completed',closed_at:null,created_at:'2026-10-30'},{id:uid(4),restaurant_id:tenant,status:'ready',closed_at:null,created_at:'2026-10-30'}];
 const f=api(url=>{assert.equal(url.searchParams.get('or'),'(status.in.(new,preparing,ready),and(status.eq.completed,closed_at.is.null))');let selected=rows;if(url.searchParams.has('id'))selected=selected.filter(r=>r.id>url.searchParams.get('id').slice(3));return selected.slice(0,1);});
 const result=await f.cloud.loadOrders(tenant,{kitchenOnly:true});assert.equal(result.length,2);assert.equal(f.calls.length,3);assert.ok(result.some(r=>r.status==='completed'&&r.closed_at===null));
});
