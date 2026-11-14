import os
import asyncio
from openai import OpenAI
from dotenv import load_dotenv

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


load_dotenv()

# We are using NVIDIA's Cloud GPU - No local GPU needed
client = OpenAI(
    base_url="https://integrate.api.nvidia.com/v1",
    api_key=os.getenv("NVIDIA_API_KEY")
)

async def check_cloud_link():
    print("🛰️ TESTING CLOUD GPU BRIDGE (NO LOCAL GPU REQUIRED)...")
    try:
        # Testing if your local PC can trigger the NVIDIA Cloud Llama model
        response = client.chat.completions.create(
            model=_MODEL_MAIN,
            messages=[{"role": "user", "content": "Confirm you are receiving this from a local client."}],
            max_tokens=20
        )
        print("✅ CLOUD LINK: SUCCESS")
        print(f"🤖 NVIDIA CLOUD RESPONSE: {response.choices[0].message.content.strip()}")
    except Exception as e:
        print(f"❌ CLOUD LINK: FAILED. Error: {e}")

if __name__ == "__main__":
    asyncio.run(check_cloud_link())