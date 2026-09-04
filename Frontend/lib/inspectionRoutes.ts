// Centralized registry for the private, unlisted inspection routes.
//
// Each entry maps a high-entropy, unguessable token to the existing MAA
// product it exposes. This is the SINGLE SOURCE OF TRUTH: the token list
// lives only here — middleware.ts and the inspection page both import it
// rather than hardcoding tokens themselves.
//
// These routes are NOT a new product. They render the exact existing
// page component at app/(dashboard)/<slug>/page.tsx, unchanged, with only
// the NvidiaInspectionBanner (see components/nvidia/) added above it.
//
// Contains no NVIDIA wording, no internal IDs, no user IDs, no emails, no
// credentials, no database keys — just an opaque token, a route slug, and
// a display name.
export type InspectionRoute = {
  token: string;
  slug: string;
  productName: string;
};

export const INSPECTION_ROUTES: Record<string, InspectionRoute> = {
  'dGlGErUUPEaMe': { token: 'dGlGErUUPEaMe', slug: 'strategy-engine', productName: 'Strategy Engine' },
  'bIlcvcu3J6aao': { token: 'bIlcvcu3J6aao', slug: 'the-war-room', productName: 'The War Room' },
  '9uZnVgSqSoNkH': { token: '9uZnVgSqSoNkH', slug: 'market-opportunity', productName: 'Market Opportunity' },
  'LAhUm2ENoi084': { token: 'LAhUm2ENoi084', slug: 'intelligence', productName: 'Intelligence' },
  'sQozwf1qNRpYg': { token: 'sQozwf1qNRpYg', slug: 'campaigns', productName: 'Campaigns' },
  'APfHomgwpW3HL': { token: 'APfHomgwpW3HL', slug: 'vision-lab', productName: 'Vision Lab' },
};

export function isInspectionToken(token: string): boolean {
  return Object.prototype.hasOwnProperty.call(INSPECTION_ROUTES, token);
}

export function getInspectionRoute(token: string): InspectionRoute | undefined {
  return INSPECTION_ROUTES[token];
}
