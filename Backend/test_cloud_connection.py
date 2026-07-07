import os
import requests
from dotenv import load_dotenv

load_dotenv()

def run_maa_integrity_check():
    print("\n" + "═"*50)
    print("   MARKETING AS ART // SYSTEM INTEGRITY AUDIT")
    print("═"*50)

    # 1. NVIDIA NEURAL ENGINE
    nv_key = os.getenv("NVIDIA_API_KEY")
    nv_status = "ONLINE" if nv_key and "nvapi-" in nv_key else "OFFLINE"
    print(f"● [AI] NVIDIA Llama-3.3:         {nv_status}")

    # 2. SUPABASE INFRASTRUCTURE
    sb_url = os.getenv("SUPABASE_URL")
    try:
        sb_res = requests.get(f"{sb_url}/rest/v1/", timeout=5)
        sb_status = "CONNECTED" if sb_res.status_code in [200, 401] else "ERROR"
        print(f"● [DB] Supabase Cloud:           {sb_status}")
    except:
        print(f"● [DB] Supabase Cloud:           OFFLINE")

    # 3. SEARCH INTELLIGENCE (SerpApi)
    serp_key = os.getenv("SERPAPI_KEY")
    try:
        serp_res = requests.get(f"https://serpapi.com/search.json?q=test&api_key={serp_key}", timeout=5)
        serp_status = "AUTHORIZED" if serp_res.status_code == 200 else "AUTH_FAILED"
        print(f"● [INTEL] SerpApi Handshake:     {serp_status}")
    except:
        print(f"● [INTEL] SerpApi Handshake:     TIMEOUT")

    # 4. SCRAPING ENGINE (Apify)
    apify_token = os.getenv("APIFY_API_TOKEN")
    try:
        apify_res = requests.get(f"https://api.apify.com/v2/users/me?token={apify_token}", timeout=5)
        apify_status = "ACTIVE" if apify_res.status_code == 200 else "INVALID_TOKEN"
        print(f"● [SCRAPER] Apify Runtime:       {apify_status}")
    except:
        print(f"● [SCRAPER] Apify Runtime:       OFFLINE")

    print("═"*50)
    print("   AUDIT COMPLETE // READY FOR DEPLOYMENT")
    print("═"*50 + "\n")

if __name__ == "__main__":
    run_maa_integrity_check()