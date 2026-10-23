# E3 — Setting `MAA_CONNECTOR_SECRET`

**Decision needed.** Whether to protect the public connector route with a shared secret, knowing the Claude connector may stop working if the secret header does not reach the route.

## Facts (from `Backend/app/api/connector.py` on `main`)

- `POST /api/v1/process-prompt` is public by design: no sign-in. It sends the prompt to a model on this service's Groq key (default `openai/gpt-oss-20b`) and returns the text.
- Protection today: a rate limit per client IP, default 20 per minute (`MAA_CONNECTOR_RATE_LIMIT`).
- If `MAA_CONNECTOR_SECRET` is set, the route requires the header `x-connector-secret` with the same value, otherwise 401. If it is not set, no secret is checked.
- The same operation is exposed through MCP at `/mcp` (Streamable HTTP) and `/mcp-sse`. How the MCP layer invokes the route, and whether it passes request headers on, was not traced.
- Caveat recorded in the tracker: "the secret header may not reach the route through MCP". If the MCP layer does not forward `x-connector-secret`, every connector call returns 401 once the secret is set.

## Options

| Option | What it means | Cost | Risk |
|---|---|---|---|
| A. Leave unset | Public route, rate-limited | None | Anyone who finds the URL can use the model on your key, 20 calls a minute per IP, from many IPs. Cost exposure on the Groq account |
| B. Set it, test first | In a quiet hour set the secret on Render, then call the connector from Claude. If it fails, remove the secret (connector works again immediately after redeploy) | 15 minutes | Short outage of the connector during the test |
| C. Set it only after a code check | Ask Claude Code (new T37-style task) to confirm whether the MCP layer forwards the header and, if not, to make it work | One small task | None; slower |
| D. Lower the limit instead | Set `MAA_CONNECTOR_RATE_LIMIT` to a small number, keep the route open | None | Reduces, does not remove, the free-proxy exposure |

## Unknown

- Whether the Claude connector configuration lets you add a custom header such as `x-connector-secret`. [CONFIRM in the connector settings where it was created]
- Whether the MCP layer forwards incoming headers to the internal route call. Not tested.
- How much the route is used today and by whom. Check the Render log for `/api/v1/process-prompt`.
- Whether the Groq key has a spending cap. [CONFIRM in the Groq console]

## Recommendation (suggestion)

Option C, with D applied today as a stopgap (for example 5 per minute). The founder types the secret on Render himself; no agent sees it.
