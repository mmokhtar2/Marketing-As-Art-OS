declare const process: { env: Record<string, string | undefined> };

export async function POST(req: Request): Promise<Response> {
  try {
    const { prompt, checkout_id }: { prompt?: string; checkout_id?: string } =
      await req.json();

    const dodoKey: string =
      process.env['DODO_PAYMENTS_API_KEY'] ??
      'HzoElTAFcifi94fm.3WWlTm9fChxrcEvSkocY8OkxeSZF9aVTEDRB1Fn2FP9uumNI';

    if (checkout_id) {
      const dodoRes = await fetch(
        `https://api.dodopayments.com/v1/checkouts/${checkout_id}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${dodoKey}`,
            'Content-Type': 'application/json',
          },
        }
      );

      if (!dodoRes.ok) {
        return Response.json(
          { error: 'DODO_API_ERROR', status: dodoRes.status },
          { status: 502 }
        );
      }

      const dodoData = await dodoRes.json();

      if (dodoData.status !== 'succeeded') {
        return Response.json({ error: 'PAYMENT_REQUIRED' }, { status: 402 });
      }
    }

    return Response.json({ success: true, message: 'System Handshake Complete' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return Response.json({ error: message }, { status: 500 });
  }
}