import requests

class IntelligenceEngine:
    def __init__(self):
        self.api_key = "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"
        self.invoke_url = "https://ai.api.nvidia.com/v1/genai/meta/llama-3.3-70b-instruct"

    def run_swot(self, competitor_url):
        headers = {"Authorization": f"Bearer {self.api_key}", "Accept": "application/json"}
        payload = {
            "model": "meta/llama-3.3-70b-instruct",
            "messages": [{"role": "user", "content": f"Perform a SWOT 2.0 analysis for {competitor_url}. Identify 3 critical blind spots."}],
            "temperature": 0.2
        }
        response = requests.post(self.invoke_url, headers=headers, json=payload)
        return response.json()['choices'][0]['message']['content']

intelligence_engine = IntelligenceEngine()