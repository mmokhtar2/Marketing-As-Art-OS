import type { MetadataRoute } from 'next';

/**
 * /sitemap.xml — added 2026-08-31.
 *
 * The path returned 404, so Google had no canonical list of the pages worth
 * indexing and was left to discover them by crawling. That matters here more
 * than usual: almost every route in this app is behind authentication and
 * renders an empty shell to a crawler, so unguided discovery wastes crawl
 * budget on pages that will never rank and slows re-crawling of the few that
 * should.
 *
 * Only genuinely public pages are listed. Listing an authenticated route would
 * be actively harmful — Google treats a sitemap entry as a claim that the URL
 * is worth indexing.
 */
const BASE = 'https://www.biaaai.com';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${BASE}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    // Company + team page (added 2026-09-24). Public, and the page a reviewer
    // or prospect is most likely to look for after the homepage.
    { url: `${BASE}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/faq`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/legal/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE}/legal/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE}/data-delete`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE}/login`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];
}
