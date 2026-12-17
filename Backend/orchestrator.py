import os
from openai import OpenAI

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


# SYSTEM IDENTITY: BIAA AI OS Orchestrator
client = OpenAI(
  base_url = "https://integrate.api.nvidia.com/v1",
  api_key = os.getenv("NVIDIA_API_KEY", "")
)

def generate_marketing_strategy(prompt):
    completion = client.chat.completions.create(
      model=_MODEL_MAIN,
      messages=[
          {"role": "system", "content": "You are the BIAA AI OS Virtual CMO. Your goal is strategic orchestration for luxury EMEA markets using Lean Six Sigma logic."},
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