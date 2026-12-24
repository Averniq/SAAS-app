// Local-test infrastructure only. Probe output is reduced to value-free status metadata.
export async function waitForLocalService({service,probe,timeoutMs=30000,intervalMs=250,onAttempt=()=>{},now=Date.now,pause=ms=>new Promise(r=>setTimeout(r,ms))}) {
 if(!['rest','auth','mail'].includes(service)||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw Error('LOCAL_READINESS_CONFIG_INVALID');
 const deadline=now()+timeoutMs;let attempt=0;
 while(now()<deadline){
  let result;try{result=await probe(Math.max(1,Math.min(2000,deadline-now())))}catch{result={status:0,ready:false}}
  const status=Number.isInteger(result?.status)?result.status:0;
  const event={service,attempt:++attempt,status,ready:result?.ready===true};await onAttempt(event);
  if(event.ready)return {service,attempts:attempt};
  if(status===401||status===403)throw Error('LOCAL_READINESS_AUTHORIZATION_REJECTED service='+service);
  if(now()>=deadline)break;await pause(Math.min(intervalMs,deadline-now()));
 }
 throw Error('LOCAL_DEPENDENCY_NOT_READY service='+service);
}
