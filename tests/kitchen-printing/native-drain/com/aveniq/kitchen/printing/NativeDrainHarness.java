package com.aveniq.kitchen.printing;

import java.lang.reflect.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public final class NativeDrainHarness {
  static final List<String> passed=new ArrayList<>();
  static final boolean candidate=Boolean.getBoolean("candidate");
  static void check(boolean value,String message) { if(!value)throw new AssertionError(message); }
  static void field(PrintAgent a,String name,Object value) throws Exception {
    Field f=PrintAgent.class.getDeclaredField(name); f.setAccessible(true);f.set(a,value);
  }
  static PrintAgent agent(Sim s) throws Exception {
    PrintAgent a=new PrintAgent(s.context); a.session("synthetic",Long.MAX_VALUE,"staff","restaurant");
    field(a,"enabled",true); field(a,"heartbeat",System.currentTimeMillis()); return a;
  }
  static void tick(PrintAgent a) throws Exception {
    Method m=PrintAgent.class.getDeclaredMethod("safeTick");m.setAccessible(true);m.invoke(a);
  }
  static Sim sim(int jobs) { Server b=new Server();b.add(jobs);return new Sim(b,"device-a"); }
  static void pass(String name) { passed.add(name); }
  static void freshAndBounds() throws Exception {
    Sim s=sim(30);PrintAgent a=agent(s);tick(a);
    check(s.claimed.size()==(candidate?10:1),"bounded fresh ACK burst: expected "+(candidate?10:1)+", got "+s.claimed.size());
    check(s.server.physical.size()==s.claimed.size(),"one send per claim");
    check(!s.disk.containsKey("attempt"),"fresh ACK clears journal");a.destroy();pass(candidate?"fresh ACK burst and ten-job bound":"baseline single-job turn");
    s=sim(30);a=agent(s);s.finishDelay=2100;tick(a);
    check(s.claimed.size()==1,"time budget does not start a second job after slow completion");a.destroy();pass("monotonic budget stops after in-flight slow job");
  }
  static void stopStates() throws Exception {
    for(String outcome:List.of("uncertain","not_sent")) {
      Sim s=sim(20);s.sendOutcome=outcome;PrintAgent a=agent(s);tick(a);
      check(s.claimed.size()==1,"stop after "+outcome);a.destroy();pass("stop after TCP "+outcome);
    }
    for(String ack:List.of("uncertain","retry_wait","failed")) {
      Sim s=sim(20);s.ackState=ack;PrintAgent a=agent(s);tick(a);
      check(s.claimed.size()==1,"stop after ACK "+ack);a.destroy();pass("stop after ACK "+ack);
    }
    for(String error:List.of("PRINT_CLAIM_NOT_CURRENT","PRINT_LEASE_EXPIRED","PRINT_CONFIG_OR_AUTH_CHANGED")) {
      Sim s=sim(20);s.beginError=error;PrintAgent a=agent(s);tick(a);
      check(s.claimed.size()==1 && s.server.physical.isEmpty(),"fence prevents send: "+error);
      check(!s.disk.containsKey("attempt"),"stale prepared cleared");a.destroy();pass(error);
    }
    for(String local:List.of("uncertain","not_sent")) {
      Sim mismatch=sim(20);mismatch.sendOutcome=local;mismatch.ackState="transmitted";
      PrintAgent target=agent(mismatch);tick(target);
      check(mismatch.claimed.size()==1,"local "+local+" cannot authorize continuation");target.destroy();pass("local "+local+" stops despite transmitted ACK");
    }
    Sim s=sim(20);s.offline=true;PrintAgent a=agent(s);tick(a);
    check(s.calls("claim_kitchen_printer_job")==1 && s.server.physical.isEmpty(),"disconnect no hot loop");
    a.destroy();pass("network disconnect ends turn");
    s=sim(20);s.ackError="NETWORK_UNAVAILABLE";a=agent(s);tick(a);
    check(s.claimed.size()==1 && s.disk.containsKey("attempt"),"ACK network failure retains journal and stops");
    a.destroy();pass("ACK exception retains journal");
  }
  static void unicodeDiagnostics() throws Exception {
    for (String message : List.of("Printer 🧾 error", "A".repeat(119) + "🧾Z")) {
      Sim sim = sim(1);
      sim.beginError = message;
      PrintAgent worker = agent(sim);
      try {
        tick(worker);
        JSONObject status = worker.status();
        check("Attention Required".equals(status.getString("state")), "error remains visible");
        check(status.getString("message").equals(message.startsWith("Printer")
            ? "Printer   error" : "A".repeat(119) + " "), "display filters and truncates diagnostic");
        check(sim.server.physical.isEmpty(), "failed begin never prints");
        sim.beginError = null;
        sim.server.add(1);
        tick(worker);
        tick(worker);
        check(sim.server.physical.equals(List.of("job-2")), "worker can reconcile pending uncertainty and poll again");
      } finally {
        worker.destroy();
      }
    }
    pass("supplementary Unicode in API diagnostics cannot stop the worker loop");
  }
  static void lifecycle() throws Exception {
    for(String action:List.of("stop","background","restart","foreground-cycle","account","expired")) {
      Sim s=sim(20);PrintAgent a=agent(s);final PrintAgent target=a;final Sim fixture=s;
      s.afterFinish=()-> {
        try {
          switch(action) {
            case "stop" -> target.stop();
            case "background" -> target.foreground(false);
            case "restart" -> {target.stop();field(target,"enabled",true);}
            case "foreground-cycle" -> {target.foreground(false);target.foreground(true);}
            case "account" -> target.session("other",Long.MAX_VALUE,"other","other");
            case "expired" -> fixture.valid=false;
          }
        }catch(Exception e){throw new RuntimeException(e);}
      };
      tick(a);check(s.claimed.size()==1,"no new claim after lifecycle "+action);a.destroy();pass("lifecycle "+action);
    }
    Sim s=sim(20);PrintAgent a=agent(s);field(a,"enabled",false);tick(a);
    check(s.calls.isEmpty(),"disabled no requests");a.destroy();pass("disabled idle");
    s=sim(20);a=agent(s);a.foreground(false);tick(a);
    check(s.calls.isEmpty(),"background no requests");a.destroy();pass("background idle");
    s=sim(20);a=agent(s);s.valid=false;tick(a);
    check(s.calls.isEmpty(),"invalid session no requests");a.destroy();pass("expired idle");
  }
  static void recovery() throws Exception {
    Sim s=sim(20);PrintAgent a=agent(s);s.loseAck=true;tick(a);
    check(s.claimed.size()==1 && s.server.physical.size()==1 && s.disk.containsKey("attempt"),"lost ACK persists");
    a.destroy();a=agent(s);tick(a);
    check(s.claimed.size()==1 && s.server.physical.size()==1 && !s.disk.containsKey("attempt"),"restart reconciles no resend or extra claim");
    tick(a);check(s.claimed.size()>1,"subsequent poll resumes");a.destroy();pass("server-committed lost ACK restart no resend");
    for(String phase:List.of("prepared","consumed")) {
      s=sim(20);String job=s.server.jobs.remove();s.server.owner.put(job,s.id);
      s.disk.put("attempt",new JSONObject().put("jobId",job).put("claimToken",s.id+":"+job)
          .put("attemptId","stable").put("phase",phase).put("deviceId",s.id));
      a=agent(s);tick(a);
      check(s.claimed.isEmpty() && s.server.physical.isEmpty(),"recover "+phase+" does not send or continue");
      check(s.server.outcomes.get(job).equals("uncertain"),"restart unknown outcome quarantined");a.destroy();pass("restart "+phase+" quarantines without send");
    }
    for(String phase:List.of("prepared","consumed")) {
      s=sim(20);String job=s.server.jobs.remove();
      s.disk.put("attempt",new JSONObject().put("jobId",job).put("claimToken","stale")
          .put("attemptId","stable").put("phase",phase).put("deviceId",s.id));
      a=agent(s);tick(a);
      check(s.claimed.isEmpty() && s.server.physical.isEmpty(),"stale recovery never resumes output");
      check(s.disk.containsKey("attempt")==phase.equals("consumed"),"only unconsumed stale journal can clear");
      a.destroy();pass("stale "+phase+" recovery journal fencing");
    }
    s=sim(20);s.disk.put("attempt",new JSONObject().put("deviceId","other-device"));a=agent(s);tick(a);
    check(s.calls.isEmpty() && s.disk.containsKey("orphan-attempts"),"orphan archived without requests");a.destroy();pass("foreign-device journal archive stops drain");
  }
  static void concurrency() throws Exception {
    Server server=new Server();server.add(100);Sim left=new Sim(server,"left"),right=new Sim(server,"right");
    PrintAgent a=agent(left),b=agent(right);
    ExecutorService pool=Executors.newFixedThreadPool(2);
    try {
      for(int i=0;i<100 && server.physical.size()<100;i++) {
        Future<?> f=pool.submit(()->{try{tick(a);}catch(Exception e){throw new RuntimeException(e);}});
        Future<?> g=pool.submit(()->{try{tick(b);}catch(Exception e){throw new RuntimeException(e);}});
        f.get();g.get();
      }
      check(server.physical.size()==100 && new HashSet<>(server.physical).size()==100,"concurrent devices no duplicate send");
      check(left.claimed.size()+right.claimed.size()==100,"one device owns each claim");
    }finally{pool.shutdownNow();a.destroy();b.destroy();}
    pass("two concurrent devices 100 jobs, unique fenced owners and sends (server double)");
  }
  static JSONObject idle() throws Exception {
    Sim s=sim(0);PrintAgent a=agent(s);int probes=0;
    // Drive 60 seconds of scheduler time without sleeping. Preserve real worker heartbeat logic,
    // moving its stored timestamp by each virtual four-second interval.
    long elapsed=0;
    for(int i=0;i<15;i++) {
      if(i>0) {
        Field f=PrintAgent.class.getDeclaredField("heartbeat");f.setAccessible(true);f.setLong(a,f.getLong(a)-4000);
      }
      tick(a);elapsed+=4000;
    }
    check(s.calls("claim_kitchen_printer_job")==15,"idle one claim per fixed-delay cycle");
    check(s.calls("heartbeat_kitchen_print_device")==4,"two heartbeats each 24 seconds after cached initial heartbeat");
    a.destroy();pass("idle 60s: 15 claim RPCs and four heartbeat RPCs (warm start)");
    return new JSONObject().put("windowSeconds",60).put("claimRequests",15).put("heartbeatRequests",4)
      .put("note","warm heartbeat cached at t=0; cold start adds two initial heartbeat RPCs");
  }
  static JSONArray benchmark() throws Exception {
    JSONArray results=new JSONArray();
    for(int count:new int[]{1,10,50,100}) {
      Sim s=sim(count);PrintAgent a=agent(s);int turns=0;
      while(s.server.physical.size()<count) {
        tick(a);turns++;
        if(s.server.physical.size()<count)s.virtualMillis+=4000;
      }
      results.put(new JSONObject().put("jobs",count).put("pollTurns",turns)
        .put("firstClaimMs",s.claimTimes.get(0)).put("lastClaimMs",s.claimTimes.get(count-1))
        .put("finalAckMs",s.ackTimes.get(count-1)).put("turnCompletionMs",s.virtualMillis)
        .put("claimRequests",s.calls("claim_kitchen_printer_job")));
      a.destroy();
    }
    return results;
  }
  public static void main(String[] args) throws Exception {
    freshAndBounds();stopStates();
    if (candidate) unicodeDiagnostics();
    lifecycle();recovery();concurrency();JSONObject idle=idle();
    System.out.println(new JSONObject().put("mode",candidate?"candidate":"baseline")
      .put("passed",new JSONArray(passed)).put("benchmarks",benchmark()).put("idle",idle)
      .put("scope","actual PrintAgent/RunGuard/AttemptJournal JVM execution; fake API/TCP/store and fenced server, virtual 10ms/RPC + 20ms/send, phase-zero initial poll; no Android/SQL/hardware proof").toString(2));
  }
}
