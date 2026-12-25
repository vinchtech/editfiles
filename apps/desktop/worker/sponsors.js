// The sponsors on the desk. The owner keeps the list at cmsfor.app, which gives a few names at
// a time and moves on to the next every three hours.
//
// The desk asks this site for them (SPONSORS_PATH), and the Worker asks cmsfor.app, so the
// visitor's browser never contacts cmsfor.app. The request says nothing about the visitor.

import { CMS_SITE } from "./blog.js";

/** Where the desk asks for the list (src/lib/desk/sponsors.ts). */
export const SPONSORS_PATH = "/_ef/sponsors";
/** The panel on the desk has two columns of four. */
const ENDPOINT = `https://cmsfor.app/api/v1/sites/${CMS_SITE}/sponsors.json?show=8`;

const FRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const TIMEOUT_MS = 1500;

/** Checks the whole answer. One wrong sponsor makes the list wrong. */
function parse(body) {
  if (!Array.isArray(body?.sponsors)) throw new Error("cmsfor.app sent no list of sponsors");
  return body.sponsors.map((sponsor) => {
    const { name, href, category } = sponsor ?? {};
    if (typeof name !== "string" || !name.trim()) throw new Error("A sponsor has no name");
    if (typeof href !== "string" || !href.startsWith("https://") || !URL.canParse(href)) {
      throw new Error("A sponsor has no https link");
    }
    return { name: name.trim(), href, note: typeof category === "string" ? category.trim() : "" };
  });
}

/**
 * Keeps the list in memory for five minutes. After that, one more visitor gets the old list while
 * a new one comes in (`background`). Without an answer the last list stays, or there is none.
 * Never throws, and never waits longer than TIMEOUT_MS.
 */
export function createSponsors(endpoint = ENDPOINT) {
  let list;
  let freshUntil = 0;

  async function load(onError) {
    try {
      const response = await fetch(endpoint, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Sponsors returned HTTP ${response.status}`);
      list = parse(await response.json());
      freshUntil = Date.now() + FRESH_MS;
    } catch (error) {
      list ??= [];
      freshUntil = Date.now() + RETRY_MS;
      onError?.(error);
    }
    return list;
  }

  return async function sponsors({ background, onError } = {}) {
    if (list && Date.now() < freshUntil) return list;
    if (!list || !background) return load(onError);
    // Visitors who come in meanwhile do not ask again.
    freshUntil = Date.now() + RETRY_MS;
    background(load(onError));
    return list;
  };
}

export const sponsors = createSponsors();
