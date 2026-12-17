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

async function isConnected(path: string): Promise<boolean> {
  try {
    const res = await authedFetch(`${BACKEND_URL}${path}`);
    return res.ok && Boolean((await res.json()).connected);
  } catch {
    return false; // one provider's status must not take down the rest
  }
}

/** Ask the backend what is connected. `onFound` fires as each answer arrives. */
export async function fetchConnectedTiles(onFound?: (tiles: string[]) => void): Promise<Set<string>> {
  const found = new Set<string>();
  const check = async (path: string, tiles: string[]) => {
    if (!(await isConnected(path))) return;
    tiles.forEach((t) => found.add(t));
    onFound?.(tiles);
  };
  await Promise.all([
    ...Object.entries(PROVIDER_TILES).map(([p, tiles]) => check(`/api/auth/${p}/status`, tiles)),
    ...API_KEY_PROVIDERS.map((p) => check(`/api/integrations/status/${p}`, [p])),
  ]);
  return found;
}
