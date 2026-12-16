import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { startPrinterSimulator } from '../../scripts/escpos-printer-simulator.mjs';

export async function qualifyPrinterSocket(java, classPath) {
  const ticket = Buffer.alloc(16 * 1024, 'A');
  ticket.set([27, 64]);
  ticket.set([29, 86, 0], ticket.length - 3);
  for (const scenario of ['complete', 'partial', 'background']) {
    const partial = scenario === 'partial';
    let worker;
    const simulator = await startPrinterSimulator({
      host: '127.0.0.1', port: 0,
      mode: partial ? 'disconnect_after_n_bytes' : 'capture', disconnectAfter: 4096,
      onCapture: () => { if (partial && worker && !worker.stdin.destroyed) worker.stdin.end('peer reset\n'); }
    });
    try {
      worker = spawn(java, [
        '-Dfixture.port=' + simulator.address.port, '-cp', classPath,
        'com.aveniq.kitchen.printing.SocketHandoverHarness', scenario
      ], { windowsHide: true, timeout: 20_000, stdio: ['pipe', 'pipe', 'pipe'] });
      let output = '';
      worker.stdout.on('data', chunk => { output += chunk; });
      worker.stderr.on('data', chunk => { output += chunk; });
      worker.stdin.on('error', () => {}); // A failed child may already have closed the pipe.
      const [status] = await once(worker, 'close');
      assert.equal(status, 0, output);
      assert.equal(simulator.connectionCount, 1, 'replaying an acknowledgement must never reconnect to the printer');
      assert.equal(simulator.captures.length, 1);
      assert.deepEqual(simulator.captures[0], scenario === 'complete' ? ticket : ticket.subarray(0, 4096));
      console.log(output.trim() + '; one connection, ' + simulator.captures[0].length + ' captured bytes');
    } finally {
      await simulator.close();
    }
  }
}
