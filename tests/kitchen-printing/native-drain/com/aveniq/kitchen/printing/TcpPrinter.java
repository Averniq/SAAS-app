package com.aveniq.kitchen.printing;

import android.content.Context;
import java.util.function.BooleanSupplier;

final class TcpPrinter {
  static final class Result {
    final String outcome,error;
    Result(String outcome,String error) { this.outcome=outcome;this.error=error; }
  }
  final Sim s;
  TcpPrinter(Context c) { s=(Sim)c.fixture; }
  void cancel() {}
  boolean probe(String ip,int port) { return !s.offline; }
  Result send(String ip,int port,byte[] bytes,BooleanSupplier allowed,FaultCheckpoint checkpoint) throws Exception {
    if (!allowed.getAsBoolean()) return new Result("not_sent","CANCELLED");
    s.virtualMillis+=20;
    if (s.offline) return new Result("not_sent","NETWORK_UNAVAILABLE");
    String job=new String(bytes,java.nio.charset.StandardCharsets.UTF_8);
    if (!s.disk.get("attempt").getString("phase").equals("consumed")) throw new AssertionError("send before durable consume");
    if (!s.sendOutcome.equals("not_sent")) {
      synchronized(s.server) { if(s.server.physical.contains(job)) throw new AssertionError("duplicate send "+job); s.server.physical.add(job); }
    }
    return new Result(s.sendOutcome,s.sendOutcome.equals("transmitted")?null:"SIMULATED_NETWORK_FAULT");
  }
}
