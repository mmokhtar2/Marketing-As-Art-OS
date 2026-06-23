import os
from supabase import create_client, Client # type: ignore

class MissionLogger:
    def __init__(self):
        # Ensure these match your Supabase Dashboard exactly
        self.url: str = "https://ftqbsvzwcwnvonyobgmn.supabase.co"
        # REPLACE THIS: This looks like a Stripe key, it needs to be your Supabase Anon Key (long string)
        self.key: str = "sb_publishable_eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE" 
        
        try:
            self.supabase: Client = create_client(self.url, self.key)
        except Exception as e:
            print(f"[SETUP_ERROR]: Could not initialize Supabase: {e}")

    def log_mission(self, name: str, platform: str, content: str, status: str, post_id=None, image_url=None):
        """
        Persists mission data to the 'campaigns' table.
        """
        # We build the dictionary and only include post_id/image_url if they aren't None
        # to avoid 'null' constraint errors in Supabase.
        data = {
            "name": name,
            "platform": platform,
            "content": content,
            "status": status,
            "brand_id": "6872580a-993d-4c3d-986c-2f95c10214a1", # Ensure this UUID exists in your brands table
        }
        
        if post_id:
            data["post_id"] = post_id
        if image_url:
            data["image_url"] = image_url
        
        try:
            # .insert().execute() is the correct method
            response = self.supabase.table("campaigns").insert(data).execute()
            print(f"[MEMORY_VAULT] Mission '{name}' persisted.")
            return response
        except Exception as e:
            print(f"[CRITICAL_LOG_FAILURE]: {e}")
            return None

# Initialize global logger
mission_log = MissionLogger()