#!/usr/bin/env python3
"""Audit the Linux packages (deb, rpm, AppImage) for architecture, linkage, license and engine provenance."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT = ROOT / "apps/desktop/src-tauri/target/release/bundle"
LOCKFILE = ROOT / "apps/desktop/scripts/engines.lock.json"
VERSION = json.loads((ROOT / "apps/desktop/src-tauri/tauri.conf.json").read_text(encoding="utf-8"))["version"]

# Ubuntu 22.04 and Debian 12 are the oldest systems the packages promise to run on.
OLDEST_GLIBC = (2, 35)
GLIBC_LIBRARY = re.compile(r"^(lib(c|m|mvec|pthread|dl|rt)|ld-linux-x86-64)\.so\.\d+$")
# These must come from the computer the AppImage runs on: they belong to its graphics driver.
HOST_LIBRARIES = ("libwayland-client.so", "libEGL.so", "libGL.so", "libGLX.so", "libgbm.so", "libdrm.so")


def run(*args: str | Path, cwd: Path | None = None, allow_failure: bool = False) -> str:
    result = subprocess.run([str(arg) for arg in args], cwd=cwd, capture_output=True, text=True)
    if result.returncode != 0 and not allow_failure:
        raise SystemExit(f"Command failed: {' '.join(str(arg) for arg in args)}\n{result.stdout}\n{result.stderr}")
    return f"{result.stdout}\n{result.stderr}".strip()


def find_packages(bundle: Path) -> dict[str, Path]:
    packages = {}
    for kind, pattern in (("deb", "deb/*.deb"), ("rpm", "rpm/*.rpm"), ("AppImage", "appimage/*.AppImage")):
        found = sorted(bundle.glob(pattern))
        if len(found) != 1:
            raise SystemExit(f"Expected one {kind} in {bundle}, found {len(found)}.")
        packages[kind] = found[0]
    return packages


def unpack(kind: str, package: Path, folder: Path) -> Path:
    """Unpack a package and return the folder that stands for the root of the disk."""
    folder.mkdir(parents=True)
    if kind == "deb":
        run("dpkg-deb", "-x", package, folder)
        return folder
    if kind == "rpm":
        # rpm2cpio of Ubuntu 22.04 reports an error after a complete copy; cpio finds a cut-off one.
        run("bash", "-c", 'rpm2cpio "$1" | cpio -idm --quiet', "unpack", package.resolve(), cwd=folder)
        return folder
    run(package.resolve(), "--appimage-extract", cwd=folder)
    return folder / "squashfs-root"


def is_elf(path: Path) -> bool:
    with path.open("rb") as handle:
        return handle.read(4) == b"\x7fELF"


def needed(path: Path) -> list[str]:
    return re.findall(r"\(NEEDED\).*\[(.+)\]", run("readelf", "-d", path))


def newest_glibc(path: Path) -> tuple[int, int]:
    versions = re.findall(r"\bGLIBC_(\d+)\.(\d+)", run("readelf", "-V", path))
    return max(((int(major), int(minor)) for major, minor in versions), default=(0, 0))


def audit_engines(kind: str, resources: Path, failures: list[str]) -> None:
    lock = json.loads(LOCKFILE.read_text(encoding="utf-8"))["engines"]
    expected = {meta["targets"]["linux-x64"]["outputName"] for meta in lock.values()}
    found = {path.name for path in (resources / "bin").glob("*") if path.name != ".gitkeep"}
    if found != expected:
        failures.append(f"{kind}: engines are {sorted(found)}, expected {sorted(expected)}")
        return

    for name, meta in lock.items():
        target = meta["targets"]["linux-x64"]
        engine = resources / "bin" / target["outputName"]
        if not engine.stat().st_mode & 0o111:
            failures.append(f"{kind}: {name} is not executable")
            continue
        foreign = [library for library in needed(engine) if not GLIBC_LIBRARY.match(library)]
        if foreign:
            failures.append(f"{kind}: {name} links a library outside glibc: {', '.join(foreign)}")
        pinned = target.get("binarySha256", "")
        # The AppImage tool rewrites library paths inside the programs, which changes their hash.
        if kind != "AppImage" and pinned and pinned != "TBD":
            actual = hashlib.sha256(engine.read_bytes()).hexdigest()
            if actual != pinned:
                failures.append(f"{kind}: {name} SHA-256 mismatch (expected {pinned}, got {actual})")
        version = run(engine, "-version" if name == "ffmpeg" else "--version", allow_failure=True)
        if meta["version"] not in version:
            failures.append(f"{kind}: {name} is not version {meta['version']}: {version[:120]}")

    ffmpeg = resources / "bin/ffmpeg"
    license_out = run(ffmpeg, "-L", allow_failure=True).lower()
    configuration = run(ffmpeg, "-hide_banner", "-buildconf", allow_failure=True).lower()
    if "gnu general public license" not in license_out:
        failures.append(f"{kind}: ffmpeg does not report the GPL")
    if any(
        phrase in license_out + configuration
        for phrase in ("--enable-nonfree", "has nonfree parts", "not legally redistributable")
    ):
        failures.append(f"{kind}: ffmpeg was built with nonfree parts (not legally redistributable)")


def audit_package(kind: str, root: Path, failures: list[str]) -> None:
    usr = root / "usr"
    if not (usr / "bin/editfiles").is_file():
        failures.append(f"{kind}: usr/bin/editfiles is missing")
        return

    programs = [path for path in root.rglob("*") if path.is_file() and not path.is_symlink() and is_elf(path)]
    for path in programs:
        name = path.relative_to(root)
        if "X86-64" not in run("readelf", "-h", path):
            failures.append(f"{kind}: {name} is not an x86_64 program")
        if "ffprobe" in path.name.lower():
            failures.append(f"{kind}: {name} should not be in the package")
        glibc = newest_glibc(path)
        if glibc > OLDEST_GLIBC:
            failures.append(f"{kind}: {name} needs glibc {glibc[0]}.{glibc[1]}, newer than 2.35")

    audit_engines(kind, usr / "lib/EditFiles", failures)
    for name in ("LICENSE", "THIRD_PARTY_NOTICES.md", "engines.lock.json"):
        if not (usr / "lib/EditFiles/legal" / name).is_file():
            failures.append(f"{kind}: usr/lib/EditFiles/legal/{name} is missing")

    desktop = usr / "share/applications/EditFiles.desktop"
    if not desktop.is_file():
        failures.append(f"{kind}: the application menu entry is missing")
    else:
        problems = run("desktop-file-validate", desktop, allow_failure=True)
        if "error" in problems:
            failures.append(f"{kind}: menu entry: {problems}")
        entry = desktop.read_text(encoding="utf-8")
        if "%F" not in entry:
            failures.append(f"{kind}: the menu entry does not pass files to the app")
        if "application/pdf" not in entry:
            failures.append(f"{kind}: the menu entry lists no file types")

    # The player reads files through this plugin; without it no video or sound plays.
    if not list(usr.rglob("libgsttauriasset.so")):
        failures.append(f"{kind}: the player's file plugin (libgsttauriasset.so) is missing")

    if kind == "AppImage":
        for library in HOST_LIBRARIES:
            if list(usr.rglob(f"{library}*")):
                failures.append(f"AppImage: contains {library}, which must come from the computer it runs on")
    else:
        metainfo = usr / "share/metainfo/site.editfiles.app.metainfo.xml"
        if not metainfo.is_file():
            failures.append(f"{kind}: the software-center description is missing")
        else:
            result = subprocess.run(
                ["appstreamcli", "validate", "--no-net", str(metainfo)], capture_output=True, text=True
            )
            if result.returncode != 0:
                failures.append(f"{kind}: software-center description:\n{result.stdout}{result.stderr}")
    print(f"{kind}: checked {len(programs)} programs and libraries.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", nargs="?", default=str(DEFAULT), help="The bundle folder with deb, rpm and appimage")
    packages = find_packages(Path(parser.parse_args().bundle))

    failures: list[str] = []
    if run("dpkg-deb", "-f", packages["deb"], "Version") != VERSION:
        failures.append(f"deb: is not version {VERSION}")
    if run("rpm", "-qp", "--qf", "%{VERSION}", packages["rpm"]).split()[0] != VERSION:
        failures.append(f"rpm: is not version {VERSION}")
    with tempfile.TemporaryDirectory(prefix="editfiles-audit-") as folder:
        for kind, package in packages.items():
            audit_package(kind, unpack(kind, package, Path(folder) / kind), failures)

    if failures:
        raise SystemExit("Linux release audit FAILED:\n" + "\n".join(f"  - {failure}" for failure in failures))
    print("PASS: Linux release audit.")


if __name__ == "__main__":
    main()
