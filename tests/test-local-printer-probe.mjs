import assert from 'node:assert/strict';
import test from 'node:test';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startPrinterSimulator} from '../scripts/escpos-printer-simulator.mjs';
const script=fileURLToPath(new URL('../scripts/probe-local-printer.mjs',import.meta.url));
function cli(args){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,[script,...args],{windowsHide:true});let stdout='',stderr='';child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',reject);child.once('close',code=>resolve({code,stdout,stderr}));});}
const output=status=>({scope:'loopback_tcp_connect_only',status,sentBytes:0});
test('listening loopback simulator receives one connection and zero print bytes',async()=>{
 const sim=await startPrinterSimulator({host:'127.0.0.1',port:0});
 try{const r=await cli(['--host','127.0.0.1','--port',String(sim.address.port),'--timeout-ms','1000']);assert.equal(r.code,0);assert.equal(r.stderr,'');assert.deepEqual(JSON.parse(r.stdout),output('reachable'));const deadline=Date.now()+1000;while(!sim.captures.length&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));assert.equal(sim.connectionCount,1);assert.equal(sim.captures.length,1,'simulator observed the closed connection');assert.equal(sim.captures[0].length,0);}finally{await sim.close();}
});
test('closed loopback port returns bounded safe failure without endpoint details',async()=>{
 const server=net.createServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});const port=server.address().port;await new Promise(resolve=>server.close(resolve));
 const started=Date.now(),r=await cli(['--host','127.0.0.1','--port',String(port),'--timeout-ms','100']);assert.equal(r.code,1);assert.equal(r.stderr,'');assert.deepEqual(JSON.parse(r.stdout),output('unavailable'));assert.ok(Date.now()-started<5000);
});
test('unsafe endpoints and unbounded or ambiguous arguments fail closed',async()=>{
 for(const args of [[],['--host','localhost','--port','9100'],['--host','192.168.4.109','--port','9100'],['--host','127.0.0.1.evil.invalid','--port','9100'],['--host','127.0.0.1','--port','0'],['--host','127.0.0.1','--port','65536'],['--host','127.0.0.1','--port','9100','--timeout-ms','5001'],['--host','127.0.0.1','--port','9100','--timeout-ms','0'],['--host','127.0.0.1','--port','9100','--host','::1'],['--host','127.0.0.1','--port','9100','--scan','true']]){const r=await cli(args);assert.equal(r.code,2);assert.equal(r.stderr,'');assert.deepEqual(JSON.parse(r.stdout),output('invalid_configuration'));}
});
