package android.net;

public class ConnectivityManager {
  public Network getActiveNetwork() { return new Network(); }
  public NetworkCapabilities getNetworkCapabilities(Network network) { return new NetworkCapabilities(); }
  public LinkProperties getLinkProperties(Network network) { return new LinkProperties(); }
}
