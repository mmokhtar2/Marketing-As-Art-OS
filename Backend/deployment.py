import os
import requests
import datetime

class DeploymentEngine:
    def __init__(self):
        # Day 4.4 security fix: this was a hardcoded, real, live LinkedIn
        # OAuth access token -- found via the Day 4.4 test-blitz secret
        # scan. Unlike the SerpAPI/DataForSEO leak in seo_analytics_engine.py,
        # THIS module IS imported (app/engines/scheduler_engine.py), though
        # scheduler_engine.py itself is not currently wired into main.py.
        # ROTATE THIS TOKEN in the LinkedIn developer console: it remains in
        # git history even after this fix, and LinkedIn access tokens are
        # long-lived (60 days) so it may still be valid.
        self.li_token = os.getenv("LINKEDIN_ACCESS_TOKEN", "")
        self.version = datetime.datetime.now().strftime("%Y%m")

    def post_to_linkedin(self, message: str):
        headers = {
            "Authorization": f"Bearer {self.li_token}",
            "Content-Type": "application/json",
            "LinkedIn-Version": self.version,
            "X-Restli-Protocol-Version": "2.0.0"
        }
        try:
            # 1. Get URN
            user = requests.get("https://api.linkedin.com/v2/userinfo", headers=headers, timeout=10).json()
            urn = f"urn:li:person:{user['sub']}"
            
            # 2. Deploy
            res = requests.post("https://api.linkedin.com/v2/posts", headers=headers, json={
                "author": urn, 
                "commentary": message, 
                "visibility": "PUBLIC",
                "distribution": {"feedDistribution": "MAIN_FEED"}
            }, timeout=20)
            
            return {"status": "SUCCESS" if res.status_code < 300 else "FAILED", "id": res.headers.get("x-restli-id")}
        except Exception as e:
            return {"status": "FAILED", "error": str(e)}

deployer = DeploymentEngine()