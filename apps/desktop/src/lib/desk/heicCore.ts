import type { HeicReply } from "./heic-worker";
import { reportError, reportWorkerError } from "./telemetry";

/** One worker per photo: ending it is what gives the decoder's memory back. */
function decodeInWorker(blob: Blob, signal?: AbortSignal): Promise<HeicReply> {
  return new Promise<HeicReply>((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = new Worker(new URL("./heic-worker.ts", import.meta.url), { type: "module" });
    const finish = (settle: () => void) => {
      signal?.removeEventListener("abort", cancel);
      worker.terminate();
      settle();
    };
    const cancel = () => finish(() => reject(signal?.reason));
    signal?.addEventListener("abort", cancel, { once: true });
    worker.onmessage = (event: MessageEvent<HeicReply>) => finish(() => resolve(event.data));
    worker.onerror = (event: ErrorEvent) => {
      reportWorkerError("image", event);
      finish(() => reject(new Error("The HEIC reader stopped unexpectedly. Try again.")));
    };
    worker.postMessage(blob);
  });
}

/** A HEIC or HEIF photo as a full-size PNG. */
export async function heicToPng(blob: Blob, signal?: AbortSignal): Promise<Blob> {
  const reply = await decodeInWorker(blob, signal);
  if (!reply.ok) {
    const error = new Error(reply.error);
    reportError(error, { subsystem: "image", operation: "heic_decode", kind: "image" });
    throw error;
  }
  if ("png" in reply) return reply.png;
  const canvas = document.createElement("canvas");
  canvas.width = reply.pixels.width;
  canvas.height = reply.pixels.height;
  canvas.getContext("2d")?.putImageData(reply.pixels, 0, 0);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) throw new Error("This browser could not prepare the image.");
  return png;
}
