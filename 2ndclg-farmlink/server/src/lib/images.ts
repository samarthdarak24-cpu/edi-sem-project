// Server-side crop image registry + normalisation.
//
// SQLite has no array type, so `ProduceListing.images` is stored as a JSON
// string and came back to the client as `"[\"https://…\"]"`. Every consumer
// expects `string[]` (`ProduceListing.images: string[]` in src/system/types.ts),
// and the ones that index it directly produced garbage srcs such as "/buyer/["
// — a broken image on the buyer marketplace.
//
// `listingWithImages()` parses the column on the way out and fills in the
// crop's registry photo when a listing has none, so no card is ever blank.

const WIKI = (file: string) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${file}?width={w}`;

const U = (id: string, w = 600) => {
  if (/^https?:\/\//i.test(id)) return id.replace(/\{w\}/g, String(w));
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;
};

/** Photo id or URL template per crop, keyed by lower-cased crop name. */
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

const GENERIC_ID = 'photo-1596040033229-a9821ebd058d';

/** Image URL for a crop name; unknown crops get a generic produce photo. */
export function cropImage(cropName?: string | null, width = 600): string {
  const name = (cropName ?? '').toLowerCase().trim();
  if (name) {
    if (CROP_PHOTO_IDS[name]) return U(CROP_PHOTO_IDS[name], width);
    const hit = Object.keys(CROP_PHOTO_IDS).find((k) => name.includes(k));
    if (hit) return U(CROP_PHOTO_IDS[hit], width);
  }
  return U(GENERIC_ID, width);
}

function isUsableUrl(v: unknown): v is string {
  // Uploaded farmer photos arrive as `data:image/...;base64,…` URLs — those are
  // legitimate <img> sources and must survive, or every upload is silently
  // replaced by the crop's stock photo. Root-relative paths (e.g. /uploads/…)
  // are likewise valid; protocol-relative `//…` is not.
  return (
    typeof v === 'string' &&
    /^(?:https?:\/\/|data:image\/|\/(?!\/))/i.test(v.trim())
  );
}

/** Parse the stored `images` column into a real array. */
export function parseImages(raw: unknown): string[] {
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
 * Return a produce row with `images` as a usable array.
 *
 * Falls back to the crop's photo when the row has none, so a listing can never
 * render as an empty box.
 */
export function listingWithImages<T extends { images?: unknown; cropName?: string | null }>(
  row: T,
  width = 600,
): T & { images: string[] } {
  const own = parseImages(row?.images);
  return { ...row, images: own.length ? own : [cropImage(row?.cropName, width)] };
}

/** Map a list of produce rows through `listingWithImages`. */
export function listingsWithImages<T extends { images?: unknown; cropName?: string | null }>(
  rows: T[],
  width = 600,
): (T & { images: string[] })[] {
  return (rows ?? []).map((r) => listingWithImages(r, width));
}