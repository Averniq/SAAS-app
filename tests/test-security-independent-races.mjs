import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const source=readFileSync(new URL('../supabase-client.js',import.meta.url),'utf8');
const key='aveniq-owner-session';
test('cross-tab logout wins at the refresh storage publication boundary',async()=>{
 const data=new Map([[key,JSON.stringify({access_token:'expired',refresh_token:'fake',expires_at:1,user:{id:'one'}})]]);
 let beforeWrite;
 const create=fetch=>{
  const window={TABLEORDER_SUPABASE:{url:'https://local.invalid',publishableKey:'public'},location:{pathname:'/login',search:'',hash:''},
   localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>{if(beforeWrite&&k===key){const fn=beforeWrite;beforeWrite=null;fn()}data.set(k,v)},removeItem:k=>data.delete(k)}};
  vm.runInNewContext(source,{window,fetch,AbortSignal,setTimeout,clearTimeout,URL,URLSearchParams});return window.TableOrderCloud;
 };
 let release;const a=create(()=>new Promise(r=>release=r)),b=create(async()=>new Response('null'));
 const pending=a.getSession();
 // Separate browser agents may interleave between synchronous localStorage
 // calls. Simulate B's whole logout immediately before A's stale write commits.
 beforeWrite=()=>{void b.signOut()};
 release(new Response(JSON.stringify({access_token:'late-rotation',refresh_token:'renewed',expires_at:9999999999,user:{id:'one'}})));
 await pending.catch(()=>{});
 assert.equal(await b.getSession(),null,'A stale publication after shared logout must be unusable');
});
test('cross-tab invalidation clears platform and onboarding application identity',()=>{
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const start=app.indexOf('window.addEventListener?.("aveniq:auth-state-change"');
 assert.ok(start>=0,'main application listens for adapter invalidation');
 const end=app.indexOf('\n});',start)+4;let handler,redirects=0;
 const c={window:{addEventListener:(name,f)=>handler=f,location:{replace:()=>{redirects++}}},staffUser:null,staffLogoutPending:false,
  platformUser:{id:'old-admin'},platformRestaurants:[{name:'old tenant'}],onboardingRestaurant:{id:'old-tenant'},pendingStaffView:'',
  stopCloudOrderSync(){},clearIssuedQrSessionState(){},renderStaffSession(){},isAuthenticatedDashboardRoute:()=>false};
 vm.runInNewContext(app.slice(start,end),c);handler({detail:{signedIn:false,external:true}});
 assert.equal(c.platformUser,null);assert.equal(c.platformRestaurants.length,0);assert.equal(c.onboardingRestaurant,null);assert.ok(redirects>0);
});

test('competing cross-tab login survives an obsolete refresh publication',async()=>{
 const data=new Map([[key,JSON.stringify({access_token:'expired',refresh_token:'fake',expires_at:1,user:{id:'one'}})]]);
 let beforeWrite, tail=Promise.resolve();
 // Deterministic exclusive Web Lock model; the browser suite separately
 // exercises Chrome's native Web Locks across actual browser agents.
 const locks={request:(name,options,action)=>{
  const prior=tail;let release;tail=new Promise(r=>release=r);
  return prior.then(()=>action()).finally(()=>release());
 }};
 const create=fetch=>{
  const window={TABLEORDER_SUPABASE:{url:'https://local.invalid',publishableKey:'public'},location:{pathname:'/login',search:'',hash:''},navigator:{locks},
   localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>{if(beforeWrite&&k===key){const fn=beforeWrite;beforeWrite=null;fn()}data.set(k,v)},removeItem:k=>data.delete(k)}};
  vm.runInNewContext(source,{window,fetch,AbortSignal,setTimeout,clearTimeout,URL,URLSearchParams});return window.TableOrderCloud;
 };
 let release;const a=create(()=>new Promise(r=>release=r));
 const b=create(async()=>new Response(JSON.stringify({access_token:'new-account',refresh_token:'new-refresh',expires_at:9999999999,user:{id:'two'}})));
 const pending=a.getSession();while(!release)await Promise.resolve();
 let login;
 // A separate browser agent begins a real adapter login at the old refresh's
 // publication boundary. Its successful publication must respect the lock.
 beforeWrite=()=>{login=b.signInWithPassword('two@local.invalid','synthetic-password')};
 release(new Response(JSON.stringify({access_token:'late-rotation',refresh_token:'renewed',expires_at:9999999999,user:{id:'one'}})));
 await pending.catch(()=>{});assert.ok(login,'competing login started');await login;
 assert.equal((await b.getSession())?.user?.id,'two');assert.equal((await a.getSession())?.user?.id,'two');
});

test('older global logout finishes before a newer same-user login reaches Auth',async()=>{
 const original={access_token:'old-server-session',refresh_token:'old-refresh',expires_at:9999999999,user:{id:'same-user'}};
 const data=new Map([[key,JSON.stringify(original)]]),serverSessions=new Set([original.access_token]);
 let tail=Promise.resolve(),releaseLogout,logoutEntered=false,passwordRequests=0;
 const heldLogout=new Promise(r=>releaseLogout=r);
 const locks={request:(name,options,action)=>{const prior=tail;let release;tail=new Promise(r=>release=r);return prior.then(()=>action()).finally(()=>release())}};
 const fetch=async url=>{
  if(url.endsWith('/logout')){logoutEntered=true;await heldLogout;serverSessions.clear();return new Response('null')}
  if(url.includes('grant_type=password')){passwordRequests++;serverSessions.add('new-server-session');return new Response(JSON.stringify({...original,access_token:'new-server-session',refresh_token:'new-refresh'}))}
  throw Error('Unexpected fixture transport');
 };
 const create=()=>{const window={TABLEORDER_SUPABASE:{url:'https://local.invalid',publishableKey:'public'},location:{pathname:'/login',search:'',hash:''},navigator:{locks},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};vm.runInNewContext(source,{window,fetch,AbortSignal,setTimeout,clearTimeout,URL,URLSearchParams});return window.TableOrderCloud};
 const a=create(),b=create();const logout=a.signOut();
 for(let i=0;i<100&&!logoutEntered;i++)await Promise.resolve();assert.ok(logoutEntered);
 const login=b.signInWithPassword('same@local.invalid','synthetic-password');
 for(let i=0;i<20;i++)await Promise.resolve();
 assert.equal(passwordRequests,0,'New login HTTP must wait behind the old global logout');
 releaseLogout();await logout;const newest=await login;
 assert.equal(newest.access_token,'new-server-session');assert.ok(serverSessions.has(newest.access_token),'The newer client session remains valid at Auth');
});
