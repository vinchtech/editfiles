# Third-party notices

EditFiles is free software licensed under **GNU GPL v3.0 or later (`GPL-3.0-or-later`)**
(see `LICENSE`). It is local-first software that runs third-party engines as isolated
sidecar processes or links open-source libraries. Nothing is uploaded.

## Bundled sidecar engines (`apps/desktop/scripts/engines.lock.json`)

| Component | Version | License | Source & Build |
|---|---|---|---|
| **FFmpeg** (minimal GPL build: `x264`, `libvpx`, `opus`, `lame`, `dav1d`; `--enable-gpl --enable-version3 --disable-nonfree --disable-network`) | 7.1.6 | `GPL-3.0-or-later` (`x264`: `GPL-2.0-or-later`, `libvpx`/`opus`: `BSD-3-Clause`, `lame`: `LGPL-2.0-or-later`, `dav1d`: `BSD-2-Clause`) | `https://ffmpeg.org/releases/ffmpeg-7.1.6.tar.xz` · Built by `scripts/build-ffmpeg.sh` |
| **libarchive (`bsdtar`)** (RAR/RAR5 read-only listing and extraction) | 3.8.11 | `BSD-2-Clause` | `https://github.com/libarchive/libarchive/releases/download/v3.8.11/libarchive-3.8.11.tar.xz` · Built by `scripts/build-libarchive.sh` |
| **Typst** (with bundled open-source fonts) | 0.15.1 | `Apache-2.0` (bundled fonts: `OFL-1.1` / `Apache-2.0`) | `https://github.com/typst/typst/releases/tag/v0.15.1` |
| **zlib** (linked statically into the Linux `ffmpeg` and `bsdtar`) | 1.2.11 | `Zlib` | `https://launchpad.net/ubuntu/jammy/+source/zlib` · Ubuntu 22.04 package `zlib1g-dev` |

### Corresponding source offer (GPL-3.0 §6)

Complete corresponding source code for EditFiles (`EditFiles-<version>-source.tar.xz`
in `SHA256SUMS`; for Linux `EditFiles-<version>-linux-source.tar.xz` in `SHA256SUMS-linux`) and all GPL/LGPL sidecar components (including exact
pinned source tarball URLs and SHA-256 digests in `apps/desktop/scripts/engines.lock.json`,
build scripts `scripts/build-ffmpeg.sh` and `scripts/build-libarchive.sh`, and
`engines-gpl-sources.tar.xz` produced by `.github/workflows/engines.yml`, for Linux
`EditFiles-<version>-linux-engine-sources.tar.xz`) is distributed
alongside each binary release. Copies of `LICENSE`, `THIRD_PARTY_NOTICES.md`, and
`engines.lock.json` are bundled inside `EditFiles.app/Contents/Resources/legal/` (and
`legal/` on Windows, `/usr/lib/EditFiles/legal/` on Linux), and `LICENSE`,
`THIRD_PARTY_NOTICES.md`, and `SOURCE_OFFER.txt` are placed at the root of the macOS DMG.
FFmpeg is compiled strictly without `--enable-nonfree` and without network protocols. No separate `ffprobe` binary is bundled.

### Libraries inside the Linux AppImage

The deb and rpm use the libraries of the system they are installed on. The AppImage brings
its own: WebKitGTK, GTK, GLib, GStreamer with its plugins, and what those need. The main
ones are `LGPL-2.0-or-later` or `LGPL-2.1-or-later`. Some media libraries are under the GPL, such as
Ubuntu's FFmpeg libraries, `x264`, `x265` and `faad2`.

They are the binary packages of Ubuntu 22.04, built by Ubuntu. EditFiles changes no code in
them; the AppImage tool only sets the path where each file looks for the others. The
copyright files of these packages are in `usr/share/doc/` inside the AppImage. Run it
with `--appimage-extract` to read them, or to replace a library with your own build.

Their source is in the Ubuntu 22.04 archive: `https://launchpad.net/ubuntu/jammy`, or
`apt-get source <package>` on Ubuntu 22.04.

### Codec patent notice

Open-source copyright licenses (including GPL-3.0) do not grant third-party patent
licenses. Media formats such as H.264, HEVC, AAC, AV1, AC-3 and ProRes may be covered by third-party
patents in some jurisdictions.

