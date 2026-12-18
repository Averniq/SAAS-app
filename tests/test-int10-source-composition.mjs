import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {assertPreserved} from './p2-int-10-preservation.mjs';
import {assertPilotSource,integration,pinned} from './pilot-source-checkpoint.mjs';
for(const path of ['app.js','supabase-client.js'])test(path+' exactly composes accepted sources and rejects unrelated changes',()=>{
 const old=pinned(integration,path);
 assert.throws(()=>assertPreserved(old+'// mutation',path),/not exact accepted source composition/);
 assert.throws(()=>assertPilotSource(old,path),/not exact accepted source composition/);
 const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');assertPilotSource(source,path);
 assert.throws(()=>assertPilotSource(source+'\n// unrelated change\n',path),/not exact accepted source composition/);
});
