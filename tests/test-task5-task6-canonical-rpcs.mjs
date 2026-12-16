import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const canonical = readFileSync(new URL('../supabase/migrations/20261001115919_canonical_public_qr.sql', import.meta.url), 'utf8');
for (const name of ['get_public_qr_order_context','submit_public_qr_order','get_public_qr_order_status','issue_public_qr_table_token']) assert.match(canonical, new RegExp(`function public\\.${name}`));
assert.match(canonical, /order_items\(restaurant_id,order_id,menu_item_id,item_name,name_snapshot,category_snapshot,quantity,price,base_price,unit_price,options\)/, 'public submission must satisfy immutable order-item snapshot columns');
assert.match(canonical, /extensions\.gen_random_bytes\(32\)/, 'issuer must resolve random-byte generation through the installed extension schema');
assert.match(canonical, /revoke all on function public\.get_public_restaurant\(text,text\),public\.submit_order\(uuid,uuid,text,text,jsonb,text\),public\.get_customer_order_status\(uuid,text,text\) from public,anon,authenticated,service_role/i, 'retired public RPCs must remain revoked');
console.log('Canonical QR RPC and retired-endpoint regression: PASS');
