import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync('app.js','utf8');
const c = vm.createContext({selectedTableId:'one', state:{orders:[]}, money:n=>n.toFixed(2)});
for (const name of ['orderTotal','currentDiningOrders','customerSessionSummary','trackedCustomerOrders','reconcileCustomerOrder']) {
  const i = src.indexOf('function '+name+'(');
  assert.ok(i >= 0);
  vm.runInContext(src.slice(i,src.indexOf('\n}',i)+2),c);
}
function order(id, minutes, total=7, paid=0, settled=0) {
  return {cloudId:id, createdAt:new Date(Date.now()-minutes*60000).toISOString(), total,
    receipt:{paid, settledAt:settled ? Date.now()-settled*60000 : null},
    customerTracked:true, tableId:'one', status:'Served'};
}
test('same table reuse after settlement excludes the previous visit, other tables and untracked guests',()=>{
  c.state.orders=[order('a',45,15,1500,30),order('b',40,7,700,31),order('c',5),
    {...order('d',4),tableId:'two'},{...order('e',4),customerTracked:false}];
  assert.equal(c.trackedCustomerOrders().map(x=>x.cloudId).join(),'c');
});
test('multiple rounds count once including hidden, excluding cancelled, without a five order cap',()=>{
  const orders=Array.from({length:6},(_,i)=>order(i+1,i));
  orders[0].customerHidden=true;
  c.state.orders=[...orders,orders[0],{...order('x',4),status:'Cancelled'}];
  assert.match(c.customerSessionSummary(c.trackedCustomerOrders()),/42\.00/);
});
test('service alone never means paid, partial and full balances come from receipts',()=>{
  const a=order('a',8,15), b=order('b',5);
  const render=()=>c.customerSessionSummary([a,b]);
  assert.match(render(),/Unpaid/);
  a.receipt.paid=500;
  assert.match(render(),/22\.00.*Partially paid.*17\.00/s);
  a.receipt.paid=1500;b.receipt.paid=700;
  assert.match(render(),/Paid.*>0\.00</s);
  b.customerStatusError='offline';
  assert.doesNotMatch(render(),/>Paid</);
});
test('mismatched paid totals never certify payment',()=>{
  const a=order('a',2);
  c.reconcileCustomerOrder(a,{id:'a',items:[{unit_price:7,base_price:7,quantity:1}],paid_cents:800,total_cents:800});
  assert.equal(a.receipt,null);
});
test('a reload keeps settled cards out of a new visit even with an offline old receipt',()=>{
  const legacy=order('legacy',90);
  const old={...order('old',45), idempotencyKey:'old-key',visitEnd:Date.now()-30*60000,receipt:null};
  const fresh={...order('next',3), idempotencyKey:'new-key'};
  const kept=c.currentDiningOrders([legacy,old,fresh]);
  assert.deepEqual(Array.from(kept,x=>x.cloudId),['next']);
  assert.doesNotMatch(c.customerSessionSummary([old]),/>Paid</);
});
