import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const routeHelpers=app.slice(0,app.indexOf('\nconst DEFAULT_LOGO_SVG'));
const startup=app.slice(app.lastIndexOf('\nrenderTabs();'));
for(const path of ['/dashboard/synthetic/dashboard','/dashboard/synthetic/kitchen','/dashboard/synthetic/frontdesk','/dashboard/synthetic/reports','/join/fixture','/forgot-password','/reset-password']) {
 test('account startup waits for authority without customer polling: '+path,async()=>{
  const area=path.startsWith('/dashboard/')?path.split('/')[3]:path.split('/')[1];
  const calls=[]; const window={TableOrderCloud:{routeContext:()=>({area,restaurantSlug:area==='join'?'': 'synthetic'})},location:{pathname:path,search:'',hash:''},addEventListener(){}};
  const context={window,document:{addEventListener(){}},staffUser:null,renderTabs(){},bindGlobalActions(){},render(){},
   checkDatabaseConnection(){calls.push('connection');},loadCloudDataIntoApp(){calls.push('data');},initializeStaffAuth(){calls.push('staff');},
   async initializeAccountFlow(){calls.push('account');},finishStartup(){calls.push('finish');},startCustomerOrderStatusSync(){calls.push('customer');}};
  vm.runInNewContext(routeHelpers+'\n'+startup,context);await Promise.resolve();
  assert.deepEqual(calls,['account']);
 });
}
const continuation=app.slice(app.indexOf('async function continueOwnerSession()')).match(/^async function continueOwnerSession\(\) \{[\s\S]*?\n\}/)[0];
function harness({allowed=true,role="manager",area="kitchen",enforceRole=false}={}) {
 const calls=[];let release;const data=new Promise(r=>release=r);
 const profile={id:'staff',restaurantId:'restaurant',restaurantSlug:'synthetic',restaurantName:'Synthetic',role};
 const context={qrSessionGeneration:0,staffUser:null,onboardingRestaurant:null,APP_ROUTE:{},window:{location:{pathname:'/dashboard/synthetic/'+area},TableOrderCloud:{routeContext:()=>({area,restaurantSlug:'synthetic'}),async getPlatformProfile(){return null;},async getStaffProfile(){return profile;}}},
  clearIssuedQrSessionState(){context.qrSessionGeneration++;},beginPaymentFinancialSession(){},setGatewayVisible(v){calls.push(['gateway',v]);},loadCloudDataIntoApp(){calls.push(['data']);return data;},
  async checkDatabaseConnection(){calls.push(['connection']);},renderStaffSession(){calls.push(['render']);},startCloudOrderSync(){calls.push(['sync']);},setView(v){calls.push(['view',v]);return allowed && (!enforceRole || ({setup:['owner','manager','platform_admin'],frontdesk:['owner','manager','staff','cashier','platform_admin'],kitchen:['owner','manager','staff','kitchen','platform_admin'],reports:['owner','manager','platform_admin']}[v]||[]).includes(role));}};
 vm.createContext(context);vm.runInContext(continuation,context);
 return {calls,context,release,run:()=>vm.runInContext('continueOwnerSession()',context)};
}
test('gateway stays covered through delayed catalogue and reveals only authorized view',async()=>{
 const h=harness();const done=h.run();await new Promise(r=>setImmediate(r));
 assert.equal(h.calls.some(([k,v])=>k==='gateway'&&v===false),false);
 h.release();await done;assert.deepEqual(h.calls.slice(-2),[['view','kitchen'],['gateway',false]]);
});
test('denied view never reveals default shell',async()=>{
 const h=harness({allowed:false});const done=h.run();h.release();
 await assert.rejects(done,/does not have access/);assert.equal(h.calls.some(([k,v])=>k==='gateway'&&v===false),false);
});
test('logout during catalogue load preserves generation fence',async()=>{
 const h=harness();const done=h.run();await new Promise(r=>setImmediate(r));h.context.qrSessionGeneration++;h.context.staffUser=null;h.release();await done;
 assert.equal(h.calls.some(([k])=>['view','gateway','sync'].includes(k)),false);
});
test('navigation during catalogue load never reveals stale route',async()=>{
 const h=harness();const done=h.run();await new Promise(r=>setImmediate(r));h.context.window.location.pathname='/login';h.release();await done;
 assert.equal(h.calls.some(([k])=>['view','gateway'].includes(k)),false);
});

for(const [role,view] of [["owner","setup"],["manager","setup"],["platform_admin","setup"],["kitchen","kitchen"],["cashier","frontdesk"],["staff","frontdesk"]]) {
 test("default dashboard selects an authorized workspace for "+role,async()=>{const h=harness({role,area:"dashboard",enforceRole:true});const done=h.run();h.release();await done;assert.deepEqual(h.calls.slice(-2),[["view",view],["gateway",false]]);});
}
for(const role of ["kitchen","cashier","staff"]) {
 test("explicit setup remains denied for "+role,async()=>{const h=harness({role,area:"setup",enforceRole:true});const done=h.run();h.release();await assert.rejects(done,/does not have access/);assert.equal(h.calls.some(([k,v])=>k==="gateway"&&v===false),false);});
}
