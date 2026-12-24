"""Synthetic APKs only. No Android SDK, network or real credentials needed."""
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path


class KitchenPackaging(unittest.TestCase):
    def test_packaged_binding(self):
        tool = Path(__file__).resolve().parents[1] / "scripts/verify-kitchen-apk.py"
        web = dict(url="https://fixture.supabase.co", publishableKey="sb_publishable_fixture")
        identity = dict(origin=web["url"], projectRef="fixture",
                        publicKeySha256=hashlib.sha256(web["publishableKey"].encode()).hexdigest())
        policy = dict(environment="preview", approved=True, native=identity, supabase=identity)
        prefix = ("// Generated at build time from AVENIQ_SUPABASE_URL and AVENIQ_SUPABASE_PUBLISHABLE_KEY; "
                  "safe for browser delivery.\nwindow.TABLEORDER_SUPABASE = ")
        public = dict(web, restaurantSlug="", staffUsername="", staffEmail="")
        with tempfile.TemporaryDirectory() as tmp:
            apk, pin = Path(tmp)/"fixture.apk", Path(tmp)/"policy.json"
            pin.write_text(json.dumps(policy), encoding="utf-8")
            for name, native in [
                ("ok", web), ("production", web), ("missing", None), ("wrong origin", dict(web, url="https://other.supabase.co")),
                ("wrong key", dict(web, publishableKey="sb_publishable_other")),
                ("extra field", dict(web, password="private-fixture")),
                ("wrong environment", web), ("missing web", web)
            ]:
                with self.subTest(name=name):
                    with zipfile.ZipFile(apk, "w") as z:
                        if native:
                            z.writestr("assets/kitchen-backend.json", json.dumps(native, separators=(",", ":")) + "\n")
                        if name != "missing web":
                            z.writestr("assets/public/supabase-config.js",
                                       prefix + json.dumps(public, separators=(",", ":")) + ";\n")
                    env = "production" if name in ("production", "wrong environment") else "preview"
                    pin.write_text(json.dumps(dict(policy, environment="production" if name == "production" else "preview")), encoding="utf-8")
                    result = subprocess.run([sys.executable, "-B", tool, apk, pin, env],
                                            capture_output=True, text=True)
                    self.assertEqual(result.returncode, 0 if name in ("ok", "production") else 1)
                    for value in ("sb_publishable_", "private-fixture", "supabase.co"):
                        self.assertNotIn(value, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
