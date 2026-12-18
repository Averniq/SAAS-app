import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mountKitchenPrinters,
  renderPrinterSettings,
} from "../../src/kitchen-printing/printer-settings.js";

const settings = {
  printers: [
    { id: "configured", name: "Kitchen", ip: "192.168.1.20", enabled: true },
  ],
  devices: [{ id: "device-1", name: "Tablet" }],
  categories: [],
  pairings: [{ id: "request-1", name: "New tablet" }],
  control: { enabled: false },
};

test("pairing controls require an Android agent while browser approval stays available", () => {
  for (const role of ["owner", "manager", "kitchen"]) {
    const browser = renderPrinterSettings(settings, role);
    const android = renderPrinterSettings(settings, role, {
      nativeAgentAvailable: true,
    });
    assert.match(browser, /Open the Android Kitchen App on the tablet/);
    assert.doesNotMatch(browser, /data-kp="pair"|data-kp="activate"|id="kp-pairing-id"/);
    assert.match(android, /data-kp="pair"/);
    assert.match(android, /id="kp-pairing-id"/);
    assert.match(android, /data-kp="activate"/);
    for (const html of [browser, android]) {
      assert.match(html, /data-kp="test" data-id="configured">Test Print/);
      if (role === "kitchen") {
        assert.doesNotMatch(html, /data-kp="approve"|data-kp="revoke"|id="kp-printer-form"/);
      } else {
        assert.match(html, /data-kp="approve"/);
        assert.match(html, /data-kp="revoke"/);
        assert.match(html, /id="kp-printer-form"/);
      }
    }
  }
});

test("mount passes Android agent availability to the renderer", async () => {
  const previousDocument = globalThis.document;
  globalThis.document = { activeElement: null };
  try {
    for (const nativeAgent of [undefined, {}]) {
      const root = {
        innerHTML: "",
        classList: { add() {} },
        contains() { return false; },
        addEventListener() {},
        removeEventListener() {},
        replaceChildren() {},
        querySelector(selector) {
          if (selector === "#kp-pairing-id" && this.innerHTML.includes('id="kp-pairing-id"'))
            return { value: "" };
          return null;
        },
      };
      const cloud = {
        async getSession() { return { access_token: "token" }; },
        async request() { return settings; },
      };
      const dispose = mountKitchenPrinters({
        root,
        cloud,
        nativeAgent,
        staff: { restaurantId: "restaurant-1", role: "manager" },
      });
      try {
        await new Promise((resolve) => setImmediate(resolve));
        assert.match(root.innerHTML, /Kitchen Printers/);
        assert.equal(root.innerHTML.includes('data-kp="pair"'), Boolean(nativeAgent));
        assert.equal(root.innerHTML.includes('data-kp="activate"'), Boolean(nativeAgent));
        assert.match(root.innerHTML, /data-kp="approve"/);
        assert.match(root.innerHTML, /data-kp="revoke"/);
      } finally {
        dispose();
      }
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
test("manager settings provide setup, bounded controls and no false physical success", () => {
  const html = renderPrinterSettings(
    {
      printers: [],
      devices: [],
      categories: [],
      pairings: [],
      control: { enabled: false },
    },
    "owner",
  );
  assert.match(html, /Kitchen Printers/);
  assert.match(html, /1.*2.*3/s);
  assert.match(html, /foreground/);
  assert.match(html, /Not Configured/);
});
for (const role of ["owner", "manager", "kitchen"]) {
  test(`${role} sees Test Print availability based on LAN address`, () => {
    const html = renderPrinterSettings(
      {
        printers: [
          { id: "missing", name: "<img src=x>", ip: null, enabled: true },
          {
            id: "configured",
            name: "Kitchen",
            ip: "192.168.1.20",
            enabled: true,
            auto_print: false,
          },
        ],
        devices: [],
        categories: [],
        pairings: [],
        control: { enabled: false },
      },
      role,
    );
    assert.doesNotMatch(html, /<img src=x>/);
    assert.match(html, /&lt;img/);
    assert.match(html, /data-kp="test" data-id="missing" disabled>Test Print<\/button>/);
    assert.match(html, /Enter this printer’s LAN IP address to enable Test Print/);
    assert.match(html, /data-kp="test" data-id="configured">Test Print<\/button>/);
    assert.match(html, /TCP transmission does not confirm paper output/);
    if (role === "kitchen") {
      assert.doesNotMatch(html, /id="kp-printer-form"/);
      assert.doesNotMatch(html, /data-kp="edit"/);
    } else {
      assert.match(html, /id="kp-printer-form"/);
      assert.match(html, /data-kp="edit"/);
    }
  });
}
