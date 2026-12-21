const COMPARE_CHUNK_BYTES = 4 * 1024 * 1024;

/**
 * Whether two files hold the same bytes. Reads a slice at a time and stops at the first
 * difference, so a large file is never held in memory. False when cancelled.
 */
export async function sameBytes(a: Blob, b: Blob, signal?: AbortSignal): Promise<boolean> {
  if (a.size !== b.size) return false;
  for (let start = 0; start < a.size; start += COMPARE_CHUNK_BYTES) {
    if (signal?.aborted) return false;
    const end = start + COMPARE_CHUNK_BYTES;
    const [left, right] = await Promise.all([
      a.slice(start, end).arrayBuffer(),
      b.slice(start, end).arrayBuffer(),
    ]);
    const x = new Uint8Array(left);
    const y = new Uint8Array(right);
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return false;
  }
  return true;
}
