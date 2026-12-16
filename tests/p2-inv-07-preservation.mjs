// Compare every byte outside explicitly reviewed remediation functions.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const allowed={ 'app.js':['handleStaffLogout','initializeStaffAuth','continueOwnerSession','invitationSessionMatches','finishStaffInvite','acceptCurrentRestaurantInvite','initializeAccountFlow'], 'supabase-client.js':['setInvitationPassword'] };
export function withoutRemediationFunctions(source,path){
 source=source.replaceAll('\r\n','\n');
 // Independently reviewed logout ownership: cleanup stays immediate; defer only navigation.
 if(path==='app.js') source=source.replace(/^let staffLogoutPending = false;\n/m,'').replace('if (!staffLogoutPending) window.location.replace("/login");','window.location.replace("/login");');
 for(const name of allowed[path]||[]){
  const indent=path==='app.js'?'':'  ';
  const pattern=new RegExp('^'+indent+'(?:async )?function '+name+'\\([^\\n]*\\)[^\\n]*\\n[\\s\\S]*?^'+indent+'\\}\\n?','m');
  source=source.replace(pattern,'');
 }
 return source.replace(/\n\s*\n/g,'\n').trim();
}
export function assertPreserved(source,path){
 const before=execFileSync('git',['show','cd858dfe3add827b29af7a45be7735f7e150347c:'+path],{encoding:'utf8',windowsHide:true});
 assert.equal(withoutRemediationFunctions(source,path),withoutRemediationFunctions(before,path),path+' changed outside reviewed remediation functions');
}
