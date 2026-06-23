// C:\Users\Momok\Desktop\marketing-as-art\Frontend\lib\asset-map.ts
// UPDATED: Full mapping from the official schedule (26 assigned pages + default fallback)
// All backgrounds now point to the exact .jpg from the table. Unassigned pages are handled in PageWrapper only.

export const MAA_BACKGROUNDS: Record<string, string> = {
  // Core OS Pages (exact match to schedule)
  '/signup': '/assets/1.jpg',
  '/login': '/assets/7.jpg',
  '/onboarding': '/assets/2.jpg',
  '/dashboard': '/assets/19.jpg',
  '/mission-control': '/assets/27.jpg',
  '/profile': '/assets/25.jpg',
  '/settings': '/assets/26.jpg',
  '/plan': '/assets/20.jpg',
  '/brand-dna': '/assets/3.jpg',
  '/vision-lab': '/assets/4.jpg',
  '/intelligence': '/assets/33.jpg',
  '/intelligence-sub': '/assets/37.jpg',
  '/strategy-sync': '/assets/38.jpg',
  '/swot-workspace': '/assets/5.jpg',
  '/swot-2.0': '/assets/32.jpg',
  '/campaigns': '/assets/23.jpg',
  '/automation': '/assets/13.jpg',
  '/content-calendar': '/assets/10.jpg',
  '/evolution': '/assets/8.jpg',
  '/forecast': '/assets/9.jpg',
  '/sentiment': '/assets/21.jpg',
  '/competitive': '/assets/36.jpg',
  '/api': '/assets/34.jpg',
  '/archive': '/assets/31.jpg',
  '/system-logs': '/assets/39.jpg',
  '/master-view': '/assets/40.jpg',

  // Auth & Default (exact match to schedule)
  '/': '/assets/1.jpg',
  'default': '/assets/11.jpg'
};