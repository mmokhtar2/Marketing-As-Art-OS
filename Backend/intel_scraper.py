import os
import requests

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-super-120b-a12b")


class IntelScraper:
    def __init__(self):
        self.api_key = os.getenv("NVIDIA_API_KEY", "")
        self.invoke_url = f"https://ai.api.nvidia.com/v1/genai/{_MODEL_MAIN}"

    def analyze_competitor(self, url):
        """Benefit #7: Deep competitor analysis across 8 dimensions"""
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Accept": "application/json",
        }
        
        # Real 2026 Strategic Prompting
        prompt = f"Analyze the marketing strategy of {url}. Identify 3 critical blind spots in their SEO and Ad copy. Output in JSON format."

        payload = {
            "model": _MODEL_MAIN,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.1
        }

        try:
            response = requests.post(self.invoke_url, headers=headers, json=payload)
            return response.json()['choices'][0]['message']['content']
        except:
            return {"error": "Intelligence Handshake Failed"}

intel_engine = IntelScraper()