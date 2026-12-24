import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const names=readdirSync(new URL('../supabase/migrations/',import.meta.url)).filter(x=>x.endsWith('_platform_restaurant_lifecycle_authorization.sql'));
assert.equal(names.length,1);
const source=readFileSync(new URL('../supabase/migrations/'+names[0],import.meta.url),'utf8');
assert.match(source,/create trigger restaurant_platform_lifecycle_guard/i,'database must guard direct restaurant lifecycle changes');
assert.match(source,/create table public.restaurant_lifecycle_audit/i,'lifecycle changes must retain append-only audit');
assert.match(source,/create or replace function public.set_platform_restaurant_lifecycle/i,'platform action must require trusted database authorization');
console.log('SEC01 migration source contract PASS (not runtime acceptance)');
