package com.aveniq.kitchen.printing;

import java.lang.reflect.Field;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** Real scheduled executor, empty synthetic queue; no network or Android runtime. */
public final class WallClockIdleHarness {
  public static void main(String[] args) throws Exception {
    Server server = new Server();
    Sim sim = new Sim(server, "idle-device");
    PrintAgent agent = new PrintAgent(sim.context);
    agent.session("synthetic", Long.MAX_VALUE, "staff", "restaurant");
    Field heartbeat = PrintAgent.class.getDeclaredField("heartbeat");
    heartbeat.setAccessible(true);
    heartbeat.setLong(agent, System.currentTimeMillis());
    long started = System.nanoTime();
    agent.start();
    try {
      Thread.sleep(60000);
    } finally {
      agent.destroy();
    }
    long elapsedNanos = System.nanoTime() - started;
    Field executorField = PrintAgent.class.getDeclaredField("executor");
    executorField.setAccessible(true);
    ScheduledExecutorService executor = (ScheduledExecutorService) executorField.get(agent);
    if (!executor.awaitTermination(2, TimeUnit.SECONDS)) {
      throw new AssertionError("Synthetic idle executor failed to terminate");
    }
    int claims = sim.calls("claim_kitchen_printer_job");
    if (claims < 14 || claims > 16) {
      throw new AssertionError("Unexpected real scheduler claim count: " + claims);
    }
    System.out.println(new JSONObject()
        .put("mode", Boolean.getBoolean("candidate") ? "candidate" : "baseline")
        .put("elapsedMillis", elapsedNanos / 1000000.0)
        .put("claimRequests", claims)
        .put("heartbeatRequests", sim.calls("heartbeat_kitchen_print_device"))
        .put("claimRequestsPerMinute", claims * 60000000000.0 / elapsedNanos)
        .put("scheduler", "actual PrintAgent.start(), single-thread scheduleWithFixedDelay, four seconds")
        .put("initialCondition", "empty queue, foreground, paired valid synthetic session, heartbeat warm at start")
        .put("scope", "real wall-clock executor and actual worker control flow; test-only API counts, no HTTP, Android, SQL or printer")
        .toString(2));
  }
}
