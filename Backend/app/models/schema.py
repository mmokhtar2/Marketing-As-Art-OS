from pydantic import BaseModel
from typing import List, Optional, Dict

class VisionAnalysisRequest(BaseModel):
    image_base64: str
    context: Optional[str] = "marketing creative"
    media_type: Optional[str] = "image"  # "image" or "video"

class BrandDNA(BaseModel):
    id: str
    brand_name: str = "Marketing As Art AI"
    mission_statement: str
    brand_voice: str
    target_revenue: float = 1200000.0

class Persona(BaseModel):
    brand_id: str
    persona_name: str
    demographics: str
    psychographics: str
    buying_signals: str

class MetricUpdate(BaseModel):
    brand_id: str
    ladder_rank: int
    competitor_data: Dict