import requests

class ContentEngine:
    def __init__(self):
        self.api_key = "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"
        self.invoke_url = "https://ai.api.nvidia.com/v1/genai/meta/llama-3.3-70b-instruct"

    def generate_copy(self, platform, prompt):
        headers = {"Authorization": f"Bearer {self.api_key}", "Accept": "application/json"}
        payload = {
            "model": "meta/llama-3.3-70b-instruct",
            "messages": [{"role": "user", "content": f"Create high-conversion {platform} content for: {prompt}. Style: Artistic & Minimalist."}],
            "temperature": 0.7, "top_p": 0.7, "max_tokens": 1024
        }
        response = requests.post(self.invoke_url, headers=headers, json=payload)
        return response.json()['choices'][0]['message']['content']

content_engine = ContentEngine()