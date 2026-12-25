// The sponsors in the footer of /download. The owner keeps the list at cmsfor.app, which gives
// a few names at a time and moves on to the next every three hours.
//
// The Worker asks for them itself, so the links are in the page and the visitor's browser never
// contacts cmsfor.app. The request says nothing about the visitor.

import { CMS_SITE } from "./blog.js";

/** Five names fit on one line of the footer, and on two on a phone. */
const ENDPOINT = `https://cmsfor.app/api/v1/sites/${CMS_SITE}/sponsors.json?show=5`;
/** The empty paragraph the build leaves in the footer (src/routes/download/+page.svelte). */
const SLOT = /(<p id="sponsors"[^>]*>)<\/p>/;

const FRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const TIMEOUT_MS = 1500;

/** Checks the whole answer. One wrong sponsor makes the list wrong. */
function parse(body) {
  if (!Array.isArray(body?.sponsors)) throw new Error("cmsfor.app sent no list of sponsors");
  return body.sponsors.map((sponsor) => {
    const { name, href } = sponsor ?? {};
    if (typeof name !== "string" || !name.trim()) throw new Error("A sponsor has no name");
    if (typeof href !== "string" || !href.startsWith("https://") || !URL.canParse(href)) {
      throw new Error("A sponsor has no https link");
    }
    return { name: name.trim(), href };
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

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text) => text.replace(/[&<>"']/g, (character) => ESCAPES[character]);

/** Up to this length a name stays on one line; a longer one may wrap. */
const WHOLE_NAME = 30;
const keepWhole = (name) => (name.length > WHOLE_NAME ? name : name.replaceAll(" ", "\u00a0"));

/** Fills the empty paragraph with one sentence. Without sponsors it stays empty, and CSS hides it. */
export function withSponsors(html, list) {
  if (list.length === 0) return html;
  const links = list.map(
    ({ name, href }) => `<a href="${escapeHtml(href)}" rel="noopener">${escapeHtml(keepWhole(name))}</a>`,
  );
  const last = links.pop();
  const names = links.length > 0 ? `${links.join(", ")} and ${last}` : last;
  return html.replace(SLOT, (_, open) => `${open}Sponsors: ${names}</p>`);
}
