// app/api/orchestration/route.ts
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { prompt } = await req.json();

    // 1. Fetch Market Data from SerpApi
    const serpApiKey = process.env.SERPAPI_KEY;
    if (!serpApiKey) {
      return NextResponse.json({ error: "SERPAPI_KEY_MISSING" }, { status: 500 });
    }

    const serpUrl = `https://serpapi.com/search.json?q=${encodeURIComponent(prompt)}&api_key=${serpApiKey}`;
    const marketData = await fetch(serpUrl, { method: 'GET' });
    
    if (!marketData.ok) {
      return NextResponse.json({ error: "SERP_API_FETCH_FAILED" }, { status: 502 });
    }
    const marketJson = await marketData.json();

    // 2. Synthesize with NVIDIA Neural Engine
    const nvidiaKey = process.env.NVIDIA_API_KEY;
    if (!nvidiaKey) {
      return NextResponse.json({ error: "NVIDIA_API_KEY_MISSING" }, { status: 500 });
    }

    const aiResponse = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${nvidiaKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "deepseek-ai/deepseek-v3.2", // Swapped to match your provided API text configuration
        messages: [
          {
            role: "system",
            content: "You are the central intelligence for Marketing As Art. Output precise, data-dense analysis."
          },
          {
            role: "user",
            content: `Analyze this market data: ${JSON.stringify(marketJson.organic_results?.slice(0, 3))} based on user prompt: ${prompt}`
          }
        ],
        temperature: 0.7,
        top_p: 0.95,
        max_tokens: 2048,
      })
    });

    if (!aiResponse.ok) {
      const errorText = await aiResponse.text();
      return NextResponse.json({ error: "NVIDIA_ENGINE_FAILED", details: errorText }, { status: 502 });
    }

    const aiJson = await aiResponse.json();

    // 3. Return Payload
    return NextResponse.json({
      success: true,
      data: {
        market_signals: marketJson.organic_results,
        synthesis: aiJson.choices[0]?.message?.content || "No synthesis generated."
      }
    }, { status: 200 });

  } catch (error: any) {
    return NextResponse.json({ error: "ORCHESTRATION_FAULT", details: error.message }, { status: 500 });
  }
}