import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { startPrinterSimulator } from "../../scripts/escpos-printer-simulator.mjs";
test("TCP simulator captures exact bytes and copy/cut sequence", async () => {
  const s = await startPrinterSimulator({ host: "127.0.0.1", port: 0 });
  try {
    await new Promise((resolve, reject) => {
      const c = net.connect(s.address.port, "127.0.0.1", () =>
        c.end(Buffer.from([27, 64, 65, 10, 29, 86, 0])),
      );
      c.on("close", resolve);
      c.on("error", reject);
    });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(s.captures.length, 1);
    assert.deepEqual([...s.captures[0]], [27, 64, 65, 10, 29, 86, 0]);
  } finally {
    await s.close();
  }
});
test("TCP simulator closes a partial stream for uncertainty tests", async () => {
  const s = await startPrinterSimulator({
    host: "127.0.0.1",
    port: 0,
    mode: "disconnect_after_n_bytes",
    disconnectAfter: 3,
  });
  try {
    await new Promise((resolve) => {
      const c = net.connect(s.address.port, "127.0.0.1", () =>
        c.write(Buffer.alloc(100)),
      );
      c.on("error", () => {});
      c.on("close", resolve);
    });
    assert.equal(s.captures[0].length, 3);
  } finally {
    await s.close();
  }
});

test("overlapping connections persist two distinct captures before shutdown completes", async t => {
  const temporaryRoot = await realpath(tmpdir());
  const path = await mkdtemp(join(temporaryRoot, "aveniq-printer-captures-"));
  t.after(async () => {
    assert.equal(dirname(await realpath(path)), temporaryRoot);
    assert.ok(basename(path).startsWith("aveniq-printer-captures-"));
    await rm(path, { recursive: true, force: true });
  });
  const simulator = await startPrinterSimulator({ outputDir: path });
  try {
    const clients = ["A", "B"].map(() => net.connect(simulator.address.port, "127.0.0.1"));
    await Promise.all(clients.map(client => once(client, "connect")));
    const closed = clients.map(client => once(client, "close"));
    clients[0].end("A");
    clients[1].end("B");
    await Promise.all(closed);
  } finally {
    await simulator.close();
  }
  const names = await readdir(path);
  assert.equal(names.length, 2);
  assert.deepEqual(names.map(name => name.match(/-(\d+)\.bin$/)[1]).sort(), ["1", "2"]);
  const actual = await Promise.all(names.map(name => readFile(join(path, name), "utf8")));
  assert.deepEqual(actual.sort(), ["A", "B"]);
});
