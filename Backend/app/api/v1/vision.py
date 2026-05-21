"""
Backend/app/api/v1/vision.py
Handles brand logo / image analysis for the Brand DNA page.
Uses Google Gemini (supports base64 natively — NVIDIA vision requires a public URL, not base64).
"""

import os
import json
import requests
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter()

GEMINI_API_KEY = os.getenv("GOOGLE_GEMINI_API_KEY", "AIzaSyD0ZSyiHmmMrRawDeoV0h1MFBwy2Qlztfo")
GEMINI_URL = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent"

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
    Accepts a base64-encoded image, runs it through Gemini vision,
    returns a plain-text brand identity analysis.
    """
    if not payload.base64:
        raise HTTPException(status_code=400, detail="No image data provided")

    body = {
        "contents": [{
            "parts": [
                {"text": VISION_PROMPT},
                {
                    "inline_data": {
                        "mime_type": payload.media_type,
                        "data": payload.base64,
                    }
                }
            ]
        }],
        "generationConfig": {
            "maxOutputTokens": 512,
            "temperature": 0.4,
        }
    }

    try:
        res = requests.post(
            GEMINI_URL,
            params={"key": GEMINI_API_KEY},
            json=body,
            timeout=30,
        )
        res.raise_for_status()
        data = res.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
        return VisionResponse(analysis=text or "Brand visual analysis complete.")

    except requests.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {e.response.text}")
    except (KeyError, IndexError, json.JSONDecodeError) as e:
        raise HTTPException(status_code=502, detail=f"Unexpected Gemini response: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))