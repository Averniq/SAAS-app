import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";

// Only test fixtures are substituted. Worker, run fencing and journal compile verbatim.
const root = process.cwd();
const mode = process.argv.includes("--baseline") ? "baseline" : "candidate";
const red = process.argv.includes("--require-drain");
const wallClockIdle = process.argv.includes("--wall-clock-idle");
const loopback = process.argv.includes("--loopback");
if (loopback && (mode !== "candidate" || wallClockIdle || red)) throw Error("--loopback requires candidate mode");
const home = os.homedir();
const javaHome = process.env.JAVA_HOME || path.join(
  home,
  "Documents/aveniq-saas/.pnpm-store/kitchen-android/jdk/jdk-21.0.12.1+1",
);

async function files(dir) {
  const all = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = path.join(dir, entry.name);
    if (entry.isDirectory()) all.push(...await files(name));
    else all.push(name);
  }
  return all;
}

const jars = (await files(path.join(
  home,
  ".gradle/caches/modules-2/files-2.1/org.json/json",
))).filter((name) => name.endsWith(".jar"));
assert.ok(jars.length, "Cached org.json JAR required; JAVA_HOME may select another JDK21+");
const jar = jars.sort().at(-1);
const out = path.join(root, ".local-print/native-drain", loopback ? "loopback" : mode);
await mkdir(out, { recursive: true });
const sourceRoot = "android/app/src/main/java/com/aveniq/kitchen/printing";
const copied = [];
const productionSources = ["PrintAgent.java", "RunGuard.java", "FaultCheckpoint.java", "AttemptJournal.java"];
if (loopback) productionSources.push("TcpPrinter.java");
for (const name of productionSources) {
  let source;
  if (mode === "baseline") {
    const result = spawnSync("git", ["show", `c890fd1:${sourceRoot}/${name}`], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    source = result.stdout;
  } else {
    source = await readFile(path.join(root, sourceRoot, name), "utf8");
  }
  const target = path.join(out, name);
  await writeFile(target, source);
  copied.push(target);
}
const fixture = (await files(path.join(root, "tests/kitchen-printing/native-drain")))
  .filter((name) => name.endsWith(".java") && !(loopback && ["TcpPrinter.java", "Context.java"].includes(path.basename(name))));
if (loopback) fixture.push(...(await files(path.join(root, "tests/kitchen-printing/native-socket"))).filter(name => name.endsWith(".java")));
const compile = spawnSync(
  path.join(javaHome, "bin/javac.exe"),
  ["-cp", jar, "-d", out, ...copied, ...fixture],
  { cwd: root, encoding: "utf8" },
);
assert.equal(compile.status, 0, compile.stderr || compile.error?.message);
if (loopback) {
  const { qualifyPrinterSocket } = await import("../tests/kitchen-printing/qualify-printer-socket.mjs");
  await qualifyPrinterSocket(path.join(javaHome, "bin/java.exe"), out + path.delimiter + jar);
} else {
  const mainClass = wallClockIdle ? "WallClockIdleHarness" : "NativeDrainHarness";
  const run = spawnSync(
    path.join(javaHome, "bin/java.exe"),
    [
      `-Dcandidate=${mode === "candidate" || red}`,
      "-cp", out + path.delimiter + jar,
      `com.aveniq.kitchen.printing.${mainClass}`,
    ],
    { cwd: root, encoding: "utf8", timeout: 75000 },
  );
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  if (run.status === 0) {
    if (wallClockIdle) {
      const evidence = path.join(root, "docs/evidence/p2-print-01");
      await mkdir(evidence, { recursive: true });
      await writeFile(path.join(evidence, `idle-wall-clock-${mode}.json`), run.stdout);
    } else {
      await writeFile(path.join(out, "results.json"), run.stdout);
    }
  }
  process.exitCode = run.status ?? 1;
}
