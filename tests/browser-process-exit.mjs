// Node leaves exitCode null for a process terminated by a signal.
export function observeProcessExit(child){
 const state={observed:child.exitCode!==null||child.signalCode!==null};
 const promise=state.observed?Promise.resolve():new Promise(resolve=>child.once('exit',()=>{state.observed=true;resolve()}));
 return {state,promise};
}
