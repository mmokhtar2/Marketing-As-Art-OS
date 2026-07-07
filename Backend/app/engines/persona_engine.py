from supabase import create_client

class PersonaEngine:
    def __init__(self):
        self.url = "https://ftqbsvzwcwnvonyobgmn.supabase.co"
        self.key = "sb_publishable_eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE"
        self.supabase = create_client(self.url, self.key)

    def get_brand_dna(self, brand_id="6872580a-993d-4c3d-986c-2f95c10214a1"):
        data = self.supabase.table("brands").select("*").eq("id", brand_id).execute()
        return data.data[0] if data.data else None

persona_engine = PersonaEngine()