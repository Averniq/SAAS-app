import assert from "node:assert/strict";

// Exercise the real QR page before and after adding a dish in the keyboard test.
export async function verifyMobileCart({ send, evaluate }, width, empty) {
  if (width !== 375) return;
  for (const w of [320, 430, width]) {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: true });
    const metrics = await evaluate(`(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const dock = box("#mobileCartDock");
      const nav = box("#mobileBottomNav");
      return {
        pageWidth: document.documentElement.scrollWidth,
        cartHeight: box(".order-panel").height,
        dockHeight: dock.height,
        dockBottom: dock.bottom,
        navTop: nav.top,
        noteSize: parseFloat(getComputedStyle(document.querySelector("#orderNote")).fontSize),
        clearance: document.documentElement.scrollHeight - (box("#menuGrid").bottom + scrollY)
      };
    })()`);
    assert.ok(metrics.pageWidth <= w, "No horizontal overflow at " + w);
    if (empty) {
      assert.equal(metrics.cartHeight, 0, "Empty cart does not precede menu");
      assert.equal(metrics.dockHeight, 0, "No empty fixed cart");
      assert.ok(await evaluate(`(() => {
        const confirmation = document.querySelector("#orderConfirmation");
        confirmation.classList.remove("hidden");
        const visible = confirmation.offsetWidth > 0 && !document.querySelector("#orderNote").offsetWidth;
        confirmation.classList.add("hidden");
        return visible;
      })()`), "Only confirmation remains after submitting an order");
    } else {
      assert.ok(metrics.cartHeight > 0 && metrics.dockHeight > 0, "Review controls visible");
      assert.ok(metrics.noteSize >= 16, "Prevent iPhone Safari input auto-zoom");
      assert.ok(metrics.dockBottom <= metrics.navTop, "Cart and mobile navigation do not overlap");
      assert.ok(metrics.clearance >= 900 - metrics.dockBottom + metrics.dockHeight, "Last menu item clears dock");
    }
  }
  console.log("PASS mobile QR layout 320/375/430, empty=" + empty);
}
