/** One of the names in the panel on the desk. The list is kept at cmsfor.app, not here. */
export interface Sponsor {
  name: string;
  href: string;
  /** What it is, in a few words. Can be empty. */
  note: string;
}

/**
 * Today's sponsors, from this site itself (worker/sponsors.js). Without a list there is no panel:
 * offline, and in the Mac app, which has no Worker.
 */
export async function loadSponsors(): Promise<Sponsor[]> {
  try {
    const response = await fetch("/_ef/sponsors", { headers: { accept: "application/json" } });
    if (!response.ok) return [];
    const { sponsors } = (await response.json()) as { sponsors?: Sponsor[] };
    return Array.isArray(sponsors) ? sponsors.filter(({ href }) => href.startsWith("https://")) : [];
  } catch {
    return [];
  }
}

export interface Wallpaper {
  id: string;
  name: string;
}

// Each wallpaper has a light and a dark file; the desk shows the one matching the theme.
export const WALLPAPERS: Wallpaper[] = [
  { id: "01-still-lake", name: "Still lake" },
  { id: "02-fresh-leaves", name: "Fresh leaves" },
  { id: "03-warm-haze", name: "Warm haze" },
  { id: "04-frosted-glass", name: "Frosted glass" },
  { id: "05-lavender-dawn", name: "Lavender dawn" },
  { id: "06-sunlit-shallows", name: "Sunlit shallows" },
];

export const DEFAULT_WALLPAPER = "01-still-lake";
export const DESK_WALLPAPER_ROOT = "/desk-assets/wallpapers";

export function wallpaperFile(id: string, theme: "light" | "dark", thumb = false): string {
  return thumb ? `${DESK_WALLPAPER_ROOT}/thumbs/${id}-${theme}.jpg` : `${DESK_WALLPAPER_ROOT}/${id}-${theme}.png`;
}
