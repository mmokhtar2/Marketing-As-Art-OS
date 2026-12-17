import { authedFetch } from "@/lib/api/authedFetch";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "https://marketing-as-art-backend.onrender.com";

/** OAuth provider -> the catalogue tiles one grant connects. */
export const PROVIDER_TILES: Record<string, string[]> = {
  google: ["ga4", "youtube", "gcal"],
  meta: ["meta_ads", "instagram", "facebook"],
  linkedin: ["linkedin"],
  tiktok: ["tiktok"],
  snapchat: ["snapchat_ads"],
  shopline: ["shopline"],
  twitter: ["twitter"],
  pinterest: ["pinterest"],
  hubspot: ["hubspot"],
  salesforce: ["salesforce"],
  zoho: ["zoho"],
};

const API_KEY_TILES = ['shopify', 'woocommerce', 'meta_pixel', 'semrush', 'hotjar', 'mailchimp', 'klaviyo'];
const ALL_TILES = [...Object.values(PROVIDER_TILES).flat(), ...API_KEY_TILES];

export const STATUS_TIMEOUT_MS = 15000;

export type TileState = 'connected' | 'disconnected' | 'unavailable';

/** Ask the backend what is connected, in one call. `onAnswer` also reports "unavailable",
 *  which is not the same as "disconnected". */
export async function fetchConnectedTiles(
  onFound?: (tiles: string[]) => void,
  onAnswer?: (tiles: string[], state: TileState) => void,
): Promise<Set<string>> {
  const found = new Set<string>();
  let providers: string[] | null = null;
  try {
    const res = await authedFetch(`${BACKEND_URL}/api/integrations/status`, { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) });
    if (res.ok) providers = (await res.json()).connected ?? [];
  } catch {
    providers = null;
  }
  if (providers === null) {
    onAnswer?.(ALL_TILES, 'unavailable');
    return found;
  }
  for (const p of providers) for (const t of PROVIDER_TILES[p] ?? [p]) found.add(t);
  if (found.size) onFound?.([...found]);
  onAnswer?.([...found], 'connected');
  onAnswer?.(ALL_TILES.filter((t) => !found.has(t)), 'disconnected');
  return found;
}
