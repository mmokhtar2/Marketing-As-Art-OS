import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from groq import AsyncGroq

app = FastAPI(title="Marketing As Art Connector", version="1.0.0")

# Initialize non-blocking Groq client using your connector key
groq_client = AsyncGroq(
    api_key=os.getenv("GROQ_CONNECTOR_API_KEY")
)

class PromptRequest(BaseModel):
    prompt: str

class PromptResponse(BaseModel):
    result: str

@app.post("/api/v1/process-prompt", response_model=PromptResponse)
async def process_prompt(data: PromptRequest):
    """Endpoint exposed via OpenAPI for Claude Custom Connectors."""
    try:
        response = await groq_client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[{"role": "user", "content": data.prompt}]
        )
        return PromptResponse(result=response.choices[0].message.content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))