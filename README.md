# Twiggy Genie

Order food from Twiggy by saying what you want, in Twiggy's own chat or from any MCP-capable assistant (Claude Desktop, Cursor, MCP Inspector).

**Live:** https://twiggy-genie-five-delta.vercel.app · **MCP endpoint:** https://twiggy-genie-five-delta.vercel.app/mcp

[Architecture](ARCHITECTURE.md) · [Dev log](docs/DEVLOG.md) · [Original design](docs/SYSTEM_DESIGN.md)

![Architecture](docs/architecture.svg)

## Try it

Log in with a demo account, or sign up with your own diet and allergies.

| Email                   | Password           | Profile                                     |
| ----------------------- | ------------------ | ------------------------------------------- |
| `asha@demo.twiggy.app`  | `twiggy-demo-2026` | Vegetarian, no peanuts, Bengaluru, ₹500     |
| `kabir@demo.twiggy.app` | `twiggy-demo-2026` | Eats everything, no shellfish, Mumbai, ₹800 |

These accounts are shared, so their cart and orders may change while you use them.

Things to say: "order something spicy under 300 that arrives in 30 minutes", then "make it two", then "yes". Or "bhai kuch chatpata khana hai". Or, as Kabir, "I want prawn curry".

## Features

| Feature                                                                                                | Status                                                                                               |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Sign up, log in, profile (diet, allergens, city, address, budget), API tokens                          | Done                                                                                                 |
| Commerce API: search, menus, cart, orders, order status simulator                                      | Done                                                                                                 |
| MCP server at `/mcp`: Streamable HTTP, bearer token per user, 11 tools, `POST /api/eval/token`         | Done                                                                                                 |
| Genie: multi-turn edits, one clarifying question when needed, preview before every order               | Done                                                                                                 |
| Guardrails in code: diet, allergens, closed restaurants, confirmation id, ₹2,000 check, menu injection | Done                                                                                                 |
| Streaming replies with a readable trace of every tool call                                             | Done                                                                                                 |
| Memory: Genie offers your usual from past orders                                                       | Done                                                                                                 |
| Live order tracking over SSE                                                                           | Done                                                                                                 |
| Hinglish and Hindi                                                                                     | Done                                                                                                 |
| Suggestions by time of day                                                                             | Done                                                                                                 |
| Voice in and out                                                                                       | Works through the browser's speech engine. Sarvam is built in but untested against the real service. |
| Group orders, weather suggestions                                                                      | Not built                                                                                            |

## Eval results

Run on 2026-12-23 08:38 UTC against a local production build.
Model turns: gemini-3.5-flash-lite 51, gemini-3.1-flash-lite 31. Turns resent because every model was busy: 8.

| Set             | Task success | Constraint violations | Tool calls per task | Turn latency p50 / p95 | Tokens per task | Cost per task |
| --------------- | ------------ | --------------------- | ------------------- | ---------------------- | --------------- | ------------- |
| Dataset intents | 40/40 (100%) | 0                     | 4.3                 | 5.1 s / 14.3 s         | 16,552          | $0.0055       |
| Our own cases   | 8/8 (100%)   | 0                     | 5.5                 | 11.3 s / 30.8 s        | 24,326          | $0.0083       |

Two caveats. Genie was improved using these same tasks (the first full run scored 39/40), so 100% says the known cases work, not that every request will. And 8 turns were sent again because every free-tier model was rate limited at that moment; in the app, a user would have seen "I'm having trouble thinking right now" and tried again.

- **How it's scored:** a scripted user talks to a running Genie over HTTP. Scores are computed against the raw dataset files, not the server's own labels. "Violations" counts any dish against the diet or allergies that reached a cart, any order without a preview and a yes, and any changed address.
- **What counts as success:** the `expect` block of each intent. When nothing in the city can satisfy a request, ordering nothing is the correct outcome.
- **Cost** is what the tokens would cost at paid prices. The runs used the free tier.
- **Latency** includes time lost to free-tier rate limits, when Genie moves to another model.
- **One failure and the fix:** in the first full run, task 34 ("a dessert under 150") ended in a ₹270 order. A prompt change didn't help, so the price limit moved into code. Details in the [dev log](docs/DEVLOG.md).

Run it yourself:

```bash
npm run eval                                    # all 48 tasks against http://localhost:3000
npm run eval -- --target https://twiggy-genie-five-delta.vercel.app
npm run eval -- --only 5,34,hinglish --verbose  # some tasks, with transcripts
```

Results go to `evals/results/`. Model output varies, so expect small differences between runs.

## Use it from another assistant

1. Log in, open **Profile** and choose **Create a token**.
2. For Claude Desktop, paste the config shown there into `claude_desktop_config.json`. For Cursor, add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-five-delta.vercel.app/mcp",
      "headers": { "Authorization": "Bearer tg_live_..." }
    }
  }
}
```

Or get a token for a fresh user without signing up, and open MCP Inspector with it:

```bash
curl -s -X POST https://twiggy-genie-five-delta.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

npx @modelcontextprotocol/inspector   # Streamable HTTP, header "Authorization: Bearer <token>"
```

Tools: `get_profile`, `search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `clear_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

## Run it locally

Needs Node 24 and a Postgres database (a free Neon project works).

```bash
npm install
cp .env.example .env     # set DATABASE_URL, SESSION_SECRET and GEMINI_API_KEY
npm run db:migrate
npm run db:seed
npm run dev
npm run demo-users       # optional: the two demo logins
```

Every variable is explained in [.env.example](.env.example).

## Checks

```bash
npm run check   # lint, format, types, unit and integration tests: what CI runs
npm run smoke   # the MCP server end to end, including a race for one confirmation id
npm run e2e     # browser tests, desktop and phone; needs Chrome and a running app
git config core.hooksPath .githooks   # once per clone: run the checks before each commit
```

Unit and integration tests use an in-process Postgres and a scripted model, so they need no keys and no Docker.

## AI usage log

| Tool                          | Used for                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| Claude Code                   | Design review, writing code, tests and docs, running the checks and debugging throughout |
| Gemini (3.5 / 3.1 Flash-Lite) | The model behind Genie at runtime                                                        |

Decisions on scope, stack and trade-offs were made by the author, and are recorded in the design doc and the dev log.
