import type {
  ImageInfo,
  ImageSource,
  PreviewResult,
  TransformResult,
  TransformSpec,
} from "./imageCoreWasm";
import { PREVIEW_MAX_SIDE } from "../workspaces/image/limits";
import { reportError, reportWorkerError, trackEvent } from "./telemetry";
export { CORE_INPUT_FORMATS, CORE_OUTPUT_FORMATS } from "./imageCoreWasm";

interface WorkerRequest {
  id: number;
  op: "inspect" | "preview" | "transform" | "strip" | "compress-png";
  bytes?: Uint8Array;
  blob?: Blob;
  source?: ImageSource;
  extension?: string;
  spec?: TransformSpec;
  format?: string | null;
  quality?: number;
  width?: number;
  height?: number;
  maxSide?: number;
  previewSide?: number;
}

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: ImageInfo | PreviewResult | TransformResult | Uint8Array | { bytes: Uint8Array; removed: string[] };
  error?: string;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, Pending>();

function ensureWorker(): Worker {
  if (worker) return worker;
  trackEvent("engine_load", "image");
  worker = new Worker(new URL("./image-worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const response = event.data;
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    if (response.ok) request.resolve(response.result);
    else {
      const error = new Error(response.error || "The image operation failed.");
      reportError(error, { subsystem: "image", operation: "worker_op", kind: "image" });
      request.reject(error);
    }
  };
  worker.onerror = (event: ErrorEvent) => {
    reportWorkerError("image", event);
    const error = new Error("The image engine stopped unexpectedly. Try again.");
    for (const request of pending.values()) request.reject(error);
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  worker.onmessageerror = (event: MessageEvent) => {
    reportWorkerError("image", event, "message_error");
  };
  return worker;
}

function request<T>(payload: Omit<WorkerRequest, "id">, transfer: Transferable[]): Promise<T> {
  const instance = ensureWorker();
  const id = ++sequence;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
    instance.postMessage({ id, ...payload }, transfer);
  });
}

/** Bytes we hand to the worker are a copy, so the caller keeps using its own array. */
function byteSource(bytes: Uint8Array, transfer: Transferable[]): ImageSource {
  const copy = new Uint8Array(bytes);
  transfer.push(copy.buffer as ArrayBuffer);
  return { bytes: copy };
}

export function inspectImage(bytes: Uint8Array, extension: string): Promise<ImageInfo> {
  const transfer: Transferable[] = [];
  const source = byteSource(bytes, transfer);
  return request<ImageInfo>({ op: "inspect", bytes: source.bytes, extension }, transfer);
}

/** The header slice's dimensions; the worker never decodes the pixels to answer. */
export function inspectImageHeader(header: Uint8Array, extension: string): Promise<ImageInfo> {
  return inspectImage(header, extension);
}

/** A bounded preview of a stored Blob, decoded inside the worker. */
export function previewImage(
  blob: Blob,
  width: number,
  height: number,
  maxSide = PREVIEW_MAX_SIDE,
): Promise<PreviewResult> {
  return request<PreviewResult>({ op: "preview", blob, width, height, maxSide }, []);
}

