import os
from datetime import datetime
from typing import Dict, Any, Optional

from fastapi import FastAPI, HTTPException, Request, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

from openai import OpenAI
from supabase import create_client, Client

# Load local .env file if it exists (for local testing)
load_dotenv()

# --- CONFIG ---
# Prioritize Render Environment Variables. 
# The second string is the fallback (your current valid keys).
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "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")
SUPABASE_URL = os.getenv("SUPABASE_URL", "https://ftqbsvzwcwnvonyobgmn.supabase.co")

# CRITICAL: We use the long 'anon' key (eyJ...) for the backend to have proper access
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE")

BRAND_ID = os.getenv("BRAND_ID", "6872580a-993d-4c3d-986c-2f95c10214a1")

# Initialize Clients with Error Handling
try:
    nvidia_client = OpenAI(base_url="https://integrate.api.nvidia.com/v1", api_key=NVIDIA_API_KEY)
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_ANON_KEY)
except Exception as e:
    print(f"Initialization Error: {e}")

app = FastAPI(title="MAA Neural OS", version="5.1.2")

# CORS Middleware - Updated to ensure your Next.js frontend can connect
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, replace "*" with your Vercel/Frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"], 
)

class MissionRequest(BaseModel):
    name: str
    platform: str
    objective: str
    model_choice: str = "meta/llama-3.3-70b-instruct"

# Safe Logger: If Supabase table is missing or connection fails, the API still returns the AI result
def safe_log(req: MissionRequest, content: str, status: str):
    try:
        data = {
            "name": req.name,
            "platform": req.platform,
            "content": content[:500],
            "status": status,
            "brand_id": BRAND_ID,
            "timestamp": datetime.now().isoformat()
        }
        supabase.table("campaigns").insert(data).execute()
    except Exception as e:
        print(f"Database Log Skip: {e}")

# Health Check Route - Fixed for Render 'HEAD' requests
@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {
        "status": "Online", 
        "engine": "MAA Neural Engine",
        "version": "5.1.2"
    }

@app.post("/api/v1/neural/generate")
async def generate_strategy(req: MissionRequest, x_maa_key: Optional[str] = Header(None)):
    # Optional: Validate Handshake if your frontend sends the key in headers
    if x_maa_key and x_maa_key != SUPABASE_ANON_KEY:
         print("Note: Incoming request used a different handshake key.")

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
        
        # Try to log to Supabase, but don't crash if it fails
        safe_log(req, result, "SUCCESS")
        
        return {"status": "SUCCESS", "content": result}
        
    except Exception as e:
        error_detail = str(e)
        safe_log(req, error_detail, "FAILED")
        raise HTTPException(status_code=500, detail=f"Neural Engine Error: {error_detail}")

if __name__ == "__main__":
    import uvicorn
    # PORT is assigned by Render dynamically
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)