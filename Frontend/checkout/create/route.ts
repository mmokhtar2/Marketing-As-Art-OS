// Path: app/api/checkout/create/route.ts
// Called by your frontend to generate a Dodo Payments checkout URL

declare const process: { env: Record<string, string | undefined> };

export async function POST(req: Request): Promise<Response> {
  try {
    const { product_id, customer_email } = await req.json();

    const dodoKey = process.env['DODO_PAYMENTS_API_KEY'];
    const returnUrl = process.env['DODO_PAYMENTS_RETURN_URL'];

    if (!dodoKey) {
      return Response.json({ error: 'Missing API key' }, { status: 500 });
    }

    // Create a checkout session with Dodo Payments
    const res = await fetch('https://api.dodopayments.com/v1/checkouts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${dodoKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        product_id,                  // Your Dodo product ID
        customer_email,              // Pre-fill customer email (optional)
        return_url: returnUrl,       // Where to redirect after success
        metadata: {
          source: 'sentra_checkout', // Tag so you can identify it in webhooks
        },
      }),
    });

    if (!res.ok) {
      const err = await res.json();
      return Response.json({ error: err }, { status: 502 });
    }

    const data = await res.json();

    // Return the checkout URL to the frontend
    return Response.json({ checkout_url: data.url, checkout_id: data.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return Response.json({ error: message }, { status: 500 });
  }
}