/**
 * /api/zone/crm/connect/callback
 *
 * OAuth 2.0 callback handler for HubSpot / Zoho / Salesforce.
 * The CRM redirects here after the user grants permission.
 * This route forwards the authorization code to the MAA backend,
 * which exchanges it for tokens and stores them in crm_integrations.
 *
 * Redirect URIs registered with each CRM provider:
 *   https://marketing-as-art-os.vercel.app/api/zone/crm/connect/callback
 */
import { NextRequest, NextResponse } from 'next/server';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const code  = searchParams.get('code');
  const state = searchParams.get('state') || '';
  const error = searchParams.get('error');

  const base = new URL(request.url).origin;

  if (error) {
    return NextResponse.redirect(`${base}/crm?error=${encodeURIComponent(error)}`);
  }

  if (!code) {
    return NextResponse.redirect(`${base}/crm?error=no_code`);
  }

  // state = "platform:brand_id" or "platform:brand_id:data_center" (Zoho)
  const parts       = state.split(':');
  const platform    = parts[0] || '';
  const brand_id    = parts[1] || '';
  const data_center = parts[2] || 'com';

  if (!platform || !brand_id) {
    return NextResponse.redirect(`${base}/crm?error=invalid_state`);
  }

  try {
    const res = await fetch(`${BACKEND}/api/zone/crm/connect/exchange`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ platform, code, brand_id, data_center }),
    });

    if (!res.ok) {
      const msg = await res.text();
      return NextResponse.redirect(
        `${base}/crm?error=${encodeURIComponent(msg.slice(0, 120))}`
      );
    }

    return NextResponse.redirect(`${base}/crm?connected=${encodeURIComponent(platform)}`);
  } catch {
    return NextResponse.redirect(`${base}/crm?error=exchange_failed`);
  }
}
