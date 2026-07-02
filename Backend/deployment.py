import requests
import datetime

class DeploymentEngine:
    def __init__(self):
        # HARDCODED FROM INFRASTRUCTURE #3
        self.li_token = "AQVcw_nHtmlexsaYwBtAhLpDyQJd7rbJaSDMprx8P4rwnoc-7ptk5PthY_kpTftPjgeDGzCIV0W1dhuwmWi01kReuIEcd4KHcaxyZCROLuEyvVdDYdUHBF9war78eyCSq3j6S2eXywmfgKWKlm5CgGco847mTRSyaSBUnTwJAxBJDNEbdxr3YWbmzfDfYbuSIe_zCc9gPGOEiH0yCRGvJsMxR3px8rjh_KcKsEEbcW-LV8cUBasrYE70RtD81xKAW93O6qmPiN9dTkmdpGPYTzoNCeUzme8WvkItVVX-lwj9wyLb--0WyXMJ5TSF9Is9te2g4xCDjilkVXQlkhydJiayyEOo1A"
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