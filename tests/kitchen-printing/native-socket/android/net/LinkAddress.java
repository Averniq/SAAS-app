package android.net;

import java.net.InetAddress;
import java.net.UnknownHostException;

public class LinkAddress {
  public InetAddress getAddress() throws UnknownHostException {
    return InetAddress.getByAddress(new byte[]{127, 0, 0, 1});
  }
  public int getPrefixLength() { return 8; }
}
