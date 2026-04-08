import os
from datetime import datetime
from typing import Dict, Any, Optional

from fastapi import FastAPI, HTTPException, Request, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

from openai import OpenAI
from supabase import create_client, Client

# Load local .env file if it exists
load_dotenv()

# --- CONFIG ---
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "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")
SUPABASE_URL = os.getenv("SUPABASE_URL", "https://ftqbsvzwcwnvonyobgmn.supabase.co")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE")
BRAND_ID = os.getenv("BRAND_ID", "6872580a-993d-4c3d-986c-2f95c10214a1")

# Initialize Clients
try:
    nvidia_client = OpenAI(base_url="https://integrate.api.nvidia.com/v1", api_key=NVIDIA_API_KEY)
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_ANON_KEY)
except Exception as e:
    print(f"Initialization Error: {e}")

app = FastAPI(title="MAA Neural OS", version="5.1.2")

# --- CORS SETTINGS ---
# This is the fix for the 403 Forbidden error
origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://marketing-as-art-os.vercel.app",  # Your main Vercel domain
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class MissionRequest(BaseModel):
    name: str
    platform: str
    objective: str
    model_choice: str = "meta/llama-3.3-70b-instruct"

# Helper for Chat Completion (Matches your proxy.ts /v1/ request)
class ChatCompletionRequest(BaseModel):
    model: str
    messages: list
    temperature: Optional[float] = 0.7

def safe_log(req: Any, content: str, status: str):
    try:
        data = {
            "name": getattr(req, 'name', 'ChatRequest'),
            "platform": getattr(req, 'platform', 'Internal'),
            "content": content[:500],
            "status": status,
            "brand_id": BRAND_ID,
            "timestamp": datetime.now().isoformat()
        }
        supabase.table("campaigns").insert(data).execute()
    except Exception as e:
        print(f"Database Log Skip: {e}")

@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {
        "status": "Online", 
        "engine": "MAA Neural Engine",
        "version": "5.1.2"
    }

# Endpoint for specialized Neural Generation
@app.post("/api/v1/neural/generate")
async def generate_strategy(req: MissionRequest):
    try:
        completion = nvidia_client.chat.completions.create(
            model=req.model_choice,
            temperature=0.2,
            messages=[
                {"role": "system", "content": "You are the Marketing As Art Neural Engine. Strategic, data-driven, and concise."},
                {"role": "user", "content": req.objective}
            ]
        )
        result = completion.choices[0].message.content
        safe_log(req, result, "SUCCESS")
        return {"status": "SUCCESS", "content": result}
    except Exception as e:
        error_detail = str(e)
        safe_log(req, error_detail, "FAILED")
        raise HTTPException(status_code=500, detail=f"Neural Engine Error: {error_detail}")

# Generic Chat Completion Endpoint (To fix the 403 shown in your screenshot)
@app.post("/v1/chat/completions")
async def chat_completions(req: ChatCompletionRequest):
    try:
        completion = nvidia_client.chat.completions.create(
            model=req.model,
            messages=req.messages,
            temperature=req.temperature
        )
        return completion.dict()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)