# Image provider probe

Run 2026-11-16 10:49 local time by `python -m evals.image_probe`. Timeouts: 45 s per image call.
A provider works only if it returned bytes that decode as an image.

| provider | works | status | detail | seconds |
|---|---|---|---|---|
| nvidia black-forest-labs/flux.1-dev (configured) | no | ReadTimeout | The read operation timed out | 46.3 |
| nvidia-2 black-forest-labs/flux.1-dev (configured) | no | ReadTimeout | The read operation timed out | 49.1 |
| nvidia black-forest-labs/flux.1-schnell (not configured) | no | ReadTimeout | The read operation timed out | 45.9 |
| nvidia black-forest-labs/flux.1-dev at the product timeout of 75 s (configured) | no | ReadTimeout | The read operation timed out | 83.4 |
| huggingface black-forest-labs/FLUX.1-schnell (configured) | no | gaierror | token check (whoami) HTTP 200; host api-inference.huggingface.co does not resolve ([Errno 11001] getaddrinfo failed) | 4.1 |
| gemini key check (not a configured image provider) | no | HTTP 400 | { "error": { "code": 400, "message": "API key not valid. Please pass a valid API key.", "status": "INVALID_ARGUMENT", "details": [ { "@type": "type.googleapis.com/google.rpc.ErrorInfo", "reason": "API_KEY_INVALID", "domain": "googleapis.com | 2.2 |
| openrouter key check (not a configured image provider) | no | HTTP 200 | free_tier=True limit_remaining=99.99471364 usage=0.00528636 | 2.3 |

**No configured provider returned an image: feature disabled because no image provider is available.**
