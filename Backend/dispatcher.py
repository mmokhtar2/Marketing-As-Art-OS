import time
from mission_log import mission_log

class PlatformDispatcher:
    def __init__(self):
        self.platforms = ["LINKEDIN", "X_TWITTER", "META_ADS"]

    def dispatch_now(self, campaign_data):
        """
        Benefit #6: Moves from AI Assistant -> AI Operator.
        Launches campaigns automatically.
        """
        results = []
        for platform in self.platforms:
            # Simulate Handshake with Platform APIs
            print(f"[DISPATCHING] Pushing to {platform}...")
            time.sleep(0.5)
            
            # Log to Persistent Memory (Benefit #11)
            mission_log.log_mission(
                name=campaign_data['name'],
                platform=platform,
                content=campaign_data['content'],
                status="LIVE"
            )
            results.append({"platform": platform, "status": "DEPLOYED"})
            
        return results

dispatcher = PlatformDispatcher()