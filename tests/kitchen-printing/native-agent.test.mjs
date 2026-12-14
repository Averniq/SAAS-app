import assert from "node:assert/strict";
import test from "node:test";

test("Android uses the KitchenPrint proxy injected by Capacitor", async (t) => {
  const calls = [];
  const plugin = {
    setSession: async () => calls.push("session"),
    start: async () => calls.push("start"),
    getStatus: async () => ({ state: "Ready" }),
  };
  t.mock.method(globalThis, "setInterval", () => 0);
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  globalThis.document = {
    getElementById: () => null,
    addEventListener() {},
    hidden: false,
  };
  globalThis.window = {
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: { KitchenPrint: plugin },
    },
    getKitchenPrintContext: () => ({
      staff: { restaurantId: "test-restaurant", id: "test-user", role: "kitchen" },
    }),
    TableOrderCloud: {
      getSession: async () => ({ access_token: "test", expires_at: 1 }),
    },
  };
  await import("../../src/kitchen-printing/native-agent.js");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["session", "start"]);
});
