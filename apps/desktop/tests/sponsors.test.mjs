import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSponsors, withSponsors } from "../worker/sponsors.js";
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

const SLOT = '<p id="sponsors" class="public-sponsors svelte-x"></p>';

test("the footer gets one sentence with plain links", () => {
  const one = withSponsors(`<footer>${SLOT}</footer>`, [sponsor("Runsby", "https://runsby.com/")]);
  assert.equal(
    one,
    '<footer><p id="sponsors" class="public-sponsors svelte-x">Sponsors: <a href="https://runsby.com/" rel="noopener">Runsby</a></p></footer>',
  );
  const three = withSponsors(SLOT, [sponsor("A"), sponsor("B"), sponsor("C")]).replace(/<[^>]+>/g, "");
  assert.equal(three, "Sponsors: A, B and C");
});

test("a short name stays on one line, a long one may wrap", () => {
  const long = "The Very Long Name Of A Sponsor That Goes On For Sixty Chars";
  const text = withSponsors(SLOT, [sponsor("People Groups"), sponsor(long)]).replace(/<[^>]+>/g, "");
  assert.equal(text, `Sponsors: People\u00a0Groups and ${long}`);
});

test("names and links are escaped, and a $ in a name is only a $", () => {
  const html = withSponsors(SLOT, [sponsor(`<img src=x> & "$&" 'Co', a longer name`, `https://example.com/?a=1&b="><script>`)]);
  assert.ok(html.includes("&lt;img src=x&gt; &amp; &quot;$&amp;&quot; &#39;Co&#39;"));
  assert.ok(html.includes('href="https://example.com/?a=1&amp;b=&quot;&gt;&lt;script&gt;"'));
  assert.ok(!html.includes("<script>") && !html.includes("<img"));
});

test("without sponsors the paragraph stays empty", () => {
  assert.equal(withSponsors(SLOT, []), SLOT);
});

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
    assert.equal(asked[0].url, "https://cmsfor.app/api/v1/sites/site_40a65433bf697199a45f/sponsors.json?show=5");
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

test("the Worker fills /download, also after cmsfor.app was away, and leaves other pages alone", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const page = `<footer>${SLOT}</footer>`;
  const reports = [];
  const env = {
    ALERTFOR: { report: async (payload) => (reports.push(payload), { ok: true }) },
    ASSETS: {
      async fetch(request) {
        if (request.headers.get("if-none-match")) return new Response(null, { status: 304 });
        return new Response(page, {
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", etag: '"file"' },
        });
      },
    },
  };
  const get = async (path) => {
    const waiting = [];
    const request = new Request(`https://editfiles.app${path}`, { headers: { "if-none-match": '"file"' } });
    const response = await worker.fetch(request, env, { waitUntil: (promise) => waiting.push(promise) });
    await Promise.all(waiting);
    return response;
  };

  await withFeed(() => Promise.reject(new TypeError("Network connection lost")), async () => {
    const response = await get("/download");
    assert.equal(response.status, 200);
    assert.equal(await response.text(), page);
    assert.equal(reports.length, 1);
  });

  t.mock.timers.tick(61_000);
  await withFeed(() => answer(sponsor("Runsby")), async () => {
    await get("/download");
    const response = await get("/download");
    // The browser still has the file, but the sponsors can be new: always a whole page, without an ETag.
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("etag"), null);
    assert.equal(response.headers.get("cache-control"), "no-cache");
    assert.equal(response.headers.get("cross-origin-embedder-policy"), "require-corp");
    assert.match(await response.text(), />Sponsors: <a href="[^"]+" rel="noopener">Runsby<\/a><\/p>/);
  });

  assert.equal((await get("/desk")).status, 304);
});

test("the download page still has the empty paragraph the Worker looks for", async () => {
  const source = await readFile(new URL("../src/routes/download/+page.svelte", import.meta.url), "utf8");
  assert.notEqual(withSponsors(source, [sponsor("Runsby")]), source);
});