/** The text of an SVG, in the encoding its byte order mark or XML declaration names. */
function svgText(bytes: Uint8Array): string {
  const declared = /^\s*<\?xml[^>]*encoding=["']([\w.:-]+)["']/.exec(String.fromCharCode(...bytes.subarray(0, 200)))?.[1];
  const marked = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : null;
  // A declaration that can be read byte by byte is never in UTF-16, whatever it says.
  const label = marked ?? (/^(utf-?16|ucs-?2|iso-10646)/i.test(declared ?? "") ? undefined : declared);
  let decoder = new TextDecoder();
  try {
    decoder = new TextDecoder(label);
  } catch {
    // An encoding the browser does not know: read it as UTF-8.
  }
  // From here on the text is UTF-8, so the old declaration would be wrong.
  return decoder.decode(bytes).replace(/^\s*<\?xml[^>]*\?>/, "");
}

/** The SVG with a size: what it does not say itself comes from its viewBox. */
function sizedSvg(text: string): string {
  const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  const [, , width, height] = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (root.localName !== "svg" || !(width > 0) || !(height > 0)) return text;
  const given = (name: string) => /^\s*([\d.]+)\s*([a-z]*)\s*$/i.exec(root.getAttribute(name) ?? "");
  const [givenWidth, givenHeight] = [given("width"), given("height")];
  if (givenWidth && givenHeight) return text;
  if (givenWidth) root.setAttribute("height", `${(Number(givenWidth[1]) * height) / width}${givenWidth[2]}`);
  else if (givenHeight) root.setAttribute("width", `${(Number(givenHeight[1]) * width) / height}${givenHeight[2]}`);
  else {
    root.setAttribute("width", String(width));
    root.setAttribute("height", String(height));
  }
  return new XMLSerializer().serializeToString(root);
}

/** As a data: URL, because Chromium lets no page read back a blob: SVG with HTML text in it. */
function svgUrl(text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("This SVG could not be read."));
    reader.readAsDataURL(new Blob([text], { type: "image/svg+xml" }));
  });
}

/** Draw an SVG as a bounded PNG. On the page: no browser decodes an SVG inside a worker. */
export async function rasterizeSvg(
  blob: Blob,
  maxSide = PREVIEW_MAX_SIDE,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const url = await svgUrl(sizedSvg(svgText(new Uint8Array(await blob.arrayBuffer()))));
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("This SVG could not be read."));
    image.src = url;
  });
  const naturalWidth = image.naturalWidth || 1024;
  const naturalHeight = image.naturalHeight || 1024;
  const scale = Math.min(1, maxSide / Math.max(naturalWidth, naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, "image/png");
    } catch {
      // Safari refuses this for an SVG with HTML text in it.
      resolve(null);
    }
  });
  if (!png) throw new Error("This browser cannot turn this SVG into a picture.");
  return { bytes: new Uint8Array(await png.arrayBuffer()), width: canvas.width, height: canvas.height };
}

export function stripImageMetadata(
  bytes: Uint8Array,
  extension: string,
): Promise<{ bytes: Uint8Array; removed: string[] }> {
  return stripImageMetadataSource(bytes, extension);
}

export function stripImageMetadataSource(
  source: ImageSource | Uint8Array,
  extension: string,
): Promise<{ bytes: Uint8Array; removed: string[] }> {
  const transfer: Transferable[] = [];
  const value = source instanceof Uint8Array ? byteSource(source, transfer) : source;
  return request<{ bytes: Uint8Array; removed: string[] }>(
    { op: "strip", source: value, extension },
    transfer,
  );
}

export function transformImage(
  bytes: Uint8Array,
  extension: string,
  spec: TransformSpec,
  format: string | null,
  quality = 84,
): Promise<Uint8Array> {
  return transformImageSource(bytes, extension, spec, format, quality).then((result) => result.bytes);
}

/** Every edit runs in the WASM core, in the worker, at any size (docs/LARGE_FILES_PLAN.md 4C). */
export function transformImageSource(
  source: ImageSource | Uint8Array,
  extension: string,
  spec: TransformSpec,
  format: string | null,
  quality = 84,
  previewSide = PREVIEW_MAX_SIDE,
): Promise<TransformResult> {
  const transfer: Transferable[] = [];
  const value = source instanceof Uint8Array ? byteSource(source, transfer) : source;
  return request<TransformResult>(
    { op: "transform", source: value, extension, spec, format, quality, previewSide },
    transfer,
  );
}

/** Compress tool for PNG: a palette PNG at `quality`. */
export function compressPng(bytes: Uint8Array, extension: string, quality: number): Promise<Uint8Array> {
  return compressPngSource(bytes, extension, quality);
}

export function compressPngSource(
  source: ImageSource | Uint8Array,
  extension: string,
  quality: number,
): Promise<Uint8Array> {
  const transfer: Transferable[] = [];
  const value = source instanceof Uint8Array ? byteSource(source, transfer) : source;
  return request<Uint8Array>({ op: "compress-png", source: value, extension, quality }, transfer);
}
