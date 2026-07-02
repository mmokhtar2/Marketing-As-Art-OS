declare const process: { env: Record<string, string | undefined> };

export async function POST(req: Request): Promise<Response> {
  try {
    // ✅ Fixed: matches DODO_PAYMENTS_WEBHOOK_SECRET in .env
    const secret = process.env['DODO_PAYMENTS_WEBHOOK_SECRET'];
    const signature = (req.headers as Headers).get('dodo-signature') ?? '';

    if (secret && signature) {
      const body = await req.text();

      const encoder = new TextEncoder();
      const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
      const expectedSig = Array.from(new Uint8Array(sigBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      if (signature !== expectedSig) {
        return Response.json({ error: 'Invalid signature' }, { status: 401 });
      }

      const event = JSON.parse(body);
      await handleEvent(event);
    } else {
      const event = await req.json();
      await handleEvent(event);
    }

    return Response.json({ received: true }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleEvent(event: Record<string, unknown>) {
  const type = event.type as string;

  switch (type) {
    case 'payment.succeeded':
      console.log('✅ Payment succeeded:', event);
      // TODO: unlock Sentra access, send confirmation email, update DB
      break;

    case 'payment.failed':
      console.log('❌ Payment failed:', event);
      break;

    case 'refund.created':
      console.log('↩️ Refund created:', event);
      break;

    default:
      console.log(`Unhandled event type: ${type}`);
  }
}