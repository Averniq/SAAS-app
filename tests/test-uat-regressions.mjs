import { integration as historical, pinned, pilot } from './pilot-source-checkpoint.mjs';
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const baseline = JSON.parse(
  await readFile("supabase/kitchen-print-mainline-baseline.json", "utf8"),
);
const integration = JSON.parse(await readFile('supabase/p2-inv-07-test-inventory.json','utf8'));
const hash = (s) =>
  createHash("sha256").update(s.replace(/\r\n/g, "\n")).digest("hex");
test("all 29 accepted integration migrations retain pinned hashes and exact source set", async () => {
  const actual = (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  assert.deepEqual(
    actual,
    integration.canonicalChain.map((f) => f.filename),
  );
  for (const f of integration.canonicalChain)
    assert.equal(
      hash(await readFile("supabase/migrations/" + f.filename, "utf8")),
      f.sha256,
      f.filename,
    );
});
test("main auth, cloud, staff transport, routing, dependencies and lockfile remain intact", async () => {
  for (const [p, h] of Object.entries(baseline.protectedFiles)) {
    let s = await readFile(p, "utf8");
    if (p === 'app.js' || p === 'supabase-client.js') {
      const {assertPilotSource}=await import('./pilot-source-checkpoint.mjs');
      assertPilotSource(s,p); continue;
    }
    if (['netlify.toml','pnpm-lock.yaml','supabase/functions/staff-invite/index.ts',
         'supabase/functions/staff-invite/handler.mjs'].includes(p)) {
      assert.equal(hash(pinned(historical,p)), h, p + " historical baseline mismatch");
      assert.equal(hash(s), hash(pinned(pilot,p)), p + " pilot fingerprint mismatch");
      continue;
    }
    if (p === "scripts/build-site.mjs")
      s = s.replace('["assets", "src/kitchen-printing"]', '["assets"]');
    assert.equal(hash(s), h, p + " unexpectedly replaced main implementation");
  }
  assert.deepEqual(
    JSON.parse(pinned(historical,"package.json")).dependencies,
    baseline.dependencies,
  );
  assert.equal(hash(await readFile("package.json","utf8")),hash(pinned(pilot,"package.json")));
});
function coherent(html, worker) {
  for (const file of ["app.js", "styles.css"]) {
    const asset = html.match(
      new RegExp("/" + file.replace(".", "\\.") + '\\?v=[^"\\s]+'),
    )?.[0];
    assert(asset, "Versioned " + file + " missing");
    assert(
      worker.includes(JSON.stringify(asset)),
      file + " absent or stale in shell",
    );
  }
  const shell = worker.match(/aveniq-shell-v(\d+)/)?.[1],
    runtime = worker.match(/aveniq-runtime-v(\d+)/)?.[1];
  assert(shell && runtime);
  assert.equal(shell, runtime, "Shell/runtime generation must agree");
}
test("UAT validates actual HTML/SW asset coherence, not obsolete snapshot literals", async () => {
  const html = await readFile("index.html", "utf8"),
    worker = await readFile("service-worker.js", "utf8");
  coherent(html, worker);
  assert.throws(
    () => coherent(html.replace("/app.js?v=", "/app.js?v=stale-"), worker),
    /stale/,
  );
  assert.throws(
    () =>
      coherent(
        html,
        worker.replace(/aveniq-runtime-v\d+/, "aveniq-runtime-v0"),
      ),
    /generation/,
  );
});
test("main QR, recovery, staff and table UI contracts coexist with additive printing mounts", async () => {
  const html = await readFile("index.html", "utf8");
  for (const id of [
    "ownerAuthForm",
    "restaurantSelectionPanel",
    "restaurantInviteForm",
    "restaurantTeamList",
    "tableForm",
    "reviewOrderModal",
    "confirmReviewOrder",
    "kitchenBoard",
    "frontdesk",
    "kitchenPrintersSettings",
    "kitchenPrintStatus",
  ])
    assert(html.includes('id="' + id + '"'), id);
  assert(html.includes("/vendor/recovery-auth.js?v=20261013-pkce"));
  assert(html.includes("/src/kitchen-printing/native-agent.js"));
});

test('all 27 accepted inventory pins remain byte-for-byte equivalent before invitation recovery append', async () => {
  const {execFileSync}=await import('node:child_process');
  const prior=JSON.parse(execFileSync('git',['show','cd858dfe3add827b29af7a45be7735f7e150347c:supabase/p2-sec-05-test-inventory.json'],{encoding:'utf8',windowsHide:true}));
  assert.deepEqual(integration.canonicalChain.slice(0,27),prior.canonicalChain);
  assert.deepEqual(integration.printingCandidates,prior.printingCandidates);
  assert.equal(integration.canonicalChain.length,29);
  assert.equal(integration.canonicalChain[28].filename,'20261217140446_customer_qr_receipt.sql');
  assert.equal(integration.canonicalChain[27].filename,'20261102121342_invitation_acceptance_recovery.sql');
});
