// Compare every byte outside explicitly reviewed remediation functions.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const allowed={
 'app.js':['persistPublicOrderTracking','restorePublicOrderTracking','showOrderSuccessModal','renderOrderConfirmation','renderCustomerOrderStatus','reconcileCustomerOrder','customerOrderAmount','syncCustomerOrderStatuses','submitOrder','updateOrderStatus'],
 'supabase-client.js':['boundedResponse','authenticatedFetch','request','authRequest','submitOrder','updateOrderStatus']
};
export function withoutRemediationFunctions(source,path){
 source=source.replaceAll('\r\n','\n');
 for(const name of allowed[path]||[]){
  const indent=path==='app.js'?'':'  ';
  const pattern=new RegExp('^'+indent+'(?:async )?function '+name+'\\([^\\n]*\\)[^\\n]*\\n[\\s\\S]*?^'+indent+'\\}\\n?','m');
  source=source.replace(pattern,'');
 }
 return source.replace(/\n\s*\n/g,'\n').trim();
}
export function assertPreserved(source,path){
 const before=execFileSync('git',['show','7a142aae73c58a84b577d345228727131e337408:'+path],{encoding:'utf8',windowsHide:true});
 assert.equal(withoutRemediationFunctions(source,path),withoutRemediationFunctions(before,path),path+' changed outside reviewed remediation functions');
}
