import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function worker(online) {
  const handlers = {}, writes = [], removed = [], legacy = ["/join/demo", "/order/demo"];
  const origin = "https://example.invalid";
  const caches = {
    open: async name => name === "aveniq-runtime-v20" ? {
      keys: async () => [...legacy],
      delete: async key => legacy.splice(legacy.indexOf(key), 1)
    } : { match: async () => undefined, put: async request => writes.push(request.url) },
    match: async path => path,
    keys: async () => ["aveniq-runtime-v20", "other"],
    delete: async key => {
      assert.equal(legacy.length, 0);
      removed.push(key);
    }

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
    async request(path, mode = "navigate", authenticated = false) {
      let result;
      handlers.fetch({ request: { url: origin + path, method: "GET", mode,
        headers: { has: name => authenticated && name.toLowerCase() === "authorization" } },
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

for (const path of ["/order/synthetic", "/join/synthetic", "/?table=demo", "/verify?code=demo", "/reset-password", "/table/synthetic"]) {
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

test("non-navigation requests only persist public asset URLs", async () => {
  const w = worker(true);
  for (const path of ["/?token=demo", "/app.js?v=demo", "/assets/logo.png?code=demo", "/order/demo.png"]) {
    await w.request(path, "cors");
  }
  await w.request("/app.js", "cors", true);
  assert.deepEqual(w.writes, []);
  await w.request("/app.js?v=20261020-kitchen-mainline", "cors");
  await w.request("/assets/brand/example.png", "no-cors");
  assert.equal(w.writes.length, 2);
});
