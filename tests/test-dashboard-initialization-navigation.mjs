import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import test from 'node:test';

const source=process.argv.includes('--baseline')
  ?execFileSync('git',['show','cd858dfe3add827b29af7a45be7735f7e150347c:app.js'],{encoding:'utf8',windowsHide:true})
  :readFileSync(new URL('../app.js',import.meta.url),'utf8');
function extract(name){const start=source.search(new RegExp(`^(?:async )?function ${name}\\(`,'m'));assert.ok(start>=0,name);return source.slice(start,source.indexOf('\n}',start)+2);}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function fixture(held='connection'){
  const gate=deferred(),entered=deferred(),events=[];
  const profile={id:'manager',restaurantId:'restaurant-a',restaurantSlug:'tenant-a',role:'manager'};
  const window={location:{pathname:'/dashboard/tenant-a/dashboard'},
    history:{pushState(_state,_title,path){window.location.pathname=path;}},
    TableOrderCloud:{routeContext:()=>({area:window.location.pathname.split('/')[3],restaurantSlug:window.location.pathname.split('/')[2]}),
      getPlatformProfile:async()=>null,getStaffProfile:async()=>{if(held==='profile'){entered.resolve();await gate.promise;}return profile;}}};
  const context=vm.createContext({window,console,APP_ROUTE:{area:'dashboard',restaurantSlug:'tenant-a'},staffUser:null,
    activeView:'customer',qrSessionGeneration:0,onboardingRestaurant:null,
    document:{querySelectorAll:()=>[]},clearPrintContent(){},render(){},loadRestaurantTeam(){events.push('team');},
    clearIssuedQrSessionState(){context.qrSessionGeneration++;},
    beginPaymentFinancialSession(){},setGatewayVisible(){},
    loadCloudDataIntoApp:async()=>{if(held==='data'){entered.resolve();await gate.promise;}},
    checkDatabaseConnection:async()=>{if(held==='connection'){entered.resolve();await gate.promise;}},
    renderStaffSession(){events.push('render');},startCloudOrderSync(){events.push('sync');}});
  vm.runInContext(source.slice(source.indexOf('const STAFF_VIEW_ROLES ='),source.indexOf('const STAFF_ROLE_LABELS ='))+
    '\n'+extract('staffCanAccess')+'\n'+extract('setView')+'\n'+extract('continueOwnerSession')+'\n'+extract('initializeStaffAuth'),context);
  return {context,profile,events,gate,entered,window};
}
for(const held of ['data','connection'])test('late dashboard initialization preserves manager Kitchen navigation while '+held+' is held',async()=>{
  const f=fixture(held),pending=f.context.continueOwnerSession();await f.entered.promise;
  assert.equal(f.context.setView('kitchen'),true);
  assert.equal(f.window.location.pathname,'/dashboard/tenant-a/kitchen');
  f.gate.resolve();await pending;
  assert.equal(f.context.activeView,'kitchen','late dashboard default must not overwrite user navigation');
  assert.equal(f.window.location.pathname,'/dashboard/tenant-a/kitchen');
});
test('unchanged manager dashboard still initializes setup',async()=>{
  const f=fixture(),pending=f.context.continueOwnerSession();await f.entered.promise;f.gate.resolve();await pending;
  assert.equal(f.context.activeView,'setup');assert.ok(f.events.includes('sync'));
});
for(const held of ['data','connection'])test('obsolete dashboard completion cannot restart sync or route a replacement actor while '+held+' is held',async()=>{
  const f=fixture(held),pending=f.context.continueOwnerSession();await f.entered.promise;
  f.context.qrSessionGeneration++;f.context.staffUser={id:'other',restaurantId:'restaurant-b',restaurantSlug:'tenant-b',role:'manager'};
  f.context.setView('kitchen');const before=f.events.length;
  f.gate.resolve();await pending;
  assert.equal(f.events.length,before);assert.equal(f.context.activeView,'kitchen');assert.equal(f.context.staffUser.id,'other');
});
test('late staff initialization preserves navigation made while profile resolution was pending',async()=>{
  const f=fixture('profile'),pending=f.context.initializeStaffAuth();await f.entered.promise;
  f.context.staffUser=f.profile;f.context.setView('kitchen');f.gate.resolve();await pending;
  assert.equal(f.context.activeView,'kitchen');
});
test('late staff profile cannot replace a newer auth generation',async()=>{
  const f=fixture('profile'),pending=f.context.initializeStaffAuth();await f.entered.promise;
  f.context.qrSessionGeneration++;f.context.staffUser={id:'other',restaurantId:'restaurant-b',restaurantSlug:'tenant-b',role:'manager'};
  f.context.setView('kitchen');const before=f.events.length;f.gate.resolve();await pending;
  assert.equal(f.context.staffUser.id,'other');assert.equal(f.events.length,before);assert.equal(f.context.activeView,'kitchen');
});
