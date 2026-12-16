import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once,EventEmitter} from 'node:events';
import {observeProcessExit} from './browser-process-exit.mjs';
test('actual signaled exit is observed even when exitCode is null',{timeout:10000},async()=>{
 const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,stdio:'ignore'});const exit=observeProcessExit(child);await once(child,'spawn');child.kill('SIGKILL');await exit.promise;assert.equal(exit.state.observed,true);assert.ok(child.exitCode!==null||child.signalCode!==null);
});
test('normal exit and already exited process are observed',{timeout:10000},async()=>{
 const child=spawn(process.execPath,['-e','process.exit(0)'],{windowsHide:true,stdio:'ignore'});const exit=observeProcessExit(child);await exit.promise;assert.equal(child.exitCode,0);assert.equal(exit.state.observed,true);assert.equal(observeProcessExit(child).state.observed,true);
});
test('a live process without an exit event is not accepted',()=>{
 const child=new EventEmitter();child.exitCode=null;child.signalCode=null;const exit=observeProcessExit(child);assert.equal(exit.state.observed,false);child.signalCode='SIGKILL';assert.equal(exit.state.observed,false);child.emit('exit',null,'SIGKILL');assert.equal(exit.state.observed,true);
});
