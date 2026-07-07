from fastapi import APIRouter, HTTPException
from apify_client import ApifyClient
import os

router = APIRouter()

# UPDATED: Using Apify Token from API Codes.docx 
APIFY_TOKEN = "apify_api_TXc7vL0qBXT503pPbr2a4agetc71Wg44nigG" 
client = ApifyClient(APIFY_TOKEN)

@router.post("/scrape-competitor")
async def scrape_competitor(url: str):
    try:
        # Check if target is LinkedIn to apply specialized scraping bypass
        is_linkedin = "linkedin.com" in url.lower()
        
        run_input = {
            "startUrls": [{"url": url}],
            "maxPagesPerCrawl": 5,
            "crawlerType": "playwright:firefox",
            # Optimization for LinkedIn content evaluation
            "useSitemaps": False if is_linkedin else True, 
            "proxyConfiguration": {"useApifyProxy": True}
        }
        
        run = client.actor("apify/website-content-crawler").call(run_input=run_input)
        
        results = []
        for item in client.dataset(run["defaultDatasetId"]).iterate_items():
            # Filter to ensure we capture meaningful text for LinkedIn posts/ads
            text_content = item.get("text", "")
            if len(text_content) > 20: 
                results.append({"text": text_content, "url": item.get("url", "")})
            
        return {"status": "success", "data": results}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scraper Offline: {str(e)}")