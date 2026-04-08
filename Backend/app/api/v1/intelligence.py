from fastapi import APIRouter, HTTPException
from apify_client import ApifyClient
import os

router = APIRouter()

# API TOKEN FROM PINNED SETTINGS
APIFY_TOKEN = "ap_tpS6M67J9Y87V65R43E21W09Z87X65C43V21" # Replace with your actual token
client = ApifyClient(APIFY_TOKEN)

@router.post("/scrape-competitor")
async def scrape_competitor(url: str):
    try:
        # Website Content Crawler for Competitive Intelligence
        run_input = {
            "startUrls": [{"url": url}],
            "maxPagesPerCrawl": 5,
            "crawlerType": "playwright:firefox",
        }
        
        run = client.actor("apify/website-content-crawler").call(run_input=run_input)
        
        results = []
        for item in client.dataset(run["defaultDatasetId"]).iterate_items():
            results.append({"text": item.get("text", ""), "url": item.get("url", "")})
            
        return {"status": "success", "data": results}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scraper Offline: {str(e)}")