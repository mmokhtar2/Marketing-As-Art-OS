from pydantic import BaseModel
from typing import List, Optional, Dict

class BrandDNA(BaseModel):
    # Logic: Based on your SQL init_schema for Brand ID: 6872580a-993d-4c3d-986c-2f95c10214a1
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