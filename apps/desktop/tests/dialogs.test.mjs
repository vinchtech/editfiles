import assert from "node:assert/strict";
import test from "node:test";
import { openExtensions, withExtension } from "../src/lib/platform/tauri/dialogs.ts";

test("the Linux Open dialog lists upper-case extensions, and HEIC only on a Mac", () => {
  assert.deepEqual(openExtensions(["jpg", "heic"], "macos"), ["jpg", "heic"]);
  assert.deepEqual(openExtensions(["jpg", "heic"], "windows"), ["jpg"]);
  assert.deepEqual(openExtensions(["jpg", "heic"], "linux"), ["jpg", "JPG", "Jpg"]);
  assert.deepEqual(openExtensions(["*"], "linux"), ["*"]);
});

test("a name typed without an extension gets the one of the suggested file", () => {
  const png = { defaultPath: "/a/photo.png", filters: [{ name: "PNG", extensions: ["png"] }] };
  assert.equal(withExtension("/a/holiday", png), "/a/holiday.png");
  assert.equal(withExtension("/a/Q1.2024", png), "/a/Q1.2024.png");
  assert.equal(withExtension("/a.b/holiday", png), "/a.b/holiday.png");
  assert.equal(withExtension("/a/holiday.PNG", png), "/a/holiday.PNG");
  assert.equal(withExtension("/a/holiday.jpg", png), "/a/holiday.jpg");
  assert.equal(withExtension("/a/J.Smith", png), "/a/J.Smith.png");
  assert.equal(withExtension("/a/notes.conf", { defaultPath: "/a/notes.txt" }), "/a/notes.conf");
  const jpeg = { defaultPath: "photo.jpg", filters: [{ name: "JPEG", extensions: ["jpeg"] }] };
  assert.equal(withExtension("/a/holiday", jpeg), "/a/holiday.jpg");
  assert.equal(withExtension("/a/.env", { defaultPath: "/a/notes.txt" }), "/a/.env");
  assert.equal(withExtension("/a/Makefile", { defaultPath: "/a/Makefile copy" }), "/a/Makefile");
});
