package com.aveniq.kitchen.printing;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.*;

@CapacitorPlugin(name = "KitchenPrint")
public class KitchenPrintPlugin extends Plugin {
  private PrintAgent agent;
  private String loadError;
  private final ExecutorService commands = Executors.newSingleThreadExecutor();

  @Override
  public void load() {
    try {
      agent = new PrintAgent(getContext());
    } catch (Exception e) {
      loadError = "Native printing configuration unavailable";
    }
  }

  private void fromLocalApp(PluginCall call, Runnable action) {
    // Capacitor calls plugins on a worker thread. Only the WebView thread can read its URL.
    getBridge().executeOnMainThread(() -> {
      if (agent == null || commands.isShutdown()) {
        call.reject(loadError == null ? "PRINT_AGENT_UNAVAILABLE" : loadError);
        return;
      }
      String url = getBridge().getWebView().getUrl();
      if (url == null || !(url.equals("https://localhost") || url.startsWith("https://localhost/"))) {
        call.reject("LOCAL_APP_ORIGIN_REQUIRED");
        return;
      }
      action.run();
    });
  }

  @PluginMethod
  public void setSession(PluginCall call) {
    fromLocalApp(call, () -> {
      // Capacitor decodes JSON integers as Integer or Long depending on magnitude.
      long expiresAt = call.getLong("expiresAt", call.getInt("expiresAt", 0).longValue());
      agent.session(
          call.getString("accessToken", ""),
          expiresAt,
          call.getString("operatorId", ""),
          call.getString("restaurantId", ""));
      call.resolve();
    });
  }

  @PluginMethod
  public void beginPairing(PluginCall call) {
    fromLocalApp(call, () -> commands.execute(() -> {
      try {
        call.resolve(JSObject.fromJSONObject(agent.pair(
            call.getString("restaurantId", ""),
            call.getString("deviceName", "Kitchen tablet"))));
      } catch (Exception e) {
        call.reject("PAIRING_REQUEST_FAILED: " + e.getMessage());
      }
    }));
  }

  @PluginMethod
  public void activatePairing(PluginCall call) {
    fromLocalApp(call, () -> commands.execute(() -> {
      try {
        agent.activate(call.getString("pairingId", ""));
        call.resolve();
      } catch (Exception e) {
        call.reject("PAIRING_ACTIVATION_FAILED: " + e.getMessage());
      }
    }));
  }

  @PluginMethod
  public void start(PluginCall call) {
    fromLocalApp(call, () -> {
      agent.start();
      call.resolve();
    });
  }

  @PluginMethod
  public void stop(PluginCall call) {
    fromLocalApp(call, () -> {
      agent.logout();
      call.resolve();
    });
  }

  @PluginMethod
  public void getStatus(PluginCall call) {
    fromLocalApp(call, () -> commands.execute(() -> {
      try {
        call.resolve(JSObject.fromJSONObject(agent.status()));
      } catch (Exception e) {
        call.reject("PRINT_STATUS_UNAVAILABLE");
      }
    }));
  }

  @Override
  protected void handleOnPause() {
    if (agent != null) agent.foreground(false);
  }

  @Override
  protected void handleOnResume() {
    if (agent != null) agent.foreground(true);
  }

  @Override
  protected void handleOnDestroy() {
    if (agent != null) agent.destroy();
    commands.shutdownNow();
  }
}
