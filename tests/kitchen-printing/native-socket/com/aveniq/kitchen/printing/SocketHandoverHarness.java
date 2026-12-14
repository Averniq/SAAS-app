package com.aveniq.kitchen.printing;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

public final class SocketHandoverHarness {
  public static void main(String[] args) throws Exception {
    String scenario = args[0];
    String expectedError = switch (scenario) {
      case "complete" -> "TCP_TRANSMITTED";
      case "partial" -> "SOCKET_WRITE_AMBIGUOUS";
      case "background" -> "PRINT_RUN_CANCELLED_DURING_WRITE";
      default -> throw new AssertionError(scenario);
    };
    Sim sim = NativeDrainHarness.sim(1);
    sim.loopbackPort = Integer.getInteger("fixture.port");
    sim.loseAck = true;
    BufferedReader peer = new BufferedReader(new InputStreamReader(System.in));
    AtomicReference<PrintAgent> active = new AtomicReference<>();
    String expected = "complete".equals(scenario) ? "transmitted" : "uncertain";
    FaultCheckpoint afterWrite = point -> {
      if (!"during_write".equals(point)) return;
      NativeDrainHarness.check("consumed".equals(sim.disk.get("attempt").getString("phase")), "journal persisted before write");
      if ("partial".equals(scenario))
        NativeDrainHarness.check("peer reset".equals(peer.readLine()), "loopback peer did not confirm reset");
      if ("background".equals(scenario)) active.get().foreground(false);
    };
    PrintAgent agent = new PrintAgent(sim.context, afterWrite);
    active.set(agent);
    try {
      agent.session("synthetic", Long.MAX_VALUE, "staff", "restaurant");
      NativeDrainHarness.field(agent, "enabled", true);
      NativeDrainHarness.field(agent, "heartbeat", System.currentTimeMillis());
      NativeDrainHarness.tick(agent);
      JSONObject pending = sim.disk.get("attempt");
      NativeDrainHarness.check(pending != null && expected.equals(pending.getString("outcome")), "retained socket outcome after lost ACK");
      NativeDrainHarness.check(expectedError.equals(pending.getString("errorCode")), "outcome matches interruption point");
      NativeDrainHarness.check(expected.equals(sim.server.outcomes.get("job-1")), "server recorded the same outcome");
    } finally {
      agent.destroy();
    }
    PrintAgent restored = NativeDrainHarness.agent(sim);
    try {
      NativeDrainHarness.tick(restored);
      NativeDrainHarness.check(!sim.disk.containsKey("attempt") && sim.claimed.size() == 1, "restart reconciled saved receipt");
      NativeDrainHarness.tick(restored);
      NativeDrainHarness.check(sim.calls("begin_kitchen_print_attempt") == 1, "single dispatch authorization");
      NativeDrainHarness.check(sim.calls("finish_kitchen_print_attempt") == 2, "same receipt replayed");
      NativeDrainHarness.check(sim.finishedAttempts.get(0).equals(sim.finishedAttempts.get(1)), "same attempt ID on replay");
    } finally {
      restored.destroy();
    }
    System.out.println("PASS " + scenario + " " + expected + " and lost acknowledgement reconciled on worker reconstruction");
  }
}
