import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import test from 'node:test';
const source=process.argv.includes('--baseline')?execFileSync('git',['show','cb74ea3b40a8025573204f43ac861f3dab8cf5f2:supabase-client.js'],{encoding:'utf8'}):readFileSync(new URL('../supabase-client.js',import.meta.url),'utf8');
const key='aveniq-owner-session';
const session=(token='old',expired=false,user='one')=>({access_token:token,refresh_token:'refresh-'+token,expires_at:Date.now()/1000+(expired?-10:3600),user:{id:user}});
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
function fixture(initial,fetch){
 const storage=new Map(initial?[[key,JSON.stringify(initial)]]:[]),listeners=new Map();
 let failSessionWrites=false,failEpochWrites=false,failSessionReads=false;
 const window={TABLEORDER_SUPABASE:{url:'https://local.invalid',publishableKey:'public'},location:{pathname:'/dashboard/a/frontdesk',search:'',hash:''},
 localStorage:{getItem:k=>{if(failSessionReads)throw new Error('storage unavailable');return storage.get(k)??null},setItem:(k,v)=>{if((failSessionWrites&&k===key)||(failEpochWrites&&k===key+':epoch'))throw new Error('storage unavailable');storage.set(k,v)},removeItem:k=>storage.delete(k)},
 addEventListener:(name,fn)=>listeners.set(name,fn),dispatchEvent:()=>{},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}}};
 vm.runInNewContext(source,{window,fetch,URL,URLSearchParams,AbortController,AbortSignal,setTimeout,clearTimeout,console});
 return {api:window.TableOrderCloud,storage,listeners,setFailSessionWrites:value=>{failSessionWrites=value},setFailEpochWrites:value=>{failEpochWrites=value},setFailSessionReads:value=>{failSessionReads=value}};
}
test('transient network failure retains renewable credentials; reconnect rotates',async()=>{
 let online=false,calls=0;const f=fixture(session('expired',true),async()=>{calls++;if(!online)throw new TypeError('offline');return reply(session('renewed'))});
 await assert.rejects(f.api.getSession(),/offline/);assert.ok(f.storage.has(key));assert.ok(calls<=3);online=true;
 assert.equal((await f.api.getSession()).access_token,'renewed');
});
test('failed session persistence cannot publish a memory-only login',async()=>{
 const f=fixture(null,async()=>reply(session('fresh')));f.setFailSessionWrites(true);
 await assert.rejects(f.api.signInWithPassword('one@local.invalid','synthetic-password'),error=>error.code==='SESSION_PERSISTENCE_UNAVAILABLE');
 await assert.rejects(f.api.getSession(),error=>error.code==='SESSION_PERSISTENCE_UNAVAILABLE','a failed storage write cannot publish memory-only credentials');
 assert.equal(f.storage.has(key),false,'failed persistence leaves no credential record');
 f.setFailSessionWrites(false);
 assert.equal((await f.api.getSession()).user.id,'one','a later read retries persistence of the same valid session');
});
test('logout after an unpersisted login revokes the Auth-issued session',async()=>{
 let logoutCalls=0;const f=fixture(null,async url=>{if(url.includes('/auth/v1/logout'))logoutCalls++;return reply(session('fresh'))});f.setFailSessionWrites(true);
 await assert.rejects(f.api.signInWithPassword('one@local.invalid','synthetic-password'),error=>error.code==='SESSION_PERSISTENCE_UNAVAILABLE');
 await f.api.signOut();assert.equal(logoutCalls,1,'a session rejected at the persistence boundary must still be remotely revoked when the app logs it out');
 assert.equal(await f.api.getSession(),null);
});
test('refresh rotation is retained for storage retry without reusing its old refresh token',async()=>{
 let refreshCalls=0;
 const f=fixture(session('expired',true),async(url)=>{if(url.includes('grant_type=refresh_token'))refreshCalls++;return reply(session('rotated'))});
 f.setFailSessionWrites(true);
 await assert.rejects(f.api.getSession(),error=>error.code==='SESSION_PERSISTENCE_UNAVAILABLE');
 assert.equal(refreshCalls,1);
 assert.equal(JSON.parse(f.storage.get(key)).refresh_token,'refresh-expired','the old persisted refresh token remains unchanged');
 await assert.rejects(f.api.getSession(),error=>error.code==='SESSION_PERSISTENCE_UNAVAILABLE');
 assert.equal(refreshCalls,1,'retry waits on storage instead of replaying the already-rotated server token');
 f.setFailSessionWrites(false);
 assert.equal((await f.api.getSession()).access_token,'rotated');
 assert.equal(refreshCalls,1);
 assert.equal(JSON.parse(f.storage.get(key)).refresh_token,'refresh-rotated');
});
test('logout clears a pending session when persistence recovers',async()=>{
 const f=fixture(session('expired',true),async url=>url.includes('refresh_token')?reply(session('rotated')):reply(null));
 f.setFailSessionWrites(true);
 await assert.rejects(f.api.getSession(),error=>error.code==='SESSION_PERSISTENCE_UNAVAILABLE');
 await f.api.signOut();
 f.setFailSessionWrites(false);
 assert.equal(await f.api.getSession(),null,'logout discards pending credentials and does not resurrect the prior record');
 assert.equal(f.storage.has(key),false);
});
test('logout invalidates local state and reaches Auth when epoch storage is interrupted',async()=>{
 let logoutCalls=0;
 const f=fixture(session('valid'),async url=>{if(url.includes('/auth/v1/logout'))logoutCalls++;return reply(null)});
 f.setFailEpochWrites(true);
 await f.api.signOut();
 assert.equal(logoutCalls,1,'a storage failure must not skip the server logout request');
 assert.equal(await f.api.getSession(),null,'the invalidated session cannot be restored in this tab');
 assert.equal(f.storage.has(key),false,'best-effort cleanup removes the stale record when removal remains available');
});
test('temporary session storage reads retry without treating a persisted session as signed out',async()=>{
 const f=fixture(session('persisted'),async()=>{throw new Error('Auth request should not be needed')});
 f.setFailSessionReads(true);
 await assert.rejects(f.api.getSession(),error=>error.code==='SESSION_PERSISTENCE_UNAVAILABLE');
 f.setFailSessionReads(false);
 assert.equal((await f.api.getSession()).user.id,'one');
});
for(const status of [429,500,502,503])test('temporary HTTP '+status+' retains session after bounded retries',async()=>{
 let calls=0;const f=fixture(session('expired',true),async()=>{calls++;return reply({message:'temporary'},status)});
 await assert.rejects(f.api.getSession());assert.ok(f.storage.has(key));assert.ok(calls<=3);
});
for(const code of ['refresh_token_not_found','refresh_token_already_used','session_not_found'])test('definitive '+code+' removes rejected credentials',async()=>{
 const f=fixture(session('expired',true),async()=>reply({message:'rejected',code},400));assert.equal(await f.api.getSession(),null);assert.equal(f.storage.has(key),false);
});
test('one in-tab refresh serves concurrent callers',async()=>{
 const d=deferred();let calls=0;const f=fixture(session('expired',true),async()=>{calls++;return d.promise});
 const a=f.api.getSession(),b=f.api.getSession();await Promise.resolve();assert.equal(calls,1);
 d.resolve(reply(session('rotated')));assert.equal((await a).access_token,'rotated');assert.equal((await b).access_token,'rotated');
});
test('logout invalidates immediately and late refresh cannot resurrect it',async()=>{
 const d=deferred(),logout=deferred();const f=fixture(session('expired',true),async url=>url.includes('refresh_token')?d.promise:logout.promise);
 const pending=f.api.getSession();await Promise.resolve();const out=f.api.signOut();assert.equal(f.storage.has(key),false);
 d.resolve(reply(session('resurrected')));await pending.catch(()=>{});assert.equal(await f.api.getSession(),null);logout.resolve(reply(null));await out;assert.equal(f.storage.has(key),false);
});
test('late password login cannot revive a logged out application',async()=>{
 const d=deferred();const f=fixture(null,async()=>d.promise);const login=f.api.signInWithPassword('one@local.invalid','fake');await f.api.signOut();
 d.resolve(reply(session('resurrected')));await login.catch(()=>{});assert.equal(await f.api.getSession(),null);
});
test('late user enrichment cannot replace newer identity',async()=>{
 const d=deferred();const original=session('old');original.user=null;const f=fixture(original,async()=>d.promise);
 const pending=f.api.getSession();f.storage.set(key,JSON.stringify(session('other',false,'two')));d.resolve(reply({id:'one'}));await pending.catch(()=>{});
 assert.equal((await f.api.getSession()).user.id,'two');
});
test('cross-tab logout is reconciled even before storage event delivery',async()=>{
 const f=fixture(session(),async()=>{throw Error('must not dispatch')});f.storage.delete(key);assert.equal(await f.api.getSession(),null);
 await assert.rejects(f.api.request('rpc/record_authoritative_payment',{method:'POST',accessToken:'old'}));
});
test('late authenticated response is rejected after logout',async()=>{
 const d=deferred();const f=fixture(session(),async url=>url.includes('/rest/')?d.promise:reply(null));
 const pending=f.api.request('orders?select=*',{accessToken:'old'});await f.api.signOut();d.resolve(reply([{id:'sensitive'}]));await assert.rejects(pending);
});
test('late invalidation of old refresh cannot delete switched account',async()=>{
 const d=deferred();const f=fixture(session('expired',true),async()=>d.promise);const pending=f.api.getSession();
 f.storage.set(key,JSON.stringify(session('other',false,'two')));d.resolve(reply({code:'refresh_token_already_used'},400));await pending.catch(()=>{});
 assert.equal((await f.api.getSession()).user.id,'two');
});
test('expired session cannot dispatch authenticated requests during outage',async()=>{
 let calls=0;const f=fixture(session('expired',true),async()=>{calls++;return reply([])});
 await assert.rejects(f.api.request('orders?select=*',{accessToken:'expired'}));assert.equal(calls,0);
});

for(const code of ['refresh_token_not_found','refresh_token_already_used','session_expired'])test('real GoTrue envelope '+code+' invalidates rejected session',async()=>{
 const f=fixture(session('expired',true),async()=>reply({code:400,error_code:code,msg:'Refresh rejected'},400));
 assert.equal(await f.api.getSession(),null);assert.equal(f.storage.has(key),false);
});
