// Validate every normalized source byte against the two immutable accepted tips.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const refs=['245aea39bb29e2b51e760e771523c52933f7aa4c','cd858dfe3add827b29af7a45be7735f7e150347c','b40af3068382bea86ab5d0bdf97fe37447fa4597'];
const normalize=source=>source.replaceAll('\r\n','\n');
const hash=source=>createHash('sha256').update(normalize(source)).digest('hex');
export function assertPreserved(source,path){
 assert.ok(['app.js','supabase-client.js'].includes(path),'Only reviewed application source is composed');
 const folder=mkdtempSync(join(tmpdir(),'aveniq-int10-preservation-'));
 try{
  const files=refs.map((ref,index)=>{const file=join(folder,String(index));writeFileSync(file,normalize(execFileSync('git',['show',ref+':'+path],{encoding:'utf8',windowsHide:true})));return file});
  const result=spawnSync('git',['merge-file','-p',...files],{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
  assert.equal(result.status,0,path+' accepted source composition must merge without runtime conflicts');
  assert.equal(hash(source),hash(result.stdout),path+' is not exact accepted source composition');
 }finally{rmSync(folder,{recursive:true,force:true})}
}
