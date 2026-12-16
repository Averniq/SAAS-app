# Native drain host harness

Run from the isolated worktree root:

- `node scripts/test-kitchen-native-drain.mjs --baseline` compiles the worker from committed printing baseline `c890fd1`.
- `node scripts/test-kitchen-native-drain.mjs --baseline --require-drain` runs the new continuation assertion against the baseline and must fail with expected 10, got 1.
- `node scripts/test-kitchen-native-drain.mjs` compiles the current worker and requires a ten-job bound.

The harness compiles the actual `PrintAgent`, `RunGuard`, `FaultCheckpoint`, and `AttemptJournal` source. Android Context, PrintApi, DeviceStore, TCP transport, encoder and server are test-only doubles. It uses JDK21 from JAVA_HOME (with the existing project tool cache as fallback), and a cached org.json JAR from the user's Gradle cache. No dependency download, backend connection, emulator access or APK installation occurs.

Tests invoke private `safeTick` by reflection with `enabled` set directly. This avoids starting the real scheduler or introducing scheduler races. Count, lifecycle generation, local and acknowledged outcomes, disconnect, committed-but-lost acknowledgement, prepared/consumed journal recovery, orphan archive, and simultaneous two-device ownership are assertions on real worker control flow. The time-budget assertion uses one real 2100ms delayed acknowledgement and verifies the worker does not start a second claim afterward. An in-flight operation is allowed to finish; the time budget does not preempt it.

The backend double serializes claims and models exclusive device/claim-token ownership and immutable acknowledged outcomes. It is not a substitute for PostgreSQL RPC, RLS or lease testing. DeviceStore copies JSON across worker instances, preserving test state; it does not test Android keystore/filesystem persistence or process death. TCP is modeled and does not prove real socket or paper delivery.

Benchmarks drive real worker turns but use virtual service time: 10ms per RPC, 20ms per send, 4000ms fixed delay between completed scheduled turns, first poll at time zero, heartbeat already cached. No busy-service time is subtracted from the actual monotonic production clock. Therefore the benchmark demonstrates removal of inter-job scheduling delay under fast-service conditions, not physical printer throughput. It records first/final claim and final acknowledgement separately. Different initial poll phases add 0–4 seconds to the first and final claim. Real deployments depend on network, printer and durable-storage latency; the two-second budget can reduce jobs per turn.

The idle experiment drives fifteen empty scheduled turns and ages the heartbeat field by four seconds between turns. Its 60-second warm-start window issues fifteen claim RPCs and four heartbeat RPCs (two RPCs at each 24-second heartbeat refresh). A cold start adds two initial heartbeat RPCs. This is request-count evidence from actual empty-queue control flow, not a wall-clock network trace. The scheduler's four-second fixed delay remains in production source.

Results are written to ignored `.local-print/native-drain/{baseline,candidate}/results.json`.

## Loopback socket and lost acknowledgement

Run `node scripts/test-kitchen-native-drain.mjs --loopback` for the complete-write and partial-write cases. It compiles the current Android `TcpPrinter` alongside the production worker and journal. The test-only Android route and destination classes permit only the ephemeral IPv4 loopback endpoint. The host JVM uses its actual socket implementation. The 16 KiB ticket, server API and persistence are synthetic. The [Atlas printing report](../../../docs/project-management/atlas-2026-11-30/PRINTING-SOCKET.md) records the simulator, duplicate-send and hardware evidence boundaries.

## Optional real wall-clock idle count

Run `node scripts/test-kitchen-native-drain.mjs --baseline --wall-clock-idle` and `node scripts/test-kitchen-native-drain.mjs --wall-clock-idle` in separate processes. Each experiment starts the actual worker with `PrintAgent.start()`, waits sixty wall-clock seconds, then stops/destroys it and waits for executor termination before reading counts. The queue is empty and heartbeat initially warm. This executes the real four-second scheduled executor with fake API/transport/store; it records API-double request counts, not HTTP traffic. Boundary jitter permits fourteen to sixteen claims per run; compare the resulting baseline/candidate counts with at most one difference. Exact elapsed time and counts are saved in `docs/evidence/p2-print-01/idle-wall-clock-{baseline,candidate}.json`.
