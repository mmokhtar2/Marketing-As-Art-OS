import os
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

# Read directly from env — no dependency on app.core.config
# which does not exist in this project structure
_url: str = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "")
_key: str = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")

if not _url or not _key:
    raise RuntimeError(
        "Supabase credentials missing — set NEXT_PUBLIC_SUPABASE_URL "
        "and SUPABASE_SECRET_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) in .env"
    )

# Single shared client — import this wherever DB access is needed:
#   from app.services.supabase_client import db
db: Client = create_client(_url, _key)