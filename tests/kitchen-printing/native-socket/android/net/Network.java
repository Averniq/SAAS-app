package android.net;

import java.net.Socket;

public class Network {
  public void bindSocket(Socket socket) {
    // The host JVM has no Android Wi-Fi routing API. Only the loopback fixture is eligible.
    if (socket.isConnected()) throw new IllegalStateException("Socket already connected");
  }
}
