export const MAA_CONFIG = {
  supabase: {
    url: "https://ftqbsvzwcwnvonyobgmn.supabase.co",
    key: "sb_publishable_3sUJDrBKBptdrrswOQ4pQQ_2SYad5FZ",
  },
  nvidia: {
    baseUrl: "https://integrate.api.nvidia.com/v1",
    key: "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",
  },
  apify: "apify_api_TXc7vL0qBXT503pPbr2a4agetc71Wg44nigG",
  resend: "re_Buqro4Uf_3qpBVNg3ZtkMA8EV4gne8eXY",
};

// NVIDIA Client Helper
export const fetchNeuralInference = async (prompt: string, model = "meta/llama-3.3-70b-instruct") => {
  const response = await fetch(`${MAA_CONFIG.nvidia.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${MAA_CONFIG.nvidia.key}`
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 1024
    })
  });
  return response.json();
};