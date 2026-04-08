from supabase import create_client

class PersonaEngine:
    def __init__(self):
        self.url = "https://ftqbsvzwcwnvonyobgmn.supabase.co"
        self.key = "sb_publishable_3sUJDrBKBptdrrswOQ4pQQ_2SYad5FZ"
        self.supabase = create_client(self.url, self.key)

    def get_brand_dna(self, brand_id="6872580a-993d-4c3d-986c-2f95c10214a1"):
        data = self.supabase.table("brands").select("*").eq("id", brand_id).execute()
        return data.data[0] if data.data else None

persona_engine = PersonaEngine()