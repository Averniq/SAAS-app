package com.aveniq.kitchen.printing;

// Host-test route policy. The production private-LAN policy excludes loopback.
final class LanDestination {
  static void validate(String ip, int port) {
    if (!"127.0.0.1".equals(ip) || port < 1024 || port > 65535 || port != Integer.getInteger("fixture.port", -1))
      throw new IllegalArgumentException("Only the test's loopback socket is permitted");
  }
  static boolean sameSubnet(String ip, String local, int prefix) {
    return "127.0.0.1".equals(ip) && ip.equals(local) && prefix == 8;
  }
}
