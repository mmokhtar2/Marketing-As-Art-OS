import os
import requests
from dotenv import load_dotenv

load_dotenv()

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL")

SYSTEM_PROMPT = """
You are a senior ML systems engineer.

Rules:
- Work only on requested file/task
- Never redesign architecture
- Preserve existing logic
- Return production-safe code only
- Focus on ML learning loop implementation
"""


def ask_claude(task, context=""):
    response = requests.post(
        "https://openrouter.ai/api/v1/chat/completions",
        headers={
            "Authorization": f"Bearer {OPENROUTER_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "model": OPENROUTER_MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": SYSTEM_PROMPT,
                },
                {
                    "role": "user",
                    "content": f"""
TASK:
{task}

CONTEXT:
{context}
""",
                },
            ],
        },
    )

    return response.json()["choices"][0]["message"]["content"]