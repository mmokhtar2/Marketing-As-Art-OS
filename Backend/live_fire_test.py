import requests
import os
from dotenv import load_dotenv

load_dotenv()

def test_full_cycle():
    url = "http://127.0.0.1:8000/api/v1/automate/generate"
    headers = {"x-maa-access-key": os.getenv("SUPABASE_KEY")}
    data = {
        "campaign_name": "Neural Art Genesis",
        "platform": "linkedin", # or "facebook"
        "brand_id": os.getenv("BRAND_ID")
    }

    print("🚀 Triggering Live Mission...")
    response = requests.post(url, json=data, headers=headers)
    print("--- RESPONSE FROM ENGINE ---")
    print(response.json())

if __name__ == "__main__":
    test_full_cycle()