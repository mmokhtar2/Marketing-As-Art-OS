import requests

class AutomationEngine:
    def __init__(self):
        # HARDCODED FROM INFRASTRUCTURE #2
        self.nvidia_key = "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"
        self.invoke_url = "https://integrate.api.nvidia.com/v1/chat/completions"

    def generate_mission_assets(self, platform: str, campaign_name: str):
        prompt = (
            f"Act as an Elite Creative Director. Write a high-fidelity {platform} post for '{campaign_name}'. "
            "Focus on: Neural Marketing, AI Aesthetic, and Data-as-Art. "
            "STRICT INSTRUCTION: Output ONLY the body text of the post. No headlines, no labels."
        )
        headers = {"Authorization": f"Bearer {self.nvidia_key}", "Content-Type": "application/json"}
        payload = {
            "model": "meta/llama-3.3-70b-instruct",
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.6
        }
        try:
            res = requests.post(self.invoke_url, headers=headers, json=payload, timeout=30)
            content = res.json()['choices'][0]['message']['content']
            return {"status": "GENERATED", "content": content.strip()}
        except Exception as e:
            return {"status": "ERROR", "message": str(e)}

automation = AutomationEngine()