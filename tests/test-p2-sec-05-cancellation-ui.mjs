import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const app=readFileSync('app.js','utf8');
const start=app.indexOf('async function updateOrderStatus('),source=app.slice(start,app.indexOf('\n}',start)+2);
function fixture(reason){const calls=[],order={id:'local',cloudId:'cloud',status:'New'};const c=vm.createContext({state:{orders:[order]},window:{prompt:()=>reason,TableOrderCloud:{updateOrderStatus:async(...args)=>calls.push(args)}},kitchenStatusUpdateIds:new Set(),showOrderToast(){},saveState(){},render(){},renderKitchen(){},lastCloudSyncAt:null,setCloudSyncStatus(){},cloudSyncSummary(){},syncCloudOrders:async()=>{}});vm.runInContext(source,c);return {c,order,calls}}
for(const reason of [null,'','   ','x'.repeat(501)])test('SEC-03 invalid/cancelled reason does not mutate or dispatch: '+String(reason).slice(0,12),async()=>{const f=fixture(reason);await f.c.updateOrderStatus('local','Cancelled');assert.equal(f.calls.length,0);assert.equal(f.order.status,'New')});
test('SEC-03 valid cancellation sends explicit trimmed reason',async()=>{const f=fixture('  Customer request  ');await f.c.updateOrderStatus('local','Cancelled');assert.equal(f.calls[0][3],'Customer request');assert.equal(f.order.status,'Cancelled')});
test('SEC-03 ordinary transition does not need a reason',async()=>{const f=fixture(null);await f.c.updateOrderStatus('local','Preparing');assert.equal(f.calls.length,1);assert.equal(f.order.status,'Preparing')});
