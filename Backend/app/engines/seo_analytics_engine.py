import requests
import os
import base64

class SEOAnalyticsEngine:
    def __init__(self):
        # Day 4.4 security fix: both of these were hardcoded real credentials
        # (leaked SerpAPI key + a DataForSEO Basic-Auth pair that decodes to
        # a real email:password). Found via the Day 4.4 test-blitz secret
        # scan. This class is dead code (never imported anywhere in the
        # project -- confirmed via grep), but the leak was real regardless.
        # ROTATE BOTH CREDENTIALS: they remain in git history even after
        # this fix.
        self.serpapi_key = os.getenv("SERPAPI_KEY", "")
        self.dataforseo_auth = os.getenv("DATAFORSEO_AUTH", "")

    def track_keyword_ranking(self, keyword: str, domain: str):
        """
        Benefit #8: SEO Tracking & Performance Diagnostics
        Pulls real-time Google rankings via SerpApi.
        """
        url = f"https://serpapi.com/search.json?q={keyword}&api_key={self.serpapi_key}"
        try:
            res = requests.get(url, timeout=20)
            data = res.json()
            
            # Find the rank of the specific domain in organic results
            organic_results = data.get('organic_results', [])
            rank = "Not in top 100"
            for item in organic_results:
                if domain in item.get('link', ''):
                    rank = item.get('position')
                    break
                    
            return {"keyword": keyword, "domain": domain, "rank": rank, "status": "TRACKED"}
        except Exception as e:
            return {"status": "ERROR", "message": str(e)}

    def get_competitor_traffic(self, competitor_domain: str):
        """
        Benefit #7: Competitive Intelligence System
        Pulls estimated traffic and engagement via DataForSEO.
        """
        url = "https://api.dataforseo.com/v3/traffic_analytics/similarweb/task_post"
        headers = {
            "Authorization": self.dataforseo_auth,
            "Content-Type": "application/json"
        }
        payload = [{"target": competitor_domain}]
        
        try:
            res = requests.post(url, headers=headers, json=payload, timeout=20)
            response_data = res.json()
            
            if response_data.get('status_code') == 20000:
                return {"status": "SUCCESS", "target": competitor_domain, "data": response_data['tasks'][0]['result']}
            else:
                return {"status": "FAILED", "details": response_data}
        except Exception as e:
            return {"status": "ERROR", "message": str(e)}

seo_analytics_engine = SEOAnalyticsEngine()