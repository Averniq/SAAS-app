import {spawn} from 'node:child_process';
import {mkdir,open,writeFile} from 'node:fs/promises';
const out='docs/evidence/p2-sec-09';await mkdir(out,{recursive:true});
const jobs=[
 ['sec02',['tests/test-platform-dashboard-membership-boundary.mjs']],
 ['sec04',['tests/test-authorization-target.mjs']],
 ['platform-contract',['tests/test-platform-admin-dashboard-authorization.mjs']],
 ['canonical',['tests/test-task5-task6-canonical-rpcs.mjs']],
 ['high-medium',['--test','tests/test-security-session-lifecycle.mjs','tests/test-security-independent-races.mjs','tests/test-p2-sec-05-customer-recovery.mjs','tests/test-p2-sec-05-cancellation-ui.mjs','tests/test-p1-client-completeness.mjs']],
 ['p1',['scripts/test-p1-regressions.mjs']],
 ['browser',['tests/test-tenant-routing-browser.mjs']],
 ['pg15',['tests/test-security-cancellation-local.mjs']],
 ['pg17',['tests/test-security-cancellation-local.mjs','--pg17']],
 ['suspension',['tests/test-security-suspension-local.mjs']],
 ['auth-browser',['tests/test-security-session-browser.mjs']],
 ['payment15',['scripts/test-payment-summary-local.mjs']],
 ['payment17',['scripts/p2-int-04-payment-pg17.mjs']],
 ['staff-local',['tests/test-staff-management-local.mjs']],
 ['staff-invite',['tests/test-staff-invite-local.mjs']],
 ['staff-transport',['tests/test-staff-transport-boundary-local.mjs']],
 ['staff-browser',['tests/test-staff-management-browser.mjs']],
 ['payment-client',['--test','tests/test-payment-writer-client-adapter.mjs','tests/test-payment-writer-lifecycle.mjs']],
 ['kitchen',['--test','tests/kitchen-printing/ticket-model.test.mjs','tests/kitchen-printing/simulator.test.mjs','tests/kitchen-printing/printer-settings.test.mjs','tests/kitchen-printing/candidate-workspace.test.mjs']],
 ['printing',['scripts/test-kitchen-native-drain.mjs']],
 ['live-membership',['tests/test-p2-sec-09-membership-local.mjs']],
 ['printing-concurrency',['artifacts/p2-sec-05/run-combined-checks.mjs']],
 ['qr-current',['tests/test-p2-sec-05-qr-local.mjs']],
 ['password',['tests/test-password-recovery.mjs']],
 ['password-resend',['tests/test-recovery-resend.mjs']],
 ['password-ui',['tests/test-password-recovery-ui.mjs']],
];
const selected=process.argv.slice(2);
const label=process.env.AVENIQ_ACCEPTANCE_LABEL|| (selected.length?'rerun':'');
const results=[];
for(const [name,args] of jobs){if(selected.length&&!selected.includes(name))continue;const file=await open(`${out}/${name}.log`,'w');const started=new Date().toISOString();const code=await new Promise(resolve=>{const child=spawn(process.execPath,args,{windowsHide:true,stdio:['ignore',file.fd,file.fd]});child.on('error',e=>resolve(String(e)));child.on('close',resolve)});await file.close();results.push({name,args,started,code});await writeFile(`${out}/${label?label+'-':''}results.json`,JSON.stringify(results,null,2)+'\n');console.log(name+': '+code)}
process.exitCode=results.some(x=>x.code!==0)?1:0;
