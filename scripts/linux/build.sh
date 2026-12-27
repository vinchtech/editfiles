#!/usr/bin/env bash
# Build the Linux packages (deb, rpm and AppImage) into dist/, on any x86_64 Linux computer
# with Podman or Docker. The build runs in the container of scripts/linux/Containerfile, on
# a copy of the source, so nothing in this folder changes except dist/.
#
#   scripts/linux/build.sh          build, audit and start the packages once
#   scripts/linux/build.sh --test   run every test first
#
# The copy, the engines and the compiled files are kept in EDITFILES_LINUX_CACHE
# (~/.cache/editfiles-linux-build), so a second build is much faster.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CACHE="${EDITFILES_LINUX_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/editfiles-linux-build}"
IMAGE="editfiles-linux-build"

if [ "$(uname -m)" != "x86_64" ]; then
  echo "The Linux packages are built on x86_64; this computer is $(uname -m)." >&2
  exit 1
fi
if command -v podman >/dev/null; then
  ENGINE=podman
elif command -v docker >/dev/null; then
  ENGINE=docker
else
  echo "Install Podman or Docker first." >&2
  exit 1
fi

"$ENGINE" build -t "$IMAGE" -f "$ROOT/scripts/linux/Containerfile" "$ROOT/scripts/linux"

# The source archive is made from this commit, and only if the build uses exactly that.
COMMIT=""
if [ -z "$(git -C "$ROOT" status --porcelain)" ]; then COMMIT="$(git -C "$ROOT" rev-parse HEAD)"; fi

# Copy the source: what git tracks plus new files, without what git ignores.
WORK="$CACHE/work"
mkdir -p "$WORK" "$CACHE/home"
cd "$ROOT"
git -c core.quotePath=false ls-files -co --exclude-standard | while IFS= read -r file; do
  if [ -e "$file" ]; then printf '%s\n' "$file"; fi
done | LC_ALL=C sort > "$CACHE/files.new"
if [ -f "$CACHE/files" ]; then
  # Files that were in the last copy and are gone from the source now.
  LC_ALL=C comm -23 "$CACHE/files" "$CACHE/files.new" | while IFS= read -r file; do
    rm -f -- "${WORK:?}/${file:?}"
  done
fi
rsync -a --files-from="$CACHE/files.new" ./ "$WORK/"
mv "$CACHE/files.new" "$CACHE/files"

# FFmpeg and bsdtar are built once and kept, with their source, until their recipe changes.
RECIPE="$(cd "$WORK" && cat scripts/build-ffmpeg.sh scripts/build-libarchive.sh scripts/linux/Containerfile \
  apps/desktop/scripts/engines.lock.json | sha256sum | cut -d' ' -f1)"
if [ "$(cat "$CACHE/engine-build/recipe" 2>/dev/null)" != "$RECIPE" ]; then
  rm -rf -- "${CACHE:?}/engine-build"
  rm -f -- "${WORK:?}/apps/desktop/src-tauri/resources/bin/ffmpeg" "${WORK:?}/apps/desktop/src-tauri/resources/bin/bsdtar"
fi

# Docker's root is the real root, so there it hands the files back at the end.
GIVE_TO=""
if [ "$ENGINE" = docker ]; then GIVE_TO="$(id -u):$(id -g)"; fi
"$ENGINE" run --rm --init --security-opt label=disable --shm-size=1g \
  -v "$CACHE:/cache" -w /cache/work \
  -e HOME=/cache/home -e CARGO_HOME=/cache/cargo -e CARGO_TARGET_DIR=/cache/target \
  -e GIVE_TO="$GIVE_TO" -e ENGINE_RECIPE="$RECIPE" -e EDITFILES_ENGINE_SOURCES=/cache/engine-build/sources \
  "$IMAGE" bash -c 'code=0; scripts/linux/build-packages.sh "$@" || code=$?
    [ -z "$GIVE_TO" ] || chown -R "$GIVE_TO" /cache
    exit $code' build "$@"

python3 "$ROOT/scripts/package-linux-release.py" "$CACHE/target/release/bundle" \
  --engine-sources "$CACHE/engine-build/sources" --commit "$COMMIT"
