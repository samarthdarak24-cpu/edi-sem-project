// Single source of truth for crop photography.
//
// Every crop the platform lists (tomato, onion, wheat, pomegranate, potato,
// grapes, soybean, cotton, banana, chilli, rice …) resolves to a real image
// here, so no card, quality scan or listing is ever rendered without one.
//
// Why this exists: produce rows store `images` as a JSON *string* in SQLite,
// and 72 of the 97 seeded listings had an empty array. Consumers that read
// `images[0]` on that string produced garbage srcs such as "/buyer/[" — a
// broken image on the buyer marketplace. `normalizeImages()` fixes the shape;
// `cropImage()` guarantees there is always something to show.
//
// Every URL below was verified to return HTTP 200.

// Wikimedia Commons is used for a few crops where the old Unsplash id showed
// an unrelated subject (cotton→daisy, soybean→forest, grapes→orange juice).
// `{w}` is substituted with the requested width.
const WIKI = (file: string) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${file}?width={w}`;

const U = (id: string, w = 600) => {
  if (/^https?:\/\//i.test(id)) return id.replace(/\{w\}/g, String(w));
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;
};

/**
 * Full image URL for a raw Unsplash photo id.
 *
 * Exported so fixtures (the Dexie seed, static mock cards) can pin a specific
 * photo while still going through one place that builds the URL.
 */
export function photoUrl(photoId: string, width = 600): string {
  return U(photoId, width);
}

/** Unsplash photo id per crop, keyed by lower-cased crop name. */
const CROP_PHOTO_IDS: Record<string, string> = {
  tomato: 'photo-1592924357228-91a4daadcfea',
  onion: 'photo-1618512496248-a07fe83aa8cb',
  'red onion': 'photo-1618512496248-a07fe83aa8cb',
  wheat: 'photo-1574323347407-f5e1ad6d020b',
  pomegranate: WIKI('Pomegranate02_edit.jpg'),
  potato: 'photo-1518977676601-b53f82aba655',
  grapes: WIKI('Close_up_grapes.jpg'),
  soybean: WIKI('Soybean.USDA.jpg'),
  cotton: WIKI('Cotton_boll_nearly_ready_for_harvest.jpg'),
  banana: 'photo-1574226516831-e1dff420e562',
  chilli: WIKI('Dried_Capsicum_annuum-Red_Chilli_Pepper_on_Nanglo.jpg'),
  chili: WIKI('Dried_Capsicum_annuum-Red_Chilli_Pepper_on_Nanglo.jpg'),
  rice: 'photo-1586201375761-83865001e31c',
  'basmati rice': 'photo-1586201375761-83865001e31c',
  maize: 'photo-1551754655-cd27e38d2076',
  corn: 'photo-1551754655-cd27e38d2076',
  chana: 'photo-1515543904379-3d757afe72e4',
  chickpea: 'photo-1515543904379-3d757afe72e4',
  turmeric: 'photo-1615485500704-8e990f9900f7',
  sugarcane: WIKI('Cut_sugarcane.jpg'),
};

/** Shown when a crop has no entry above (unknown or freshly added produce). */
export const GENERIC_PRODUCE_IMAGE = U('photo-1596040033229-a9821ebd058d');
/** Market-style shot used where a single item cannot be identified. */
export const PRODUCE_MARKET_IMAGE = U('photo-1596040033229-a9821ebd058d');

/**
 * Image URL for a crop name.
 *
 * Matching is case-insensitive and substring-based, so "Red Onion",
 * "Tomato (Hybrid)" and "tomato" all resolve. Unknown crops fall back to a
 * generic produce photo rather than rendering a broken image.
 */
export function cropImage(cropName?: string | null, width = 600): string {
  const name = (cropName ?? '').toLowerCase().trim();
  if (name) {
    if (CROP_PHOTO_IDS[name]) return U(CROP_PHOTO_IDS[name], width);
    const hit = Object.keys(CROP_PHOTO_IDS).find((k) => name.includes(k));
    if (hit) return U(CROP_PHOTO_IDS[hit], width);
  }
  return U('photo-1596040033229-a9821ebd058d', width);
}

/** True when a value is usable as an <img src>. */
function isUsableUrl(v: unknown): v is string {
  // Uploaded farmer photos are `data:image/…;base64,…` URLs — valid <img>
  // sources that must survive normalization, or uploads are silently replaced
  // by the crop's stock photo. Root-relative paths count; `//…` does not.
  return (
    typeof v === 'string' &&
    /^(?:https?:\/\/|data:image\/|\/(?!\/))/i.test(v.trim())
  );
}

/**
 * Coerce whatever a row carries in `images` into a real `string[]`.
 *
 * SQLite cannot store arrays, so the column is a JSON string: `["https://…"]`.
 * Indexing that string yields "[" — the bug this guards against. Accepts an
 * array, a JSON string, or nothing at all.
 */
export function normalizeImages(raw: unknown): string[] {
  const list = (() => {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string' && raw.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    if (typeof raw === 'string' && isUsableUrl(raw)) return [raw];
    return [];
  })();
  return list.filter(isUsableUrl).map((u) => u.trim());
}

/**
 * Images for a produce row, guaranteed non-empty.
 *
 * Uses the row's own photos when present, otherwise falls back to the crop's
 * registry image so every card renders produce — never a blank box.
 */
export function imagesFor(row: { images?: unknown; cropName?: string | null }, width = 600): string[] {
  const own = normalizeImages(row?.images);
  return own.length ? own : [cropImage(row?.cropName, width)];
}