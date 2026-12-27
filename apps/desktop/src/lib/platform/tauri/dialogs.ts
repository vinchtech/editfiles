// The system's Open and Save dialogs. Every place in the app that asks for a file comes
// through here, because the Linux dialog leaves out things the macOS and Windows ones do:
// it matches file extensions by exact case, and it adds no extension to a typed name.

import type { OpenDialogOptions, OpenDialogReturn, SaveDialogOptions } from "@tauri-apps/plugin-dialog";
import { nameOf } from "./paths.ts";

/** Every file extension the app opens. */
export const SUPPORTED_EXTENSIONS = [
  "pdf", "docx", "doc", "odt", "rtf", "txt", "md", "markdown", "epub",
  "xlsx", "xls", "ods", "csv", "tsv", "pptx", "ppt", "odp",
  "jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "heif", "tiff", "tif", "bmp", "svg",
  "ico", "psd",
  "mp3", "wav", "ogg", "flac", "m4a", "aac", "opus", "aiff", "wma",
  "mp4", "mov", "webm", "avi", "mkv", "m4v", "wmv", "flv", "mpeg", "mpg",
  "json", "jsonc", "geojson", "ndjson", "jsonl",
  "xml", "yaml", "yml", "toml", "ini", "cfg", "conf", "env", "properties", "plist",
  "html", "htm", "css", "scss", "less",
  "js", "mjs", "cjs", "jsx", "ts", "tsx", "vue", "svelte",
  "sql", "py", "rb", "go", "rs", "java", "kt", "c", "h", "cc", "cpp", "hpp", "cs", "swift",
  "php", "lua", "pl", "r", "dart", "scala",
  "sh", "bash", "zsh", "fish", "ps1", "bat",
  "graphql", "proto", "log", "diff", "patch", "gitignore", "editorconfig", "npmrc", "srt", "vtt", "lock",
  "zip", "rar", "7z", "tar", "gz", "tgz", "ttf", "otf", "woff", "woff2",
];

/** HEIC pictures are decoded by macOS itself, so elsewhere the dialog does not offer them. */
const MACOS_ONLY = new Set(["heic", "heif"]);

function currentOs(): string {
  if (typeof document === "undefined") return "macos";
  return document.documentElement.dataset.os ?? "macos";
}

/** The extensions an Open dialog should list on `os` for a filter written in lower case. */
export function openExtensions(extensions: string[], os: string): string[] {
  const offered = os === "macos" ? extensions : extensions.filter((extension) => !MACOS_ONLY.has(extension));
  if (os !== "linux") return offered;
  return [
    ...new Set(
      offered.flatMap((extension) => [
        extension,
        extension.toUpperCase(),
        extension.charAt(0).toUpperCase() + extension.slice(1),
      ]),
    ),
  ];
}

/** The extension at the end of a file name, or "" ("Q1.2024" and ".env" have none). */
function extensionIn(name: string): string {
  const match = /[^.]\.([a-z0-9]{1,8})$/i.exec(name);
  return match && /[a-z]/i.test(match[1]) ? match[1] : "";
}

/**
 * Whether `extension` was meant as the file's type, and is not just the end of the name, as
 * in "J.Smith". Without file types to choose from, every ending counts.
 */
function isType(extension: string, options: SaveDialogOptions): boolean {
  if (!extension || !options.filters?.length) return extension !== "";
  const known = [...SUPPORTED_EXTENSIONS, ...options.filters.flatMap((filter) => filter.extensions)];
  return known.includes(extension.toLowerCase());
}

/** `chosen`, with the extension of the suggested name or the file type when it was typed without. */
export function withExtension(chosen: string, options: SaveDialogOptions): string {
  const name = nameOf(chosen);
  if (!name || name.startsWith(".") || isType(extensionIn(name), options)) return chosen;
  const extension = extensionIn(nameOf(options.defaultPath ?? "")) || options.filters?.[0]?.extensions[0] || "";
  return extension && extension !== "*" ? `${chosen}.${extension}` : chosen;
}

export async function open<T extends OpenDialogOptions>(options: T): Promise<OpenDialogReturn<T>> {
  const dialog = await import("@tauri-apps/plugin-dialog");
  const os = currentOs();
  return dialog.open({
    ...options,
    filters: options.filters?.map((filter) => ({ ...filter, extensions: openExtensions(filter.extensions, os) })),
  });
}

export async function save(options: SaveDialogOptions): Promise<string | null> {
  const dialog = await import("@tauri-apps/plugin-dialog");
  const chosen = await dialog.save(options);
  if (typeof chosen !== "string" || currentOs() !== "linux") return chosen;
  const path = withExtension(chosen, options);
  if (path === chosen) return chosen;
  // The dialog asked about replacing the name as typed, not about this one.
  const { invoke } = await import("@tauri-apps/api/core");
  const { exists } = await invoke<{ exists: boolean }>("file_signature", { path });
  if (!exists) return path;
  const replace = await dialog.ask(`“${nameOf(path)}” already exists. Do you want to replace it?`, {
    title: "EditFiles",
    kind: "warning",
    okLabel: "Replace",
    cancelLabel: "Cancel",
  });
  return replace ? path : null;
}
