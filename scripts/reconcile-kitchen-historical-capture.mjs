import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const sourceRoot=process.argv[2];
if(!sourceRoot)throw Error('Pass read-only original checkout root');
const audit='artifacts/kitchen-print-network-audit-20261029';
const read=name=>JSON.parse(readFileSync(resolve(sourceRoot,name),'utf8'));
const access=read(`${audit}/access-metadata-60s.json`),web=read(`${audit}/passive-webview-120s.json`);
const group=(rows,bodyField)=>{
 const result={};
 for(const r of rows){const key=`${r.method} ${r.route}`;const t=result[key]??={requests:0,responseBodyBytes:0,statuses:{},bodyHashes:[],encodedResponseBytes:0};t.requests++;t.responseBodyBytes+=r[bodyField]||0;t.encodedResponseBytes+=r.encodedResponseBytes||0;t.statuses[r.status]=(t.statuses[r.status]||0)+1;if(r.bodySha256&&!t.bodyHashes.includes(r.bodySha256))t.bodyHashes.push(r.bodySha256);}
 return result;
};
const sixty=group(access.records,'responseBodyBytes'),passive=group(web.requests,'decodedBodyBytes');
for(const [methodRoute,count,bytes]of [['GET orders',20,114920],['POST rpc/list_authoritative_payment_operations',160,320],['POST rpc/get_kitchen_print_attention',15,360]]){assert.equal(sixty[methodRoute].requests,count);assert.equal(sixty[methodRoute].responseBodyBytes,bytes);assert.equal(sixty[methodRoute].statuses[200],count);}
for(const [methodRoute,count,bytes]of [['GET orders',41,235586],['POST rpc/list_authoritative_payment_operations',328,656],['POST rpc/get_kitchen_print_attention',30,720]]){assert.equal(passive[methodRoute].requests,count);assert.equal(passive[methodRoute].responseBodyBytes,bytes);assert.equal(passive[methodRoute].bodyHashes.length,1);assert.equal(passive[methodRoute].statuses[200],count);}
const nativeRoutes=['POST rpc/claim_kitchen_printer_job','POST rpc/heartbeat_kitchen_print_device'];
const webRoutes=['GET orders','POST rpc/list_authoritative_payment_operations','POST rpc/get_kitchen_print_attention'];
const sum=(keys,field)=>keys.reduce((n,k)=>n+sixty[k][field],0);
const manifest=read('artifacts/kitchen-print-status-20261029/apk-manifest.json');
const kit='artifacts/kitchen-mvp-20261027/hardware-kit/source';
const sourceProof=['app.js','supabase-client.js','src/kitchen-printing/native-agent.js','src/kitchen-printing/printer-settings.js'].map(path=>{const absolutePath=resolve(sourceRoot,kit,path);const sha256=createHash('sha256').update(readFileSync(absolutePath)).digest('hex');assert.equal(sha256,manifest.overlays[path]);return{absolutePath,sha256,matchesAcceptedApkManifest:true};});
const preflights=Object.entries(passive).filter(([k])=>k.startsWith('OPTIONS ')).reduce((n,[,v])=>n+v.requests,0);assert.equal(preflights,133);
const bytes=sum(webRoutes,'responseBodyBytes');assert.equal(bytes,115600);
const report={provenance:'Read-only aggregation of existing local synthetic-device captures; no backend accessed',sourceCapturePaths:[resolve(sourceRoot,audit,'access-metadata-60s.json'),resolve(sourceRoot,audit,'passive-webview-120s.json')],acceptedApkSha256:manifest.sha256,baselineCommit:manifest.baseline,baselineDescription:manifest.source,sourceProof,sixtySeconds:{recordedAt:access.at,windowSeconds:access.windowSeconds,endpoints:sixty,webViewRequests:sum(webRoutes,'requests'),webViewResponseBodyBytes:bytes,bytesPerForegroundHour:bytes*60,decimalGB720ForegroundHours:bytes*60*720/1e9,nativeRequests:sum(nativeRoutes,'requests'),nativeResponseBodyBytes:sum(nativeRoutes,'responseBodyBytes')},passive:{startedAt:web.startedAt,endedAt:web.endedAt,seconds:web.seconds,initialState:web.initialState,finalState:web.finalState,endpoints:passive,additionalGatewayPreflights:preflights},limitations:['Historical local Owner fixture, not current Production or519bf4d benchmark','Response bodies not full wire bytes; gateway preflights not extra DB/RPC requests','No original response contents, credentials, IDs or headers copied','Single hash per endpoint proves same response bytes, not that distinct order-specific ledger requests are interchangeable']};
writeFileSync('artifacts/kitchen-02/historical-capture-reconciliation.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({webViewRequests:report.sixtySeconds.webViewRequests,webViewBytes:bytes,decimalGB720:report.sixtySeconds.decimalGB720ForegroundHours,preflights,verifiedSourceFiles:sourceProof.length}));
