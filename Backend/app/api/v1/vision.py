"""
Backend/app/api/v1/vision.py
Handles brand logo / image analysis for the Brand DNA page.
Uses NVIDIA Llama-3.2-90b-Vision model for vision analysis.
"""

import os
import json
import asyncio
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter()

# NVIDIA configuration
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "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")
NVIDIA_INVOKE_URL = "https://integrate.api.nvidia.com/v1/chat/completions"

VISION_PROMPT = (
    "This is a brand asset, logo, or product image. "
    "Extract: brand colors visible, design style (luxury/modern/playful etc), "
    "any text or slogans, overall brand feel and personality. "
    "Return a concise plain-text summary (2-3 sentences) of brand identity signals only. "
    "Do not use bullet points or markdown."
)


class VisionRequest(BaseModel):
    base64: str                          # Raw base64 string (no data URI prefix)
    media_type: str = "image/jpeg"       # e.g. image/png, image/jpeg, image/webp


class VisionResponse(BaseModel):
    analysis: str


@router.post("/vision", response_model=VisionResponse)
async def analyze_brand_image(payload: VisionRequest):
    """
    Accepts a base64-encoded image, runs it through NVIDIA Llama vision,
    returns a plain-text brand identity analysis.
    """
    if not payload.base64:
        raise HTTPException(status_code=400, detail="No image data provided")

    mime = payload.media_type if (payload.media_type or "").startswith("image/") else "image/jpeg"
    
    # Build message with vision content for NVIDIA
    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": VISION_PROMPT},
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{payload.base64}"}}
            ]
        }
    ]

    try:
        import httpx
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                NVIDIA_INVOKE_URL,
                headers={
                    "Authorization": f"Bearer {NVIDIA_API_KEY}",
                    "Content-Type": "application/json"
                },
                json={
                    "model": "meta/llama-3.2-90b-vision-instruct",
                    "messages": messages,
                    "max_tokens": 512,
                    "temperature": 0.4,
                    "top_p": 0.9
                }
            )
        
        if resp.status_code != 200:
            raise HTTPException(status_code=502, detail=f"NVIDIA vision error {resp.status_code}: {resp.text[:300]}")
        
        data = resp.json()
        text = data["choices"][0]["message"]["content"].strip()
        return VisionResponse(analysis=text or "Brand visual analysis complete.")

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Vision analysis failed: {str(e)}")
        raise HTTPException(status_code=502, detail=f"Gemini API error: {e.response.text}")
    except (KeyError, IndexError, json.JSONDecodeError) as e:
        raise HTTPException(status_code=502, detail=f"Unexpected Gemini response: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))