import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSponsors } from "../worker/sponsors.js";
import worker from "../worker/index.js";

const sponsor = (name, href = "https://example.com/?utm_source=editfiles&utm_medium=sponsors") => ({ name, href });
const answer = (...sponsors) => Response.json({ sponsors });

/** Runs `run` with cmsfor.app answering through `reply`, and returns the requests it got. */
async function withFeed(reply, run) {
  const original = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), init });
    return reply(asked.length);
  };
  try {
    await run(asked);
  } finally {
    globalThis.fetch = original;
  }
}

test("the list is kept for five minutes, then shown once more while a new one comes in", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  await withFeed((count) => answer(sponsor(`List ${count}`)), async (asked) => {
    const sponsors = createSponsors();
    const waiting = [];
    const background = (promise) => waiting.push(promise);
    const names = async () => (await sponsors({ background })).map(({ name }) => name);

    assert.deepEqual(await names(), ["List 1"]);
    t.mock.timers.tick(4 * 60_000);
    assert.deepEqual(await names(), ["List 1"]);
    assert.equal(asked.length, 1);

    t.mock.timers.tick(61_000);
    assert.deepEqual(await names(), ["List 1"]);
    await Promise.all(waiting);
    assert.deepEqual(await names(), ["List 2"]);
    assert.equal(asked.length, 2);
  });
});

test("the request says nothing about the visitor", async () => {
  await withFeed(() => answer(), async (asked) => {
    await createSponsors()();
    assert.equal(asked[0].url, "https://cmsfor.app/api/v1/sites/site_40a65433bf697199a45f/sponsors.json?show=8");
    assert.deepEqual(asked[0].init.headers, { accept: "application/json" });
    assert.ok(asked[0].init.signal instanceof AbortSignal);
  });
});

const BAD_ANSWERS = {
  "an HTTP error": () => new Response("no", { status: 503 }),
  "no JSON": () => new Response("<html>"),
  "no list": () => Response.json({ sponsors: "none" }),
  "a sponsor without a name": () => answer(sponsor("Good"), sponsor("  ")),
  "a link that is not https": () => answer(sponsor("Good"), sponsor("Bad", "javascript:alert(1)")),
  "an empty sponsor": () => answer(null),
  "no answer": () => Promise.reject(new DOMException("The operation timed out", "TimeoutError")),
};
for (const [name, reply] of Object.entries(BAD_ANSWERS)) {
  test(`${name}: reported, nothing shown, and the last good list stays`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"] });
    const errors = [];
    const onError = (error) => errors.push(error);

    await withFeed(reply, async (asked) => {
      const sponsors = createSponsors();
      assert.deepEqual(await sponsors({ onError }), []);
      assert.deepEqual(await sponsors({ onError }), []);
      assert.equal(asked.length, 1, "no new request within a minute");
      assert.equal(errors.length, 1);
    });

    await withFeed((count) => (count === 1 ? answer(sponsor("Kept")) : reply()), async () => {
      const sponsors = createSponsors();
      await sponsors({ onError });
      t.mock.timers.tick(6 * 60_000);
      assert.equal((await sponsors({ onError }))[0].name, "Kept");
      assert.equal(errors.length, 2);
    });
  });
}

test("the desk gets the list from this site, also after cmsfor.app was away", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const reports = [];
  const env = {
    ALERTFOR: { report: async (payload) => (reports.push(payload), { ok: true }) },
    ASSETS: { fetch: async () => new Response("a file") },
  };
  const get = async (path) => {
    const waiting = [];
    const response = await worker.fetch(new Request(`https://editfiles.app${path}`), env, { waitUntil: (promise) => waiting.push(promise) });
    await Promise.all(waiting);
    return response;
  };

  await withFeed(() => Promise.reject(new TypeError("Network connection lost")), async () => {
    const response = await get("/_ef/sponsors");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { sponsors: [] });
    assert.equal(reports.length, 1);
  });

  t.mock.timers.tick(61_000);
  await withFeed(() => answer({ ...sponsor(" Runsby "), category: "Linux directory" }, sponsor("Manolea")), async (asked) => {
    await get("/_ef/sponsors");
    const response = await get("/_ef/sponsors");
    assert.equal(response.headers.get("cross-origin-embedder-policy"), "require-corp");
    assert.equal(response.headers.get("cache-control"), "public, max-age=300");
    assert.deepEqual((await response.json()).sponsors, [
      { ...sponsor("Runsby"), note: "Linux directory" },
      { ...sponsor("Manolea"), note: "" },
    ]);
    assert.equal(await (await get("/download")).text(), "a file");
    assert.equal(asked.length, 1);
  });
});

test("no sponsor is typed into the desk", async () => {
  const source = await readFile(new URL("../src/lib/desk/sponsors.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /https:\/\/\w/);
});
