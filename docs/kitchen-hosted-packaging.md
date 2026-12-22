# Hosted Kitchen APK packaging

Capacitor sync copies the web distribution. It does not generate the native PrintApi configuration. Run these steps in a clean, separate build directory per target. Keep policies, credentials and build output outside version control.

1. Verify the approved web distribution, sync Android and confirm the target identity. Supply independent environment-specific observed and policy files as required by validate-operational-config.mjs. Pin the public key digest and native identity. Never copy a credential vault into assets.
2. After the final sync and before Gradle, run one command below. The default requires Production. Preview requires explicit opt-in and a matching preview policy. An existing native file stops preparation. Use a clean directory instead of replacing it.
3. From android run ./gradlew :app:assembleDebug -PkitchenPolicy=/absolute/path/to/preview-policy.json for Staging or ./gradlew :app:assembleRelease -PkitchenPolicy=/absolute/path/to/production-policy.json for unsigned Production. On Windows use gradlew.bat and the full Windows path. These tasks verify the finished archive. CI tests synthetic fixtures. For an exported artifact repeat the standalone check below. Never patch a completed APK.
4. Require a successful finished-package check below for the corresponding target before accepting, signing or installing any artifact. A missing, duplicate, stale, noncanonical or mismatched hosted configuration fails the check. This standalone gate covers the two hosted configuration files only. Separately check the public asset manifest, application ID, version, signer and whole-file SHA-256. Record new checksums on every rebuild. Do not reuse old signature approvals.

## Staging
```
node scripts/prepare-kitchen-assets.mjs observed.json policy.json --preview
# Assemble debug in android, then from the project root
python -B scripts/verify-kitchen-apk.py android/app/build/outputs/apk/debug/app-debug.apk policy.json preview
```

## Production build only
```
node scripts/prepare-kitchen-assets.mjs observed.json policy.json
# Assemble unsigned release in android, then from the project root
python -B scripts/verify-kitchen-apk.py android/app/build/outputs/apk/release/app-release-unsigned.apk policy.json production
```

## Offline checks
```
node --test tests/test-kitchen-release-assets.mjs tests/test-operational-config.mjs
python -B tests/test-kitchen-apk.py
```

The APK check uses Python 3 standard library and the hosted public configuration format with an sb_publishable_ key. Local emulator fixtures use their own build path. No command here approves a deployment.
