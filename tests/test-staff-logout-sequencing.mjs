import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const client=readFileSync(new URL('../supabase-client.js',import.meta.url),'utf8');
const start=app.indexOf('async function handleStaffLogout(');
const handler=app.slice(start,app.indexOf('\n}',start)+2);
const listenerStart=app.indexOf('window.addEventListener?.("aveniq:auth-state-change"');
const listener=app.slice(listenerStart,app.indexOf('\n});',listenerStart)+4);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const session=id=>({access_token:'synthetic-'+id,refresh_token:'synthetic-refresh',expires_at:Date.now()/1000+3600,user:{id}});
const reply=data=>new Response(JSON.stringify(data));
function fixture({context=true,protectedRoute=true}={}){
  const remote=deferred(),started=deferred(),navigation=[],events=[],storage=new Map([['aveniq-owner-session',JSON.stringify(session('old'))]]),listeners=new Map();
  let settled=false,lockTail=Promise.resolve();
  const window={TABLEORDER_SUPABASE:{url:'http://127.0.0.1:54321',publishableKey:'synthetic-public'},
    location:{pathname:'/dashboard/tenant/dashboard',search:'',hash:'',replace:path=>navigation.push({path,remoteSettled:settled})},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    addEventListener:(name,fn)=>listeners.set(name,fn),dispatchEvent:event=>listeners.get(event.type)?.(event),
    CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},
    navigator:{locks:{request:(_name,_options,action)=>{const pending=lockTail.then(action);lockTail=pending.catch(()=>{});return pending;}}}};
  const c=vm.createContext({window,URL,URLSearchParams,AbortController,AbortSignal,setTimeout,clearTimeout,
    fetch:async url=>{if(url.includes('/logout')){events.push('remote-start');started.resolve();await remote.promise;settled=true;events.push('remote-finish');return reply(null);}return reply(session('new'));},
    pendingQrExport:false,qrIssuanceBusy:false,qrSessionGeneration:0,staffLogoutPending:false,
    staffUser:{id:'old',restaurantId:'tenant',role:'manager'},platformUser:context?{id:'platform'}:null,
    platformRestaurants:context?[{id:'tenant'}]:[],onboardingRestaurant:context?{id:'tenant'}:null,
    onboardingMenuItems:context?[{id:'item'}]:[],pendingStaffView:'kitchen',
    stopCloudOrderSync:()=>events.push('stop'),clearIssuedQrSessionState:()=>{c.qrSessionGeneration++;events.push('clear');},
    renderStaffSession:()=>events.push('render'),setView:()=>events.push('view'),showOwnerAuth:()=>events.push('login-ui'),isAuthenticatedDashboardRoute:()=>protectedRoute});
  vm.runInContext(client+'\n'+listener+'\n'+handler,c);
  const otherWindow={...window,addEventListener(){},dispatchEvent(){}};
  vm.runInNewContext(client,{window:otherWindow,fetch:c.fetch,URL,URLSearchParams,AbortController,AbortSignal,setTimeout,clearTimeout});
  return {c,window,otherClient:otherWindow.TableOrderCloud,remote,started,navigation,events};
}
test('actual staff logout clears every privileged context immediately without navigating before serialized remote logout settles',async()=>{
  const f=fixture(),pending=f.c.handleStaffLogout();await f.started.promise;
  assert.equal(f.c.staffUser,null);assert.equal(f.c.platformUser,null);assert.equal(f.c.onboardingRestaurant,null);
  assert.equal(f.c.platformRestaurants.length,0);assert.equal(f.c.onboardingMenuItems.length,0);
  assert.equal(await f.window.TableOrderCloud.getSession(),null);
  const before=[...f.navigation];
  f.remote.resolve();await pending;
  assert.deepEqual(before,[],'auth listener must not unload the page holding the serialized logout');
  assert.deepEqual(f.navigation,[{path:'/login',remoteSettled:true}]);
});
test('staff logout without leftover contexts still waits and then explicitly navigates',async()=>{
  const f=fixture({context:false}),pending=f.c.handleStaffLogout();await f.started.promise;
  assert.deepEqual(f.navigation,[]);f.remote.resolve();await pending;
  assert.deepEqual(f.navigation,[{path:'/login',remoteSettled:true}]);
});
test('new login initiated during remote logout prevents old handler from redirecting',async()=>{
  const f=fixture({context:false}),pending=f.c.handleStaffLogout();await f.started.promise;
  const login=f.window.TableOrderCloud.signInWithPassword('new@example.invalid','synthetic-password');
  f.remote.resolve();await pending;await login;
  assert.equal((await f.window.TableOrderCloud.getSession()).user.id,'new');
  assert.deepEqual(f.navigation,[],'older logout must not redirect a newer login');
});
test('logout from public customer route keeps the existing public navigation policy',async()=>{
  const f=fixture({protectedRoute:false}),pending=f.c.handleStaffLogout();await f.started.promise;
  const before=[...f.navigation];f.remote.resolve();await pending;
  assert.deepEqual(before,[]);assert.deepEqual(f.navigation,[]);assert.equal(await f.window.TableOrderCloud.getSession(),null);
});
test('external auth invalidation still hides privileged UI and redirects immediately',async()=>{
  const f=fixture();
  f.window.dispatchEvent(new f.window.CustomEvent('aveniq:auth-state-change',{detail:{signedIn:false,external:true}}));
  assert.equal(f.c.staffUser,null);assert.equal(f.c.onboardingRestaurant,null);assert.equal(f.c.platformUser,null);
  assert.deepEqual(f.navigation,[{path:'/login',remoteSettled:false}]);
});
test('external auth invalidation during owned remote logout clears privileges without unloading its lock owner',async()=>{
  const f=fixture(),pending=f.c.handleStaffLogout();await f.started.promise;
  const otherLogin=f.otherClient.signInWithPassword('new@example.invalid','synthetic-password');
  f.window.dispatchEvent({type:'storage',key:'aveniq-owner-session:epoch'});
  const before=[...f.navigation],cleaned=f.c.staffUser===null&&f.c.platformUser===null&&f.c.onboardingRestaurant===null;
  f.remote.resolve();await pending;await otherLogin;
  assert.equal(cleaned,true,'external invalidation must scrub privileged contexts immediately');
  assert.ok(f.events.includes('login-ui'),'external invalidation still exposes login immediately');
  assert.deepEqual(before,[],'external notification must not unload this page while its owned remote logout is pending');
});
test('repeated local logout cannot clear ownership before its original remote operation settles',async()=>{
  const f=fixture(),pending=f.c.handleStaffLogout();await f.started.promise;
  await f.c.handleStaffLogout();assert.equal(f.c.staffLogoutPending,true);
  assert.equal(f.events.filter(event=>event==='remote-start').length,1);
  f.window.dispatchEvent(new f.window.CustomEvent('aveniq:auth-state-change',{detail:{signedIn:false,external:true}}));
  const before=[...f.navigation];f.remote.resolve();await pending;
  assert.deepEqual(before,[]);assert.equal(f.c.staffLogoutPending,false);
});
