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

const API_KEY_PROVIDERS = ["shopify", "woocommerce", "meta_pixel", "semrush", "hotjar", "mailchimp", "klaviyo"];

export const STATUS_TIMEOUT_MS = 15000;

/** null = the status could not be read (error or timeout), which is not "disconnected". */
async function isConnected(path: string): Promise<boolean | null> {
  try {
    const res = await authedFetch(`${BACKEND_URL}${path}`, { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) });
    return res.ok ? Boolean((await res.json()).connected) : null;
  } catch {
    return null; // one provider's status must not take down the rest
  }
}

export type TileState = 'connected' | 'disconnected' | 'unavailable';

/** Ask the backend what is connected. `onAnswer` fires as each answer arrives. */
export async function fetchConnectedTiles(
  onFound?: (tiles: string[]) => void,
  onAnswer?: (tiles: string[], state: TileState) => void,
): Promise<Set<string>> {
  const found = new Set<string>();
  const check = async (path: string, tiles: string[]) => {
    const connected = await isConnected(path);
    onAnswer?.(tiles, connected === null ? 'unavailable' : connected ? 'connected' : 'disconnected');
    if (!connected) return;
    tiles.forEach((t) => found.add(t));
    onFound?.(tiles);
  };
  await Promise.all([
    ...Object.entries(PROVIDER_TILES).map(([p, tiles]) => check(`/api/auth/${p}/status`, tiles)),
    ...API_KEY_PROVIDERS.map((p) => check(`/api/integrations/status/${p}`, [p])),
  ]);
  return found;
}
