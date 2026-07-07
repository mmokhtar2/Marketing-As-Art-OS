/*
 * Production-ready Next.js route for /api/webhooks/meta
 * Enforces signature checking, idempotency, Meta handshake, and ML signal synchronization.
 */

import { createClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY?? process.env.SUPABASE_SECRET_KEY;
const META_APP_SECRET = process.env.META_APP_SECRET!;
const META_VERIFY_TOKEN = process.env.META_VERIFY_TOKEN?? 'maa_os_secure_handshake_2026';

if (!SUPABASE_URL ||!SUPABASE_SERVICE_ROLE_KEY ||!META_APP_SECRET) {
  throw new Error(
    'Missing required env vars for Meta webhook route: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, META_APP_SECRET'
  );
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

// ─── META HANDSHAKE VERIFICATION (REQUIRED FOR VALIDATION) ──────────────────
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === META_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

// ─── UTILS & NORMALIZATION ──────────────────────────────────────────────────
function verifyMetaSignature(rawBody: Buffer, signatureHeader: string | null): boolean {
  if (!signatureHeader) return false;
  const incoming = signatureHeader.replace(/^sha256=/, '');
  const expected = createHmac('sha256', META_APP_SECRET).update(rawBody).digest('hex');
  const incomingBuffer = Buffer.from(incoming, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  if (incomingBuffer.length!== expectedBuffer.length) return false;
  return timingSafeEqual(incomingBuffer, expectedBuffer);
}

function normalizeMetaMetrics(payload: any) {
  const entry = payload?.entry?.[0];
  const change = entry?.changes?.[0];
  const value = change?.value?? payload;

  const reach = Number(value?.reach?? value?.metrics?.reach?? value?.insights?.reach?? 0);
  const clicks = Number(value?.clicks?? value?.metrics?.clicks?? value?.insights?.clicks?? 0);
  const spend = Number(value?.spend?? value?.metrics?.spend?? value?.insights?.spend?? 0);

  return {
    eventId: `${entry?.id?? value?.id?? 'unknown'}_${entry?.time?? Date.now()}`,
    externalId: value?.post_id?? value?.ad_id?? value?.campaign_id?? entry?.id?? value?.id?? null,
    reach: Number.isFinite(reach)? reach : null,
    clicks: Number.isFinite(clicks)? clicks : null,
    spend: Number.isFinite(spend)? spend : null,
    engagementRate: value?.engagement_rate?? (reach? Number(((clicks / reach) * 100).toFixed(2)) : null),
    conversions: Number(value?.conversions?? value?.metrics?.conversions?? 0),
    payload: payload,
  };
}

async function getExistingDelivery(eventId: string) {
  const { data, error } = await supabase
   .from('webhook_deliveries')
   .select('id, status, retry_count')
   .eq('event_id', eventId)
   .eq('platform', 'meta')
   .maybeSingle(); // Prevents PGRST116 noise in logs
  if (error) throw error;
  return data;
}

async function createDelivery(eventId: string, payload: any) {
  const { data, error } = await supabase
   .from('webhook_deliveries')
   .insert([{ event_id: eventId, platform: 'meta', status: 'processing', payload, retry_count: 0 }])
   .select();
  if (error && error.code === '23505') return await getExistingDelivery(eventId);
  if (error) throw error;
  return data?.[0];
}

async function updateDeliveryStatus(
  eventId: string,
  status: 'completed' | 'failed' | 'dlq',
  payloadPatch: Partial<{ error_message: string; retry_count: number }>
) {
  const { error } = await supabase
   .from('webhook_deliveries')
   .update({ status, processed_at: new Date().toISOString(),...payloadPatch })
   .eq('event_id', eventId)
   .eq('platform', 'meta');
  if (error) throw error;
}

async function resolveContentPerformanceRow(externalId: string | null) {
  if (!externalId) return null;
  const { data, error } = await supabase
   .from('content_performance')
   .select('content_id, id, brand_id, metadata')
   .or(`content_id.eq.${externalId},metadata->>external_id.eq.${externalId},metadata->>post_id.eq.${externalId},metadata->>ad_id.eq.${externalId}`)
   .limit(1);
  if (error) throw error;
  return data?.[0]?? null;
}

async function applyMetricsToContent(row: any, metrics: ReturnType<typeof normalizeMetaMetrics>) {
  const updatePayload: Record<string, any> = {
    last_synced: new Date().toISOString(),
    metadata: {
     ...row.metadata,
      last_webhook: metrics.payload,
      last_webhook_sync_at: new Date().toISOString(),
    },
  };
  if (metrics.reach!== null) updatePayload.reach = metrics.reach;
  if (metrics.clicks!== null) updatePayload.clicks = metrics.clicks;
  if (metrics.spend!== null) updatePayload.metadata.spend = metrics.spend;
  if (metrics.engagementRate!== null) updatePayload.metadata.engagement_rate = metrics.engagementRate;
  if (metrics.conversions!== null) updatePayload.metadata.conversions = metrics.conversions;

  const { error } = await supabase.from('content_performance').update(updatePayload).eq('id', row.id);
  if (error) throw error;
}

async function applyMetricsToPrediction(outputId: string, metrics: ReturnType<typeof normalizeMetaMetrics>) {
  const updatePayload: Record<string, any> = {
    results_at: new Date().toISOString(),
    status: 'results_received',
  };
  if (metrics.reach!== null) updatePayload.actual_reach = metrics.reach;
  if (metrics.engagementRate!== null) updatePayload.actual_engagement = metrics.engagementRate;
  if (metrics.conversions!== null) updatePayload.actual_conversions = metrics.conversions;

  const { error } = await supabase
   .from('prediction_outcomes')
   .update(updatePayload)
   .eq('output_id', outputId)
   .eq('platform', 'meta');
  if (error) throw error;
}

// ─── CORE SIGNAL WEBHOOK INGESTION ──────────────────────────────────────────
export async function POST(request: NextRequest) {
  const rawBody = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get('x-hub-signature-256');

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid Meta HMAC signature' }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const metrics = normalizeMetaMetrics(payload);
  const eventId = metrics.eventId;
  if (!eventId) {
    return NextResponse.json({ error: 'Unable to resolve Meta event_id' }, { status: 400 });
  }

  let existingDelivery: any = null;

  try {
    existingDelivery = await getExistingDelivery(eventId);
    if (existingDelivery?.status === 'completed') {
      return NextResponse.json({ status: 'already_processed' }, { status: 200 });
    }
    if (existingDelivery?.status === 'processing') {
      return NextResponse.json({ status: 'already_processing' }, { status: 202 });
    }

    await createDelivery(eventId, payload);
    const contentRow = await resolveContentPerformanceRow(metrics.externalId);

    if (!contentRow) {
      await updateDeliveryStatus(eventId, 'completed', {
        error_message: 'No matching content_performance row found',
      });
      return NextResponse.json({ status: 'no_content_match', eventId }, { status: 200 });
    }

    await applyMetricsToContent(contentRow, metrics);
    if (contentRow.content_id) {
      await applyMetricsToPrediction(contentRow.content_id, metrics);
    }

    await updateDeliveryStatus(eventId, 'completed', { retry_count: 0 });
    return NextResponse.json({ status: 'completed', eventId }, { status: 200 });
  } catch (error: any) {
    const message = error?.message?? 'Unknown webhook processing error';
    const currentRetry = existingDelivery?.retry_count?? 0;

    await updateDeliveryStatus(eventId, currentRetry >= 5? 'dlq' : 'failed', {
      error_message: message,
      retry_count: currentRetry + 1,
    }).catch(() => null);

    return NextResponse.json({ error: message, status: 'failed', eventId }, { status: 500 });
  }
}
