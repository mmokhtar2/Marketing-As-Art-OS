/**
 * Activity log for /settings/activity (T05).
 *
 * Reads GET /api/logs, which the backend scopes to the signed-in account
 * (`.eq("user_id", owner_id)` in Backend/main.py). A failed read is reported
 * as "unavailable" so the screen never shows an empty list that would read as
 * "nothing happened".
 */

export type LogRow = {
  event_type?: string | null;
  content?: string | null;
  description?: string | null;
  status?: string | null;
  timestamp?: string | null;
  created_at?: string | null;
};

export type ActivityEntry = { action: string; type: string; status: string; at: string | null };

export type ActivityResult = { state: 'ok' | 'unavailable'; entries: ActivityEntry[] };

type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export function toActivityEntry(row: LogRow): ActivityEntry {
  const type = (row.event_type || 'event').toString();
  return {
    action: (row.content || row.description || type).toString(),
    type,
    status: row.status ? row.status.toString().toLowerCase() : 'not available',
    at: row.timestamp || row.created_at || null,
  };
}

export async function loadActivity(fetcher: Fetcher, backendUrl: string, limit = 50): Promise<ActivityResult> {
  try {
    const res = await fetcher(`${backendUrl}/api/logs?limit=${limit}`);
    if (!res.ok) return { state: 'unavailable', entries: [] };
    const body = (await res.json()) as { logs?: LogRow[] };
    return { state: 'ok', entries: (body.logs || []).map(toActivityEntry) };
  } catch {
    return { state: 'unavailable', entries: [] };
  }
}
