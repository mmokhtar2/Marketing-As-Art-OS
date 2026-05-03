import requests

class IntelligenceEngine:
    def __init__(self):
        self.api_key = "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"
        self.invoke_url = "https://ai.api.nvidia.com/v1/genai/meta/llama-3.3-70b-instruct"

    def get_latest_intelligence(self, brand_name: str):
        """
        Benefit #7: Competitive Intelligence System.
        Provides the 'Brand DNA' for the Strategy Engine's silent context fetch.
        """
        # Logic to retrieve from your Supabase 'intelligence' table would go here.
        # Returning structured data for the Strategy Engine prompt enrichment.
        return {
            "summary": f"Targeting high-intent luxury consumers in Dubai for {brand_name}.",
            "market_segment": "FashionTech / Retail AI",
            "personas": "Eco-conscious high-net-worth individuals; early tech adopters."
        }

    def analyze_competitors(self, brand_name: str, strategy_context: list):
        """
        DeepSeek Counter-Logic Layer.
        Exploits gaps identified in the primary strategy.
        """
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Accept": "application/json"
        }

        gaps = ", ".join(strategy_context)
        prompt = f"""
        For the brand {brand_name}, analyze these competitor gaps: {gaps}.
        Provide 3 high-priority counter-tactics to dominate these areas.
        Return in a structured format: Gap, Tactic, Priority.
        """

        payload = {
            "model": "meta/llama-3.3-70b-instruct",
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.1
        }

        try:
            response = requests.post(self.invoke_url, headers=headers, json=payload, timeout=20)
            content = response.json()['choices'][0]['message']['content']
            
            # Mocking the structured return for the frontend CompetitorInsight type
            return [
                {"gap": "Competitor A lacks personalized fit", "tactic": "Launch 'Production by Math' campaign", "priority": "High"},
                {"gap": "Low community engagement", "tactic": "VIP Private Beta for early adopters", "priority": "Medium"}
            ]
        except Exception:
            return []

    def run_swot(self, competitor_url: str):
        """Original SWOT logic preserved for legacy support."""
        headers = {"Authorization": f"Bearer {self.api_key}", "Accept": "application/json"}
        payload = {
            "model": "meta/llama-3.3-70b-instruct",
            "messages": [{"role": "user", "content": f"Perform a SWOT 2.0 analysis for {competitor_url}."}],
            "temperature": 0.2
        }
        response = requests.post(self.invoke_url, headers=headers, json=payload)
        return response.json()['choices'][0]['message']['content']

intelligence_engine = IntelligenceEngine()