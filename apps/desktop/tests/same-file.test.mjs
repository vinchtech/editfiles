import assert from "node:assert/strict";
import test from "node:test";
import { sameBytes } from "../src/lib/desk/sameFile.ts";

test("files of the same size are only the same when their contents match", async () => {
  assert.equal(await sameBytes(new Blob(["a,100"]), new Blob(["a,100"])), true);
  assert.equal(await sameBytes(new Blob(["a,100"]), new Blob(["a,900"])), false);
  assert.equal(await sameBytes(new Blob(["a"]), new Blob(["ab"])), false);
  assert.equal(await sameBytes(new Blob([]), new Blob([])), true);
});

test("a difference after the first chunk is found", async () => {
  const before = new Uint8Array(9 * 1024 * 1024);
  const after = before.slice();
  after[after.length - 1] = 1;
  assert.equal(await sameBytes(new Blob([before]), new Blob([before])), true);
  assert.equal(await sameBytes(new Blob([before]), new Blob([after])), false);
});
