import requests

class StrategyEngine:
    def __init__(self):
        self.api_key = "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"
        self.invoke_url = "https://ai.api.nvidia.com/v1/genai/meta/llama-3.3-70b-instruct"

    def generate_roadmap(self, brand_goals):
        headers = {"Authorization": f"Bearer {self.api_key}", "Accept": "application/json"}
        payload = {
            "model": "meta/llama-3.3-70b-instruct",
            "messages": [{"role": "system", "content": "You are the MAA Strategic Lead. Generate a full execution roadmap."},
                         {"role": "user", "content": brand_goals}],
            "temperature": 0.4
        }
        response = requests.post(self.invoke_url, headers=headers, json=payload)
        return response.json()['choices'][0]['message']['content']

strategy_engine = StrategyEngine()