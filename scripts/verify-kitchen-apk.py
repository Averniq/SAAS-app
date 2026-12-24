"""Check a hosted Kitchen APK against its independent build policy, without logging configuration."""
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path


def require(ok):
    if not ok:
        raise ValueError("Invalid Kitchen asset")


def single_asset(apk, path):
    require(apk.namelist().count(path) == 1 and apk.getinfo(path).file_size <= 16384)
    return apk.read(path).decode("utf-8")


def verify(filename, policy_file, environment):
    policy = json.loads(Path(policy_file).read_text(encoding="utf-8-sig"))
    require(environment in ("preview", "production") and policy["environment"] == environment)
    require(policy["approved"] is True)
    with zipfile.ZipFile(filename) as apk:
        raw = single_asset(apk, "assets/kitchen-backend.json")
        source = single_asset(apk, "assets/public/supabase-config.js")
    prefix = ("// Generated at build time from AVENIQ_SUPABASE_URL and AVENIQ_SUPABASE_PUBLISHABLE_KEY; "
              "safe for browser delivery.\nwindow.TABLEORDER_SUPABASE = ")
    require(source.startswith(prefix) and source.endswith(";\n"))
    web = json.loads(source[len(prefix):-2])
    url, key = web["url"], web["publishableKey"]
    require(re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key))
    ref = policy["supabase"]["projectRef"]
    require(re.fullmatch(r"[a-z0-9]+", ref) and url == f"https://{ref}.supabase.co")
    identity = dict(origin=url, projectRef=ref, publicKeySha256=hashlib.sha256(key.encode()).hexdigest())
    require(policy["native"] == policy["supabase"] == identity)
    native = dict(url=url, publishableKey=key)
    public = dict(native, restaurantSlug="", staffUsername="", staffEmail="")
    require(raw == json.dumps(native, separators=(",", ":")) + "\n")
    require(source == prefix + json.dumps(public, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    try:
        verify(*sys.argv[1:])
    except (OSError, KeyError, TypeError, ValueError, RuntimeError, zipfile.BadZipFile):
        sys.exit("FAIL Kitchen APK binding. Check APK, approved policy and preview/production target.")
    print("PASS Kitchen APK native and web binding")
