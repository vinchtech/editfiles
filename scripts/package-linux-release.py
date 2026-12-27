#!/usr/bin/env python3
"""Copy the built Linux packages into dist/ under their release names, with the source and checksums.

scripts/linux/build.sh runs this last. It never touches the macOS files in dist/.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import lzma
import shutil
import subprocess
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
VERSION = json.loads((ROOT / "apps/desktop/src-tauri/tauri.conf.json").read_text(encoding="utf-8"))["version"]
SOURCE = DIST / f"EditFiles-{VERSION}-linux-source.tar.xz"
ENGINE_SOURCES = DIST / f"EditFiles-{VERSION}-linux-engine-sources.tar.xz"
SUMS = DIST / "SHA256SUMS-linux"


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True).stdout


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", help="The bundle folder with deb, rpm and appimage")
    parser.add_argument("--engine-sources", required=True, help="The folder with the source of the built engines")
    parser.add_argument("--commit", required=True, help="The commit that was built, or empty for changed files")
    args = parser.parse_args()
    bundle = Path(args.bundle)
    DIST.mkdir(exist_ok=True)

    artifacts = []
    for kind in ("deb", "rpm", "AppImage"):
        found = list((bundle / kind.lower()).glob(f"*{VERSION}*.{kind}"))
        if len(found) != 1:
            raise SystemExit(f"Expected one {kind} of version {VERSION} in {bundle}, found {len(found)}.")
        target = DIST / f"EditFiles-{VERSION}-x86_64.{kind}"
        shutil.copy2(found[0], target)
        artifacts.append(target)
    artifacts[-1].chmod(0o755)

    # The GPL asks for the exact source of what is handed out, so only a commit can be released, and
    # the source of the engines goes with it.
    engine_sources = sorted(Path(args.engine_sources).iterdir())
    if not any(path.name.startswith("ffmpeg-") for path in engine_sources):
        raise SystemExit(f"The source of the engines is not in {args.engine_sources}.")
    with tarfile.open(ENGINE_SOURCES, "w:xz", preset=1) as archive:
        for path in engine_sources:
            archive.add(path, arcname=path.name)
    artifacts.append(ENGINE_SOURCES)
    SOURCE.unlink(missing_ok=True)
    if not args.commit:
        print("\nThere are changes that are not committed, so no source archive was made.")
        print("These packages are for testing. Commit and build again before you publish them.")
    else:
        with lzma.open(SOURCE, "wb", preset=6) as archive:
            archive.write(git("archive", "--format=tar", f"--prefix=editfiles-{VERSION}/", args.commit))
        artifacts.append(SOURCE)

    lines = []
    print()
    for artifact in artifacts:
        digest = hashlib.sha256(artifact.read_bytes()).hexdigest()
        lines.append(f"{digest}  {artifact.name}\n")
        print(f"  {artifact.relative_to(ROOT)}  {artifact.stat().st_size / 1_000_000:.1f} MB")
    SUMS.write_text("".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
