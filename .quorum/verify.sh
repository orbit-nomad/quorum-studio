#!/usr/bin/env bash
#
# Quorum Studio workspace verification.
# Hooked from workflows/default-six-agent.yaml as ./.quorum/verify.sh.
#
# Runs:
#   npm run typecheck
#   npm test
#   swift build --package-path apple
#   swift test  --package-path apple
#
# The two SwiftPM flags below are environment guards, not product changes:
#   --disable-sandbox
#     Streaming SwiftPM's manifest sandbox cannot run inside the DSH file
#     sandbox (sandbox-exec returns "Operation not permitted"). We only add
#     the flag when sandbox-exec is actually unavailable. On a normal macOS
#     developer shell the commands run unmodified.
#   -Xswiftc -load-plugin-library .../libTestingMacros.dylib
#     Some Command Line Tools installs ship the Swift Testing macro plugin
#     but SwiftPM does not add it to the compiler invocation, so `@Test`
#     fails with "plugin for module 'TestingMacros' not found". We add the
#     plugin only when it exists in the selected toolchain.
#
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v npm >/dev/null 2>&1; then
  echo "verify: npm is not installed" >&2
  exit 127
fi
if ! command -v swift >/dev/null 2>&1; then
  echo "verify: swift is not installed" >&2
  exit 127
fi

SWIFT_BUILD_ARGS=(build --package-path apple)
SWIFT_TEST_ARGS=(test --package-path apple)

if command -v sandbox-exec >/dev/null 2>&1; then
  if ! sandbox-exec -p '(version 1)(allow default)' /usr/bin/true >/dev/null 2>&1; then
    SWIFT_BUILD_ARGS+=(--disable-sandbox)
    SWIFT_TEST_ARGS+=(--disable-sandbox)
  fi
else
  SWIFT_BUILD_ARGS+=(--disable-sandbox)
  SWIFT_TEST_ARGS+=(--disable-sandbox)
fi

SWIFT_BIN="$(xcrun --find swift 2>/dev/null || command -v swift)"
SWIFT_PLUGIN_DIR="$(cd -- "$(dirname -- "$SWIFT_BIN")/../lib/swift/host/plugins/testing" 2>/dev/null && pwd || true)"
# This omission is a Command Line Tools/SwiftPM integration quirk. Do not add
# the flag on a full Xcode toolchain, where SwiftPM already loads the plugin.
if [[ "$(xcode-select -p 2>/dev/null || true)" == *"/CommandLineTools"* && -n "$SWIFT_PLUGIN_DIR" && -f "$SWIFT_PLUGIN_DIR/libTestingMacros.dylib" ]]; then
  SWIFT_TEST_ARGS+=(-Xswiftc -load-plugin-library -Xswiftc "$SWIFT_PLUGIN_DIR/libTestingMacros.dylib")
fi

echo "==> npm run typecheck"
npm run typecheck

echo "==> npm test"
npm test

echo "==> swift ${SWIFT_BUILD_ARGS[*]}"
swift "${SWIFT_BUILD_ARGS[@]}"

echo "==> swift ${SWIFT_TEST_ARGS[*]}"
swift "${SWIFT_TEST_ARGS[@]}"

echo "verify: all checks passed"
