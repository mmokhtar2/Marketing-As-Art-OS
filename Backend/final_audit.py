import os
import sys
import traceback
from dotenv import load_dotenv

def run_maa_audit():
    print("\n=======================================================")
    print("      MARKETING AS ART AI: BACKEND SYSTEM AUDIT      ")
    print("=======================================================\n")
    
    # 1. Check Environment File
    env_path = ".env"
    if not os.path.exists(env_path):
        print("❌ FAILED: .env file is MISSING from the Backend folder.")
        sys.exit(1)
    
    load_dotenv(env_path)
    print("✅ PASS: .env file found and loaded.")

    # 2. Check Required Keys
    required_keys = ["SUPABASE_URL", "SUPABASE_KEY", "NVIDIA_API_KEY", "APIFY_API_TOKEN"]
    missing_keys = [key for key in required_keys if not os.getenv(key)]
    
    if missing_keys:
        print(f"❌ FAILED: Missing required keys in .env: {', '.join(missing_keys)}")
    else:
        print("✅ PASS: All critical API keys are present.")

    # 3. Test Supabase Database Connection
    try:
        from supabase import create_client
        supabase = create_client(os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_KEY"))
        print("✅ PASS: Supabase client initialized successfully.")
    except ImportError:
        print("❌ FAILED: 'supabase' library is not installed. Run: pip install supabase")
    except Exception as e:
        print(f"❌ FAILED: Supabase connection error: {e}")

    # 4. Test FastAPI and Routes
    print("\n--- Testing Core Logic & Imports ---")
    try:
        import fastapi
        print("✅ PASS: FastAPI is installed.")
    except ImportError:
        print("❌ FAILED: 'fastapi' is not installed. Run: pip install fastapi")

    try:
        # Attempt to import your main file to catch syntax or routing errors
        import main
        print("✅ PASS: main.py imported successfully with 0 syntax errors.")
    except Exception as e:
        print("❌ FAILED: main.py threw an error during import. Traceback below:")
        print("---------------------------------------------------")
        traceback.print_exc()
        print("---------------------------------------------------")

    print("\n=======================================================")
    print("                  AUDIT COMPLETE                       ")
    print("=======================================================\n")

if __name__ == "__main__":
    run_maa_audit()