#!/usr/bin/env python3
"""Start the built Linux packages with real files and check that every window draws them.

Installs the deb, so run it in the build container (scripts/linux/build.sh does), not on your
own computer. It brings its own virtual screen.
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT = ROOT / "apps/desktop/src-tauri/target/release/bundle"
FIXTURES = ROOT / "fixtures"
OPENED = ["sample-3-page.pdf", "sample.xlsx", "sample-image.png", "sample-video.mp4"]


def load(name: str):
    """Load a neighbouring script; their names have dashes, so `import` cannot."""
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), ROOT / f"scripts/{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def start_screen() -> subprocess.Popen:
    """Start a virtual screen and make it the one that new programs use."""
    ready, report = os.pipe()
    screen = subprocess.Popen(
        ["Xvfb", "-displayfd", str(report), "-screen", "0", "1600x1000x24", "-nolisten", "tcp"], pass_fds=[report]
    )
    os.close(report)
    with os.fdopen(ready) as pipe:
        number = pipe.readline().strip()
    if not number:
        raise SystemExit("The virtual screen did not start.")
    os.environ["DISPLAY"] = f":{number}"
    return screen


def window_of(name: str) -> str | None:
    found = subprocess.run(
        ["xdotool", "search", "--onlyvisible", "--name", name.replace(".", r"\.")], capture_output=True, text=True
    )
    return found.stdout.split()[0] if found.stdout.split() else None


def is_drawn(name: str, window: str, picture: Path) -> bool:
    """Whether the file itself is in the window, and not only a toolbar or an error."""
    # A covered window has no picture of its own, so bring it to the front first.
    subprocess.run(["xdotool", "windowactivate", "--sync", window], capture_output=True, timeout=10)
    subprocess.run(["import", "-window", window, str(picture)], capture_output=True)
    colour = "#1a5bad" if name in ("sample-image.png", "sample-video.mp4") else "white"
    share = subprocess.run(
        # Skip the toolbar and side panels, then count the part that has the file's own colour.
        ["convert", str(picture), "-gravity", "center", "-crop", "50%x60%+0+0", "+repage", "-fuzz", "5%",
         "-fill", "black", "+opaque", colour, "-fill", "white", "-opaque", colour, "-format", "%[fx:mean]", "info:"],
        capture_output=True, text=True,
    )  # fmt: skip
    try:
        return float(share.stdout) > 0.3
    except ValueError:
        return False


def wait_for_windows(names: list[str], label: str, pictures: Path, process: subprocess.Popen) -> None:
    """Wait until each file has a window with something drawn in it."""
    deadline = time.monotonic() + 60
    waiting = list(names)
    while waiting:
        if process.poll() is not None:
            raise SystemExit(f"{label} stopped with code {process.returncode}.")
        if time.monotonic() > deadline:
            raise SystemExit(f"{label}: no drawn window for {', '.join(waiting)}.")
        time.sleep(0.5)
        for name in list(waiting):
            window = window_of(name)
            if window and is_drawn(name, window, pictures / f"{label}-{name}.png"):
                waiting.remove(name)
    print(f"PASS: {label} opened {', '.join(names)}.")


def stop(process: subprocess.Popen) -> None:
    os.killpg(process.pid, signal.SIGTERM)
    try:
        process.wait(10)
    except subprocess.TimeoutExpired:
        os.killpg(process.pid, signal.SIGKILL)
        process.wait()


def check_launch(command: str, label: str, pictures: Path) -> None:
    process = subprocess.Popen([command, *(str(FIXTURES / name) for name in OPENED)], start_new_session=True)
    try:
        wait_for_windows(OPENED, label, pictures, process)
        # Files opened while the app runs go to the running app, by address and by bare name.
        for argument, name in (((FIXTURES / "sample.md").as_uri(), "sample.md"), ("sample.csv", "sample.csv")):
            second = subprocess.run([command, argument], cwd=FIXTURES, timeout=60)
            if second.returncode != 0:
                raise SystemExit(f"{label}: the second start failed with code {second.returncode}.")
            wait_for_windows([name], f"{label} (already running)", pictures, process)
    finally:
        stop(process)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", nargs="?", default=str(DEFAULT), help="The bundle folder with deb, rpm and appimage")
    parser.add_argument("--screenshots", help="Keep the pictures of the windows in this folder")
    args = parser.parse_args()
    if not (Path("/run/.containerenv").exists() or Path("/.dockerenv").exists()):
        raise SystemExit("This installs a package. Run it in the build container (scripts/linux/build.sh).")
    if "EDITFILES_SMOKE_BUS" not in os.environ:
        # Start again with a session bus of its own, which is gone when the check ends.
        os.environ["EDITFILES_SMOKE_BUS"] = "1"
        os.execvp("dbus-run-session", ["dbus-run-session", "--", sys.executable, *sys.argv])

    audit = load("audit-linux-release")
    packages = audit.find_packages(Path(args.bundle))
    subprocess.run(["dpkg", "-i", str(packages["deb"])], check=True, stdout=subprocess.DEVNULL)
    load("smoke-macos-release").verify_sidecars(Path("/usr/lib/EditFiles"))

    screen = start_screen()
    desktop = subprocess.Popen(["openbox"], stderr=subprocess.DEVNULL)
    try:
        with tempfile.TemporaryDirectory(prefix="editfiles-smoke-") as temporary:
            pictures = Path(args.screenshots or temporary)
            pictures.mkdir(parents=True, exist_ok=True)
            image = shutil.copy2(packages["AppImage"], temporary)
            os.chmod(image, 0o755)
            check_launch("/usr/bin/editfiles", "deb", pictures)
            check_launch(image, "AppImage", pictures)
    finally:
        desktop.terminate()
        screen.terminate()


if __name__ == "__main__":
    main()
