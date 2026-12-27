# Linux

Status: a deb, an rpm and an AppImage for x86_64. The packages still need a check on real
desktops. The release notes are in `RELEASE-LINUX.md`.

## What is in place

- One Tauri codebase; Linux uses WebKitGTK 4.1 and the custom title bar in `ShellBar.svelte`.
- The packages are built in an Ubuntu 22.04 container, so they need glibc 2.35 or newer:
  Ubuntu 22.04+, Debian 12+ and current Fedora.
- File associations for PDF, images (without HEIC/HEIF), Office/EPUB documents, spreadsheets,
  text/code, archives, media and fonts, set in `tauri.linux.conf.json`.
- Startup arguments open real files, as paths or `file://` addresses. A second launch
  forwards them to the running app over D-Bus (`single_instance` in `linux.rs`); without a file it
  shows Home.
- `scripts/build-ffmpeg.sh` and `scripts/build-libarchive.sh` build `ffmpeg` and `bsdtar` from
  pinned sources, so they need only glibc. Typst is the official static binary.
- `scripts/audit-linux-release.py` checks architecture, glibc version, libraries, engine
  versions, license files and the menu entry of all three packages.
- `scripts/smoke-linux-release.py` starts the deb and the AppImage with real files on a virtual
  screen and checks that every window draws something.
- `.github/workflows/linux.yml` runs the same build with all tests, by hand or on a `v*` tag.

## Build

You need an x86_64 Linux computer with Podman or Docker, plus `git`, `rsync` and Python 3.

```bash
scripts/linux/build.sh          # build, audit and start the packages once
scripts/linux/build.sh --test   # run every test first
```

Output:

```
dist/EditFiles-1.3.2-x86_64.deb
dist/EditFiles-1.3.2-x86_64.rpm
dist/EditFiles-1.3.2-x86_64.AppImage
dist/EditFiles-1.3.2-linux-source.tar.xz   only when everything is committed
dist/EditFiles-1.3.2-linux-engine-sources.tar.xz
dist/SHA256SUMS-linux
```

The first build is long, because DuckDB and the engines compile from source. Later builds
take minutes. The copy of the source, the engines and the compiled files are kept in
`~/.cache/editfiles-linux-build` (or `EDITFILES_LINUX_CACHE`). Delete that folder to start clean.

Packages without the source archive are for testing only: the GPL asks for the exact source
of what is handed out. Publish both source archives next to the packages.

## Release

The Linux version has its own GitHub release, with the tag `v<version>-linux`.

1. Update `RELEASE-LINUX.md`, and `linuxVersion` in `apps/desktop/src/lib/release.ts`.
2. Commit and push, then run `scripts/linux/build.sh --test`. `git status` must be clean, or
   there is no source archive.
3. Make the tag on that commit and publish the release with `RELEASE-LINUX.md` as its text. Add
   the three packages, both source archives and `SHA256SUMS-linux`. Leave "Set as the latest
   release" off, so the Mac release keeps that place.
4. Deploy the site last: its buttons link straight to these files.

## Install

```bash
sudo apt install ./dist/EditFiles-1.3.2-x86_64.deb    # Ubuntu, Debian
sudo dnf install ./dist/EditFiles-1.3.2-x86_64.rpm    # Fedora
./dist/EditFiles-1.3.2-x86_64.AppImage                # no install
```

A copied or downloaded AppImage may first need `chmod +x`. The AppImage is about 200 MB,
because it brings WebKitGTK, GTK and GStreamer along.

The deb and rpm package is called `edit-files`, the program `/usr/bin/editfiles`. The engines
and license files are in `/usr/lib/EditFiles/bin` and `/usr/lib/EditFiles/legal`.

## Differences from the Mac app

- **No menu bar.** File, the workspace tabs and Help live in the window. Shortcuts are the
  same with Ctrl; Ctrl+Q quits and Ctrl+, opens Settings.
- **HEIC/HEIF** photos do not open; decoding them uses macOS itself.
- **Printing a PDF** uses the system print dialog through `xdg-desktop-portal`. When that
  service is missing, EditFiles prints images of the pages instead.
- **Video and audio** play through GStreamer. The deb and rpm use the distribution's codecs
  and recommend the packages for them. When a file cannot play, EditFiles makes a VP9/Opus
  preview. Editing and export use the bundled `ffmpeg`.
- **File names** that are not valid Unicode are refused with a message asking to rename the file.
- **ARM** is not built.
- **Not signed.** Compare a package with `SHA256SUMS-linux`.

## Troubleshooting

**Blank window on NVIDIA.** Start the app with this. For the AppImage, write its path in place of
`editfiles`:

```bash
__NV_DISABLE_EXPLICIT_SYNC=1 editfiles
```

If that does not help:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 editfiles
```

**The AppImage does not start because FUSE is missing.**

```bash
./EditFiles-1.3.2-x86_64.AppImage --appimage-extract-and-run
```

## Verified

All of this ran in containers on a virtual screen, not on a real desktop.

- Every test, the release audit, and a start of the deb and the AppImage that checks what is
  drawn (Ubuntu 22.04).
- The deb on Ubuntu 22.04 and Debian 12; the rpm and the AppImage (without FUSE) on Fedora 45.
- A second start opens its files in the app that is already running, also from the AppImage.
- Video with the distribution's codecs, and through the VP9 preview on Fedora without H.264.
- Printing through `xdg-desktop-portal` to a file; without the portal the print dialog opens.
- The Open and Save dialogs, the clipboard, Settings, and the question about unsaved changes
  on Ctrl+Q.
- One PDF window on Wayland (Weston).

## Still to verify

- GNOME and KDE, on Wayland and X11: moving, resizing, maximizing and full screen, also at
  150% scaling.
- NVIDIA, AMD and Intel graphics.
- The AppImage on a real desktop with FUSE.
- File associations, drag and drop, Install Font, and Show in folder with a real file manager.
- Sound, and printing on a real printer.
- Updating and removing the packages.
- A run of `.github/workflows/linux.yml` and of the Linux job in `engines.yml`.
