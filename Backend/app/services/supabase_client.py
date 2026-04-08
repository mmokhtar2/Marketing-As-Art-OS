from supabase import create_client, Client
from app.core.config import settings

# Personalized connection to your project: ftqbsvzwcwnvonyobgmn
url: str = settings.SUPABASE_URL
key: str = settings.SUPABASE_KEY

db: Client = create_client(url, key)