import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function worker(online) {
  const handlers = {}, writes = [], removed = [];
  const origin = "https://example.invalid";
  const caches = {
    open: async () => ({ put: async request => writes.push(request.url) }),
    match: async path => path,
    keys: async () => ["aveniq-runtime-v20", "other"],
    delete: async key => removed.push(key)
  };
  const self = {
    location: { origin }, clients: { claim() {} },
    addEventListener: (event, callback) => { handlers[event] = callback; }
  };
  const fetch = async () => {
    if (!online) throw Error("offline");
    return { ok: true, clone() {} };
  };
  vm.runInNewContext(readFileSync(new URL("../service-worker.js", import.meta.url), "utf8"), { self, caches, URL, fetch });
  return {
    writes, removed,
    async request(path) {
      let result;
      handlers.fetch({ request: { url: origin + path, method: "GET", mode: "navigate" },
        respondWith: promise => { result = promise; } });
      return result;
    },
    async activate() {
      let result;
      handlers.activate({ waitUntil: promise => { result = promise; } });
      await result;
    }
  };
}

for (const path of ["/join/synthetic", "/?table=demo", "/verify?code=demo", "/reset-password", "/table/synthetic"]) {
  test("private navigation " + path, async () => {
    const w = worker(true);
    assert.equal((await w.request(path)).ok, true);
    assert.equal(w.writes.length, 0);
    assert.equal(await worker(false).request(path), "/index.html");
  });
}
test("clean shell still updates and old runtime cache is retired", async () => {
  const w = worker(true);
  await w.request("/");
  assert.deepEqual(w.writes, ["https://example.invalid/"]);
  await w.activate();
  assert.deepEqual(w.removed, ["aveniq-runtime-v20"]);
});
