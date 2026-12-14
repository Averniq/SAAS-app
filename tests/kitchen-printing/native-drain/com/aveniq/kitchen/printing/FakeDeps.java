package com.aveniq.kitchen.printing;

import android.content.Context;
import java.util.*;
import org.json.*;

// Test-only transport/store doubles. No production source depends on these classes.
final class Server {
  final ArrayDeque<String> jobs = new ArrayDeque<>();
  final Map<String, String> owner = new HashMap<>(), outcomes = new HashMap<>();
  final Set<String> begun = new HashSet<>();
  final List<String> physical = new ArrayList<>();
  int next;
  synchronized void add(int count) { for (int i=0;i<count;i++) jobs.add("job-"+(++next)); }
  synchronized Object rpc(Sim s, String name, JSONObject body) throws Exception {
    s.calls.merge(name,1,Integer::sum);
    s.virtualMillis += 10;
    if (name.equals("heartbeat_kitchen_print_device")) return new JSONObject().put("printers",new JSONArray());
    if (name.equals("claim_kitchen_printer_job")) {
      if (s.offline) throw new java.io.IOException("NETWORK_UNAVAILABLE");
      String job=jobs.poll();
      if (job==null) return null;
      owner.put(job,s.id); s.claimed.add(job); s.claimTimes.add(s.virtualMillis);
      return new JSONObject().put("jobId",job).put("claimToken",s.id+":"+job).put("configRevision",1);
    }
    String job=body.getString("p_job_id");
    if (!Objects.equals(owner.get(job),s.id) || !body.getString("p_claim_token").equals(s.id+":"+job))
      throw new java.io.IOException("PRINT_CLAIM_NOT_CURRENT");
    if (name.equals("begin_kitchen_print_attempt")) {
      if (s.beginError!=null) throw new java.io.IOException(s.beginError);
      if (!begun.add(job)) throw new java.io.IOException("PRINT_ATTEMPT_ALREADY_STARTED");
      return new JSONObject().put("ip",s.loopbackPort == 0 ? "192.168.1.2" : "127.0.0.1")
          .put("port",s.loopbackPort == 0 ? 9100 : s.loopbackPort)
          .put("snapshot",new JSONObject().put("job",job).put("socketFixture",s.loopbackPort != 0));
    }
    if (name.equals("finish_kitchen_print_attempt")) {
      s.finishedAttempts.add(body.getString("p_attempt_id"));
      String outcome=body.getString("p_outcome");
      if (s.ackError!=null) throw new java.io.IOException(s.ackError);
      if (s.ackState!=null) outcome=s.ackState;
      String prior=outcomes.putIfAbsent(job,outcome);
      if (prior!=null && !prior.equals(outcome)) throw new java.io.IOException("PRINT_OUTCOME_CONFLICT");
      if (s.loseAck) { s.loseAck=false; throw new java.io.IOException("ACK_LOST"); }
      if (s.finishDelay>0) { Thread.sleep(s.finishDelay); s.finishDelay=0; }
      if (s.afterFinish!=null) { Runnable hook=s.afterFinish; s.afterFinish=null; hook.run(); }
      s.ackTimes.add(s.virtualMillis);
      return new JSONObject().put("state",prior==null?outcome:prior);
    }
    throw new AssertionError(name);
  }
}
final class Sim {
  final Server server;
  final String id;
  final Context context = new Context();
  final Map<String,JSONObject> disk = new HashMap<>();
  final Map<String,Integer> calls = new HashMap<>();
  final List<String> claimed = new ArrayList<>();
  final List<String> finishedAttempts = new ArrayList<>();
  final List<Long> claimTimes = new ArrayList<>(), ackTimes = new ArrayList<>();
  long virtualMillis;
  boolean valid=true,offline,loseAck;
  String beginError,ackError,ackState,sendOutcome="transmitted";
  int loopbackPort;
  long finishDelay;
  Runnable afterFinish;
  Sim(Server server,String id) {
    this.server=server; this.id=id; context.fixture=this;
    disk.put("device",new JSONObject().put("deviceId",id).put("secret","synthetic")
        .put("operator","staff").put("restaurantId","restaurant"));
  }
  int calls(String name) { return calls.getOrDefault(name,0); }
}
final class PrintApi {
  final Sim s; String uid="",rid="";
  PrintApi(Context c) { s=(Sim)c.fixture; }
  void session(String token,long expires,String uid,String rid) { this.uid=uid;this.rid=rid; }
  void clear() { uid="";rid="";s.valid=false; }
  String operator() { return uid; }
  String restaurant() { return rid; }
  boolean validSession() { return s.valid; }
  Object rpc(String name,JSONObject body) throws Exception {
    if (!validSession()) throw new java.io.IOException("STAFF_SIGN_IN_REQUIRED");
    return s.server.rpc(s,name,body);
  }
}
final class DeviceStore {
  final Sim s;
  DeviceStore(Context c) { s=(Sim)c.fixture; }
  JSONObject load(String key) { JSONObject o=s.disk.get(key); return o==null?null:new JSONObject(o.toString()); }
  void save(String key,JSONObject value) { s.disk.put(key,new JSONObject(value.toString())); }
  void remove(String key) { s.disk.remove(key); }
}
final class EscPosEncoder {
  static byte[] encode(JSONObject snapshot) {
    if (snapshot.optBoolean("socketFixture")) {
      byte[] ticket = new byte[16 * 1024];
      Arrays.fill(ticket, (byte) 'A');
      ticket[0] = 27; ticket[1] = 64;
      ticket[ticket.length - 3] = 29; ticket[ticket.length - 2] = 86; ticket[ticket.length - 1] = 0;
      return ticket;
    }
    return snapshot.getString("job").getBytes(java.nio.charset.StandardCharsets.UTF_8);
  }
}
