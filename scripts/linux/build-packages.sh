#!/usr/bin/env bash
# The part of scripts/linux/build.sh that runs inside the container, from the source's root.
set -euo pipefail

ROOT="$PWD"
BIN="$ROOT/apps/desktop/src-tauri/resources/bin"
TARGET="${CARGO_TARGET_DIR:-$ROOT/apps/desktop/src-tauri/target}"
BUNDLE="$TARGET/release/bundle"

cd "$ROOT/apps/desktop"
pnpm install --frozen-lockfile
node scripts/fetch-engines.mjs
# Written only now, so an engine build that was cut off starts again.
echo "$ENGINE_RECIPE" > "$(dirname "$EDITFILES_ENGINE_SOURCES")/recipe"

if [ "${1:-}" = "--test" ]; then
  python3 "$ROOT/scripts/verify-pnpm-licenses.py"
  pnpm check
  pnpm test
  export EDITFILES_FFMPEG="$BIN/ffmpeg" EDITFILES_BSDTAR="$BIN/bsdtar" EDITFILES_TYPST="$BIN/typst"
  cargo test --locked --manifest-path src-tauri/Cargo.toml
  for core in pdf table text office archive image qr; do
    # Each core is a project of its own, so it gets its own folder too.
    CARGO_TARGET_DIR="$TARGET/core-$core" cargo test --manifest-path "$ROOT/crates/core-$core/Cargo.toml"
  done
fi

# Packages of an earlier version would be audited and copied along.
rm -rf -- "${BUNDLE:?}/deb" "${BUNDLE:?}/rpm" "${BUNDLE:?}/appimage"
# The AppImage brings Ubuntu's GStreamer plugins along, but not their copyright files.
notices="$(python3 -c '
import json, pathlib
files = {str(path): str(path) for path in pathlib.Path("/usr/share/doc").glob("gstreamer1.0-*/copyright")}
print(json.dumps({"bundle": {"linux": {"appimage": {"files": files}}}}))')"
pnpm tauri build --config "$notices"

cd "$ROOT"
python3 scripts/audit-linux-release.py "$BUNDLE"
python3 scripts/smoke-linux-release.py "$BUNDLE"
