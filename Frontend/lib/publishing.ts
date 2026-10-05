/**
 * Which platforms the backend publisher can post to (T07).
 *
 * Source of truth: GET /api/posts/platforms, built from
 * Backend/app/services/publisher.py (PLATFORMS = supported, UNSUPPORTED = not).
 * The connect page shows Post and Schedule only for these, so when the
 * publisher gains a platform the buttons appear with no frontend change.
 * If the list cannot be read, nothing is offered rather than everything.
 */

type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

type PlatformsBody = { platforms?: Record<string, { supported?: boolean }> };

export async function loadPublishablePlatforms(fetcher: Fetcher, backendUrl: string): Promise<Set<string>> {
  try {
    const res = await fetcher(`${backendUrl}/api/posts/platforms`);
    if (!res.ok) return new Set();
    const body = (await res.json()) as PlatformsBody;
    return new Set(
      Object.entries(body.platforms || {})
        .filter(([, p]) => p && p.supported === true)
        .map(([id]) => id),
    );
  } catch {
    return new Set();
  }
}

export function canPublish(platformId: string, publishable: Set<string>): boolean {
  return publishable.has(platformId);
}

/**
 * Turn an error `detail` from /api/posts/* into one sentence for the user.
 * Shapes (Backend/app/api/posts.py): {error: 'cannot_publish', platforms: {p: reason}},
 * {error: 'platform_not_connected', platforms: [p]}, {error: 'scheduled_in_the_past'}, or a string.
 */
export function describePostError(detail: unknown): string {
  if (typeof detail === 'string' && detail) return detail;
  if (detail && typeof detail === 'object') {
    const d = detail as { error?: string; platforms?: unknown };
    if (d.error === 'platform_not_connected' && Array.isArray(d.platforms)) {
      return `Not connected: ${d.platforms.join(', ')}. Connect it, then try again.`;
    }
    if (d.platforms && typeof d.platforms === 'object' && !Array.isArray(d.platforms)) {
      return Object.values(d.platforms as Record<string, string>).join(' ');
    }
    if (d.error === 'scheduled_in_the_past') return 'That time is in the past. Choose a later time.';
    if (d.error === 'scheduled_too_far_ahead') return 'Posts can be scheduled up to a year ahead.';
    if (d.error) return d.error.replace(/_/g, ' ');
  }
  return 'The post could not be saved.';
}
