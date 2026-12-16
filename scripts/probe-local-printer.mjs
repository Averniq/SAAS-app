import net from 'node:net';

// A TCP handshake to a local simulator only. Never send ESC/POS or other bytes.
const result = status => ({scope: 'loopback_tcp_connect_only', status, sentBytes: 0});
function configuration(args) {
  const values = new Map();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i], value = args[i + 1];
    if (!['--host', '--port', '--timeout-ms'].includes(flag) || values.has(flag) || value === undefined) return null;
    values.set(flag, value);
  }
  const host = values.get('--host');
  const portText = values.get('--port') || '';
  const timeoutText = values.get('--timeout-ms') ?? '1500';
  if (!['127.0.0.1', '::1'].includes(host) || !/^\d{1,5}$/.test(portText) || !/^\d{1,4}$/.test(timeoutText)) return null;
  const port = Number(portText), timeoutMs = Number(timeoutText);
  if (port < 1 || port > 65535 || timeoutMs < 10 || timeoutMs > 5000) return null;
  return {host, port, timeoutMs};
}
async function probe({host, port, timeoutMs}) {
  return new Promise(resolve => {
    const socket = new net.Socket();
    let settled = false;
    const finish = status => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      socket.destroy();
      resolve(result(status));
    };
    const deadline = setTimeout(() => finish('timed_out'), timeoutMs);
    socket.once('connect', () => finish('reachable'));
    socket.once('error', () => finish('unavailable'));
    socket.once('close', () => finish('unavailable'));
    socket.connect({host, port, family: host === '::1' ? 6 : 4});
  });
}
const config = configuration(process.argv.slice(2));
const status = config ? await probe(config) : result('invalid_configuration');
process.stdout.write(JSON.stringify(status) + '\n');
process.exitCode = status.status === 'reachable' ? 0 : status.status === 'invalid_configuration' ? 2 : 1;
