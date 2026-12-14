import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {assertPreserved} from './p2-int-10-preservation.mjs';
for(const path of ['app.js','supabase-client.js'])test(path+' exactly composes accepted sources and rejects unrelated changes',()=>{
 const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');assertPreserved(source,path);
 assert.throws(()=>assertPreserved(source+'\n// unrelated change\n',path),/not exact accepted source composition/);
});
