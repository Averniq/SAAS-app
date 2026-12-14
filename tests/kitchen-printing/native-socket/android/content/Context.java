package android.content;

import android.content.pm.ApplicationInfo;
import android.net.ConnectivityManager;

public class Context {
  public static final String CONNECTIVITY_SERVICE = "connectivity";
  public Object fixture;
  public ApplicationInfo getApplicationInfo() { return new ApplicationInfo(); }
  public Object getSystemService(String name) {
    if (!CONNECTIVITY_SERVICE.equals(name)) throw new IllegalArgumentException(name);
    return new ConnectivityManager();
  }
}
