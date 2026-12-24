import test from "node:test";
import assert from "node:assert/strict";

import { derivePrinterStatus } from "../src/kitchen-printing/printer-status.js";

const now = Date.parse("2026-01-01T12:00:00.000Z");
const printer = { id: "printer-1", ip: "192.0.2.10", enabled: true };
const timestampBeforeNow = (ageMs) => new Date(now - ageMs).toISOString();

for (const { name, heartbeatAgeMs, observationAgeMs, expected } of [
  {
    name: "reachable observation 59999ms old is Ready",
    heartbeatAgeMs: 0,
    observationAgeMs: 59999,
    expected: "Ready",
  },
  {
    name: "reachable observation 60000ms old is Printer Unreachable",
    heartbeatAgeMs: 0,
    observationAgeMs: 60000,
    expected: "Printer Unreachable",
  },
  {
    name: "heartbeat 60000ms old is Agent Offline despite fresh reachability",
    heartbeatAgeMs: 60000,
    observationAgeMs: 0,
    expected: "Agent Offline",
  },
]) {
  test(name, () => {
    const devices = [
      {
        printer_ids: [printer.id],
        last_seen_at: timestampBeforeNow(heartbeatAgeMs),
        observations: {
          [printer.id]: {
            reachable: true,
            observedAt: timestampBeforeNow(observationAgeMs),
          },
        },
      },
    ];

    assert.equal(derivePrinterStatus({ printer, devices }, now), expected);
  });
}
