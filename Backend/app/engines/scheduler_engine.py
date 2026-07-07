import datetime
from apscheduler.schedulers.background import BackgroundScheduler
from deployment import deployer
from mission_log import mission_log

class CampaignScheduler:
    def __init__(self):
        self.scheduler = BackgroundScheduler()
        self.scheduler.start()

    def schedule_mission(self, platform: str, content: str, campaign_name: str, run_date_str: str):
        """
        Benefit #4: AI Content Calendar & Scheduling
        run_date_str format: "YYYY-MM-DD HH:MM:SS"
        """
        run_date = datetime.datetime.strptime(run_date_str, "%Y-%m-%d %H:%M:%S")
        
        def execute_job():
            print(f"[MAA_SCHEDULER] Autonomous Execution Initiated: {campaign_name} on {platform}")
            deploy_report = {}
            
            if platform.lower() == "facebook":
                deploy_report = deployer.post_to_facebook(content)
            elif platform.lower() == "linkedin":
                deploy_report = deployer.post_to_linkedin(content)
            else:
                deploy_report = {"status": "FAILED", "error": "Platform not integrated for auto-post"}
            
            # Persistent Memory Logging
            mission_log.log_mission(
                name=campaign_name,
                platform=platform,
                content=content,
                status=deploy_report.get("status", "FAILED"),
                post_id=deploy_report.get("id")
            )
            print(f"[MAA_SCHEDULER] Mission {campaign_name} completed with status: {deploy_report.get('status')}")

        # Add to background queue
        self.scheduler.add_job(execute_job, 'date', run_date=run_date)
        return {"status": "SCHEDULED", "run_date": run_date_str, "campaign": campaign_name}

campaign_scheduler = CampaignScheduler()