## Linked libraries and assets

| Component | License |
|---|---|
| Tauri (`tauri`, `tauri-plugin-dialog`, `tauri-plugin-single-instance`) | `Apache-2.0 OR MIT` |
| Svelte, SvelteKit, Vite, `svelte-check` | `MIT` |
| `wasm-bindgen`, `js-sys`, `console_error_panic_hook`, `getrandom` (WebAssembly PDF core) | `MIT` / `Apache-2.0` |
| TypeScript | `Apache-2.0` |
| PDF.js (`pdfjs-dist`) | `Apache-2.0` |
| `avif-decode`, `rav1d`, `avif-parse` | `BSD-3-Clause`, `BSD-2-Clause`, `MPL-2.0` |
| `libheif-js` 1.23.7 (`libheif` with the `libde265` decoder, as WebAssembly; HEIC photos in the web version) | `LGPL-3.0`; source: `https://github.com/catdad-experiments/libheif-js`, `https://github.com/strukturag/libheif`, `https://github.com/strukturag/libde265` |
| `sevenz-rust2` | `Apache-2.0` |
| `image`, `webp` (`libwebp`), `resvg`, `img-parts`, `lopdf`, `calamine`, `csv`, `rust_xlsxwriter`, `zip`, `zopfli`, `tar`, `flate2`, `quick-xml`, `qrcode`, `rusqlite` (SQLite public domain), `encoding_rs`, `chardetng`, `serde`, `sha2`, `base64`, `percent-encoding`, `deunicode`, `serde_yaml_ng`, `pulldown-cmark` | `MIT` / `Apache-2.0` / `BSD-family` / `Unlicense`, per crate metadata |
| Transitive `MPL-2.0` Rust crates (`avif-parse`, `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`) | `MPL-2.0` (combined under MPL-2.0 §3.3; source recorded in `Cargo.lock`) |
| Phosphor icons | `MIT` |
| Source Sans 3, Source Serif 4 | `OFL-1.1` (SIL Open Font License 1.1) |

The complete transitive dependency graph and exact pinned versions are recorded in
`apps/desktop/src-tauri/Cargo.lock`, `crates/core-pdf/Cargo.lock`,
`apps/desktop/pnpm-lock.yaml`, and `apps/desktop/scripts/engines.lock.json`. License compliance is enforced in CI via
`apps/desktop/src-tauri/deny.toml` (`cargo-deny`) and `scripts/verify-pnpm-licenses.py`.

## Licence texts of the BSD components in the engines

### dav1d

```text
Copyright © 2018-2025, VideoLAN and dav1d authors
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### libvpx

```text
Copyright (c) 2010, The WebM Project authors. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

  * Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.

  * Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in
    the documentation and/or other materials provided with the
    distribution.

  * Neither the name of Google, nor the WebM Project, nor the names
    of its contributors may be used to endorse or promote products
    derived from this software without specific prior written
    permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### opus

```text
Copyright 2001-2023 Xiph.Org, Skype Limited, Octasic,
                    Jean-Marc Valin, Timothy B. Terriberry,
                    CSIRO, Gregory Maxwell, Mark Borgerding,
                    Erik de Castro Lopo, Mozilla, Amazon

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

- Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.

- Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.

- Neither the name of Internet Society, IETF or IETF Trust, nor the
names of specific contributors, may be used to endorse or promote
products derived from this software without specific prior written
permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
``AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER
OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

Opus is subject to the royalty-free patent licenses which are
specified at:

Xiph.Org Foundation:
https://datatracker.ietf.org/ipr/1524/

Microsoft Corporation:
https://datatracker.ietf.org/ipr/1914/

Broadcom Corporation:
https://datatracker.ietf.org/ipr/1526/
```

### libarchive (`bsdtar`)

```text
The libarchive distribution as a whole is Copyright by Tim Kientzle.

Copyright (c) 2003-2018 <author(s)>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer
   in this position and unchanged.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR(S) ``AS IS'' AND ANY EXPRESS OR
IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES
OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED.
IN NO EVENT SHALL THE AUTHOR(S) BE LIABLE FOR ANY DIRECT, INDIRECT,
INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT
NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF
THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
