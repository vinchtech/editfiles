import createLibheif from "libheif-js/libheif-wasm/libheif-bundle.mjs";

export type HeicReply =
  | { ok: true; png: Blob }
  /** For a browser whose workers have no canvas: the page makes the PNG. */
  | { ok: true; pixels: ImageData }
  | { ok: false; error: string };

const UNREADABLE = "This HEIC photo could not be read.";

async function decode(blob: Blob): Promise<HeicReply> {
  const libheif = createLibheif();
  const images = new libheif.HeifDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
  // A file can hold several photos; the primary one is the one other apps show.
  const image = images.find((item) => item.is_primary()) ?? images[0];
  if (!image) return { ok: false, error: UNREADABLE };
  const target = new ImageData(image.get_width(), image.get_height());
  const pixels = await new Promise<ImageData | null>((resolve) => image.display(target, resolve));
  if (!pixels) return { ok: false, error: UNREADABLE };
  if (typeof OffscreenCanvas === "undefined") return { ok: true, pixels };
  const canvas = new OffscreenCanvas(pixels.width, pixels.height);
  const context = canvas.getContext("2d");
  if (!context) return { ok: true, pixels };
  context.putImageData(pixels, 0, 0);
  return { ok: true, png: await canvas.convertToBlob({ type: "image/png" }) };
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Blob>) => void) | null;
  postMessage: (message: HeicReply) => void;
};

scope.onmessage = (event) => {
  decode(event.data).then(
    (reply) => scope.postMessage(reply),
    (error: unknown) => scope.postMessage({ ok: false, error: error instanceof Error ? error.message : UNREADABLE }),
  );
};
