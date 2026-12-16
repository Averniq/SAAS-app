import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import {execFileSync} from 'node:child_process';

const app=process.argv.includes('--baseline')
  ?execFileSync('git',['show','cd858dfe3add827b29af7a45be7735f7e150347c:app.js'],{encoding:'utf8',windowsHide:true})
  :readFileSync(new URL('../app.js',import.meta.url),'utf8');
const client=process.argv.includes('--baseline')
  ?execFileSync('git',['show','cd858dfe3add827b29af7a45be7735f7e150347c:supabase-client.js'],{encoding:'utf8',windowsHide:true})
  :readFileSync(new URL('../supabase-client.js',import.meta.url),'utf8');
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status});
function realClient(fetch) {
  const storage=new Map(),key='aveniq-owner-session';
  const replace=(id,epoch=id)=>storage.set(key,JSON.stringify({access_token:'synthetic-'+id,
    expires_at:Date.now()/1000+3600,user:{id},_auth_epoch:epoch}));
  const switchActor=(id,epoch=id)=>{storage.set(key+':epoch',epoch);replace(id,epoch);};
  switchActor('invited');
  const window={TABLEORDER_SUPABASE:{url:'http://127.0.0.1:54321',publishableKey:'synthetic-public'},
    location:{pathname:'/join/synthetic-invite',search:'',hash:''},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
  const restart=()=>vm.runInNewContext(client,{window,fetch,URL,URLSearchParams,AbortController,AbortSignal,setTimeout,clearTimeout});
  restart();
  const f=fixture();f.window.TableOrderCloud=window.TableOrderCloud;
  return {...f,cloud:window.TableOrderCloud,switchActor,storage,authWindow:window,
    restart:()=>{restart();f.window.TableOrderCloud=window.TableOrderCloud;return window.TableOrderCloud;}};
}
function extract(name) {
  const start=app.search(new RegExp(`^(?:async )?function ${name}\\(`,'m'));
  assert.ok(start>=0,name);
  return app.slice(start,app.indexOf('\n}',start)+2);
}
function fixture({acceptError=null,routeArea='join',sessionError=null}={}) {
  const nodes=new Map(),events=[];
  const session={user:{id:'invited'},_auth_epoch:'initial'};
  const f={session,events,accepted: {restaurant_slug:'invited-restaurant'}};
  const api={routeContext:()=>({area:routeArea,inviteToken:'synthetic-invite'}),
    consumeAuthRedirect:async()=>{},getSession:async()=>{if(sessionError)throw sessionError;return f.session},
    verifyInvitationSession:async()=>f.session,
    acceptRestaurantInvite:async()=>{if(acceptError)throw acceptError;return f.accepted;},
    signOut:async()=>{events.push('signout');f.session=null;},
    setInvitationPassword:async()=>events.push('password')};
  const context=vm.createContext({window:{TableOrderCloud:api,location:{hash:'',href:''}},URLSearchParams,
    document:{getElementById:id=>{if(!nodes.has(id))nodes.set(id,{value:'',disabled:false});return nodes.get(id);}},
    APP_ROUTE:{area:'join'},showInvitePasswordSetup:()=>events.push('setup'),showInviteAuth:()=>events.push('auth'),
    updateInviteAuthMode:mode=>events.push(mode),setInviteAuthError:message=>events.push(message),
    showOwnerAuth:()=>events.push('owner-auth'),setOwnerFlowError:message=>events.push(message)});
  vm.runInContext(`let acceptedStaffInvite=null,invitePasswordBusy=false;
    ${app.includes('function invitationSessionMatches(')?extract('invitationSessionMatches'):''}
    ${extract('acceptCurrentRestaurantInvite')}
    ${extract('finishStaffInvite')}
    ${extract('initializeAccountFlow')}
    globalThis.acceptedContext=()=>acceptedStaffInvite;`,context);
  return {...f, get session(){return f.session;},set session(value){f.session=value;},context,api,window:context.window};
}

test('normal acceptance binds the verified actor and server restaurant',async()=>{
  const f=fixture();await f.context.acceptCurrentRestaurantInvite();
  assert.equal(f.context.acceptedContext().userId,'invited');
  assert.equal(f.context.acceptedContext().slug,'invited-restaurant');
  assert.deepEqual(f.events,['setup']);
});
test('a session switch after RPC completion cannot bind another actor to old acceptance',async()=>{
  const f=fixture();const current=f.api.getSession;
  f.api.getSession=async()=>{f.session={user:{id:'other'},_auth_epoch:'other'};return current();};
  await assert.rejects(f.context.acceptCurrentRestaurantInvite());
  assert.equal(f.context.acceptedContext(),null);assert.ok(!f.events.includes('setup'));
});
test('same actor logout/login is a new invitation setup epoch',async()=>{
  const f=fixture();await f.context.acceptCurrentRestaurantInvite();
  f.session={user:{id:'invited'},_auth_epoch:'new-login'};
  await f.context.finishStaffInvite(false);
  assert.equal(f.window.location.href,'');
});
for(const error of [new TypeError('offline'),Object.assign(new Error('temporary'),{status:503}),new Error('Request timed out. Retry when the connection is available.')]) {
  test('join initialization retains authentication for retry after '+error.message,async()=>{
    const f=fixture({acceptError:error});await f.context.initializeAccountFlow();
    assert.ok(f.session,'a transient acceptance failure must retain renewable login');
    assert.ok(!f.events.includes('signout'));
    assert.ok(f.events.some(e=>/try again|retry|refresh/i.test(e)),'error explains retry');
  });
}
test('late rejection cannot sign out a newer actor',async()=>{
  const f=fixture();let reject;const pending=new Promise((_,r)=>reject=r);
  f.api.acceptRestaurantInvite=()=>pending;
  const run=f.context.initializeAccountFlow();
  for(let i=0;i<4;i++)await Promise.resolve();
  f.session={user:{id:'other'},_auth_epoch:'other'};reject(new Error('Authentication changed. Please sign in again.'));
  await run;assert.equal(f.session?.user.id,'other');assert.ok(!f.events.includes('signout'));
});

test('real adapter rejects delayed acceptance response after an account switch',async()=>{
  let release,started;const dispatched=new Promise(r=>started=r),response=new Promise(r=>release=r);
  const f=realClient(async url=>url.includes('/auth/v1/user')?reply({id:'invited'}):(started(),response));
  const pending=f.context.acceptCurrentRestaurantInvite();await dispatched;
  f.switchActor('other');release(reply({restaurant_slug:'invited-restaurant'}));
  await assert.rejects(pending);assert.equal(f.context.acceptedContext(),null);
  assert.equal((await f.cloud.getSession()).user.id,'other');
});
test('real adapter completed response followed by account switch cannot publish stale setup',async()=>{
  const f=realClient(async url=>reply(url.includes('/auth/v1/user')?{id:'invited'}:{restaurant_slug:'invited-restaurant'}));
  const accept=f.cloud.acceptRestaurantInvite;
  f.cloud.acceptRestaurantInvite=async token=>{const result=await accept(token);f.switchActor('other');return result;};
  await assert.rejects(f.context.acceptCurrentRestaurantInvite());
  assert.equal(f.context.acceptedContext(),null);assert.ok(!f.events.includes('setup'));
});
test('real adapter late request failure cannot trigger logout of new account in initializer',async()=>{
  let reject,started;const dispatched=new Promise(r=>started=r),response=new Promise((_,r)=>reject=r);
  const f=realClient(async url=>url.includes('/auth/v1/user')?reply({id:'invited'}):url.includes('/logout')?reply(null):(started(),response));
  const pending=f.context.initializeAccountFlow();await dispatched;
  f.switchActor('other');reject(new TypeError('offline'));await pending;
  assert.equal((await f.cloud.getSession())?.user.id,'other');
});

test('real callback consumes hash before verified acceptance and restart retries the same invitation',async()=>{
  let attempts=0;
  const f=realClient(async url=>reply(url.includes('/auth/v1/user')?{id:'invited'}:(attempts++,{restaurant_slug:'invited-restaurant'})));
  f.storage.clear();f.authWindow.location.hash='#access_token=synthetic-callback&refresh_token=synthetic-refresh&type=invite';
  f.authWindow.history={replaceState:()=>{f.authWindow.location.hash='';}};
  await f.context.initializeAccountFlow();
  assert.equal(attempts,1);assert.equal(f.authWindow.location.hash,'');assert.equal(f.context.acceptedContext().userId,'invited');
  f.restart();await f.context.initializeAccountFlow();assert.equal(attempts,2);
  await f.context.finishStaffInvite(false);assert.equal(f.window.location.href,'/dashboard/invited-restaurant/dashboard');
});
test('real adapter lost acceptance response retains session and restarts into retry (idempotent server model)',async()=>{
  let attempts=0,writes=0,accepted=false;
  const f=realClient(async url=>{
    if(url.includes('/auth/v1/user'))return reply({id:'invited'});
    attempts++;if(!accepted){accepted=true;writes++;throw new TypeError('response lost after commit');}
    return reply({restaurant_slug:'invited-restaurant'});
  });
  await f.context.initializeAccountFlow();assert.equal((await f.cloud.getSession())?.user.id,'invited');
  assert.equal(f.context.acceptedContext(),null);assert.equal(writes,1);
  f.restart();await f.context.initializeAccountFlow();
  assert.equal(attempts,2);assert.equal(writes,1);assert.equal(f.context.acceptedContext().userId,'invited');
});
test('temporary refresh outage during join initialization is handled and credentials survive',async()=>{
  let online=false;
  const f=realClient(async url=>{
    if(url.includes('grant_type=refresh_token'))return online?reply({access_token:'synthetic-renewed',refresh_token:'synthetic-refresh',user:{id:'invited'}}):reply({message:'temporary'},503);
    return reply(url.includes('/auth/v1/user')?{id:'invited'}:{restaurant_slug:'invited-restaurant'});
  });
  const key='aveniq-owner-session',old=JSON.parse(f.storage.get(key));
  f.storage.set(key,JSON.stringify({...old,expires_at:1,refresh_token:'synthetic-refresh'}));
  await f.context.initializeAccountFlow();assert.ok(f.storage.has(key));assert.ok(f.events.includes('auth'));
  online=true;await f.context.initializeAccountFlow();assert.equal(f.context.acceptedContext().slug,'invited-restaurant');
});
test('temporary session restoration failure offers login recovery without signing out',async()=>{
 const error=Object.assign(new Error('temporary storage/network failure'),{code:'SESSION_PERSISTENCE_UNAVAILABLE'});
 const f=fixture({routeArea:'dashboard',sessionError:error});
 await f.context.initializeAccountFlow();
 assert.ok(f.events.includes('owner-auth'));
 assert.ok(f.events.some(message=>typeof message==='string'&&/refresh|sign in/i.test(message)));
 assert.ok(f.session,'a recoverable restoration failure does not discard the persisted session');
 assert.ok(!f.events.includes('signout'));
});
test('same session can finish password setup and navigate only to the accepted restaurant',async()=>{
  const f=fixture();await f.context.acceptCurrentRestaurantInvite();
  f.context.document.getElementById('inviteSetupPassword').value='synthetic-password';
  f.context.document.getElementById('inviteSetupConfirm').value='synthetic-password';
  await f.context.finishStaffInvite(true);assert.ok(f.events.includes('password'));
  assert.equal(f.window.location.href,'/dashboard/invited-restaurant/dashboard');
});
test('real adapter password setup cannot update a replacement account after UI verification',async()=>{
  let writes=0,f;
  f=realClient(async(url,options)=>{
    if(url.includes('/auth/v1/user')){
      if(options.method==='PUT')writes++;
      return reply(JSON.parse(f.storage.get('aveniq-owner-session')).user);
    }
    return reply({restaurant_slug:'invited-restaurant'});
  });
  await f.context.acceptCurrentRestaurantInvite();
  f.context.document.getElementById('inviteSetupPassword').value='synthetic-password';
  f.context.document.getElementById('inviteSetupConfirm').value='synthetic-password';
  const setPassword=f.cloud.setInvitationPassword;
  f.cloud.setInvitationPassword=async(...args)=>{f.switchActor('other');return setPassword(...args);};
  await f.context.finishStaffInvite(true);assert.equal(writes,0);assert.equal(f.window.location.href,'');
});
