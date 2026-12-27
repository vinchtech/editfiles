# EditFiles 1.3.2 for Linux

The first Linux version of EditFiles: edit and convert PDFs, images, spreadsheets, text, video,
audio and archives on your own computer. No account, no upload. Free and open source under
GPL-3.0-or-later.

For 64-bit Intel and AMD computers (x86_64) with Ubuntu 22.04 or newer, Debian 12 or newer, or a
current Fedora.

**This version is new.** It passes all automatic tests, but those run on a virtual screen. It has
not been checked on every desktop and graphics card. If something looks wrong, please
[tell us](https://github.com/vinchtech/editfiles/issues) which Linux and desktop you use.

## Install

Download one of these files:

| System | File |
|---|---|
| Ubuntu, Debian | `EditFiles-1.3.2-x86_64.deb` |
| Fedora | `EditFiles-1.3.2-x86_64.rpm` |
| Without installing | `EditFiles-1.3.2-x86_64.AppImage` |

Open a terminal in the folder with the download, and run the line for your file:

```bash
sudo apt install ./EditFiles-1.3.2-x86_64.deb
```

```bash
sudo dnf install ./EditFiles-1.3.2-x86_64.rpm
```

```bash
chmod +x EditFiles-1.3.2-x86_64.AppImage && ./EditFiles-1.3.2-x86_64.AppImage
```

The AppImage is about 200 MB, because it brings everything it needs along. If it says that FUSE
is missing, add `--appimage-extract-and-run` to the second part.

EditFiles does not update itself. For a new version, download and install it again.

## What it does

- The same workspaces as the Mac app: PDF, Image, Spreadsheet, Text, Video & audio, Archive,
  Templates, Document, Font and Batch.
- Works on your real files and folders. Save keeps the version you opened, so Revert to Original
  works until you quit EditFiles.
- Opens files from your file manager. A second file opens in the EditFiles that is already running.
- Uses your system's own dialogs to open, save and print.
- Shortcuts are the same as on the Mac, with Ctrl in place of ⌘.
- Everything for editing video, archives and templates is included. The app works offline.

## Known limits

- **HEIC photos** do not open in the Linux app. They do open in the
  [web app](https://editfiles.app/desk), also without an upload.
- **Video and audio** play with the codecs of your system. When one is missing, EditFiles makes a
  preview it can play. Editing and exporting do not need them.
- **ARM computers** are not supported.
- **Blank window with an NVIDIA card:** start EditFiles with
  `__NV_DISABLE_EXPLICIT_SYNC=1 editfiles`, or for the AppImage with
  `__NV_DISABLE_EXPLICIT_SYNC=1 ./EditFiles-1.3.2-x86_64.AppImage`. [LINUX.md](https://github.com/vinchtech/editfiles/blob/main/LINUX.md)
  has more help.

## Check your download

The packages are not signed. To check that a file arrived unchanged, put `SHA256SUMS-linux` in the
same folder and run:

```bash
sha256sum --check --ignore-missing SHA256SUMS-linux
```

## Source

- `EditFiles-1.3.2-linux-source.tar.xz`: the exact source of these packages.
- `EditFiles-1.3.2-linux-engine-sources.tar.xz`: the source of the included FFmpeg and libarchive.
