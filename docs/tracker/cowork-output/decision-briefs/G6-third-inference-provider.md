# G6 — Fund the third inference provider or remove it

**Decision needed.** The model router tries NVIDIA, then Groq, then OpenRouter. OpenRouter cannot serve anything today.

## Facts (from `Backend/app/services/llm_router.py` on `main`)

- Router order: NVIDIA (2 models), Groq (2 models), OpenRouter (1 model, `meta-llama/llama-3.3-70b-instruct`).
- Code comment dated 17 September 2026: probing OpenRouter returned HTTP 402 "Insufficient credits. This account never purchased credits." It is "a third tier on paper only until credits are added". A failed attempt costs about 1 second.
- A provider with no API key set is skipped, not failed. So removing OpenRouter needs no code change: delete `OPENROUTER_API_KEY` from Render.
- Groq was measured on 17 September 2026: `openai/gpt-oss-20b` answered in 2.3 s, `openai/gpt-oss-120b` in 2.1 s.
- The live privacy policy names "NVIDIA, OpenRouter and Anthropic" as AI providers and does not name Groq. The backend code calls NVIDIA, Groq and OpenRouter and contains no Anthropic call.

## Options

| Option | What it means | Cost | Risk |
|---|---|---|---|
| A. Fund OpenRouter | Buy credits; the third tier starts working at once | Prepaid credits; amount is your choice. Per-call price not checked | A third company receives customer prompts when both others fail. Must be named in the privacy policy (it already is) |
| B. Remove it | Delete `OPENROUTER_API_KEY` on Render; two providers remain | None | If NVIDIA and Groq are both down, generation fails with a clear error instead of trying a third |
| C. Leave as is | Configured but unfunded | None | Every double failure spends about 1 extra second to fail. `/health` and documents present three providers while only two work, which is the kind of claim T06 removed elsewhere |

## Unknown

- How often a request reaches the third tier. There is no count in the proof files. [CONFIRM: check `/admin` errors or logs for "[BACKUP]" lines]
- Whether `OPENROUTER_API_KEY` is still set on Render. [CONFIRM]
- OpenRouter's price for the configured model and its data-retention terms. Not read.
- Whether Anthropic is used anywhere outside this backend. [CONFIRM] If not, the policy should name Groq and drop Anthropic.

## Recommendation (suggestion)

Option B now: two working providers described honestly are better than three on paper. Revisit funding if the error log shows both providers failing together.
