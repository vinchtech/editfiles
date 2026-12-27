declare module "libheif-js/libheif-wasm/libheif-bundle.mjs" {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    is_primary(): boolean;
    /** Fills the target with 8-bit RGBA, or gives null when the photo cannot be decoded. */
    display(target: ImageData, done: (result: ImageData | null) => void): void;
  }
  export default function createLibheif(): {
    HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] };
  };
}
