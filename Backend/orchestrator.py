from openai import OpenAI

# SYSTEM IDENTITY: MAA AI Orchestrator
client = OpenAI(
  base_url = "https://integrate.api.nvidia.com/v1",
  api_key = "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"
)

def generate_marketing_strategy(prompt):
    completion = client.chat.completions.create(
      model="meta/llama-3.3-70b-instruct",
      messages=[
          {"role": "system", "content": "You are the MAA OS Virtual CMO. Your goal is strategic orchestration for luxury EMEA markets using Lean Six Sigma logic."},
          {"role": "user", "content": prompt}
      ],
      temperature=0.2,
      top_p=0.7,
      max_tokens=1024,
      stream=True
    )

    for chunk in completion:
      if chunk.choices and chunk.choices[0].delta.content is not None:
        print(chunk.choices[0].delta.content, end="")

# Run Sample
generate_marketing_strategy("Analyze the competitive landscape for an AI Marketing OS in Dubai.")