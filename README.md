# Twiggy Genie

Order food from Twiggy by just saying what you want, in Twiggy's own chat or from any MCP-capable assistant (Claude Desktop, Cursor, MCP Inspector).

Live: **https://twiggy-genie-five-delta.vercel.app** (MCP endpoint: `/mcp`)

Three pieces, one deployment:

- **Commerce API:** restaurants, menus, carts and orders, seeded from the India AI Open dataset, with an order-status simulator.
- **MCP server** at `/mcp`: remote Streamable HTTP with a bearer token per user, and the ordering tools.
- **Genie:** Twiggy's web agent, running on the same tools.

The design is in [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md). The issue log is in [docs/DEVLOG.md](docs/DEVLOG.md).

![Architecture](docs/architecture.svg)

> Work in progress. This README grows with the build. Setup, test logins, eval results and the AI usage log land here before submission.

## Status

| Area                                                                           | State                    |
| ------------------------------------------------------------------------------ | ------------------------ |
| Domain rules (diet, allergens, ETA, lifecycle, confirmation, injection filter) | Done, unit tested        |
| Database schema, migrations, idempotent seed                                   | Done, integration tested |
| Sign up, log in, profile, API tokens                                           | Done                     |
| Catalogue, cart, orders, lifecycle; 11 MCP tools at `/mcp`; eval token         | Done, tested end to end  |
| Deploy (Vercel `sin1`, Neon Singapore)                                         | Done, smoke tested live  |
| Genie agent and UI                                                             | Planned                  |
| Evals                                                                          | Planned                  |

## Run it locally

```bash
npm install
cp .env.example .env        # set DATABASE_URL and SESSION_SECRET
npm run db:migrate
npm run db:seed
npm run dev
```

## Checks

```bash
npm run check       # lint, format, types and tests: exactly what CI runs
npm run smoke       # end to end against a running server (default http://localhost:3000)
git config core.hooksPath .githooks   # once per clone: runs `npm run check` before each commit
```

Tests run against in-process Postgres (PGlite), so no Docker is needed.

## Use it from an MCP client

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# → {"token":"tg_live_..."}
```

Point the client at `http://localhost:3000/mcp` (Streamable HTTP) with the header `Authorization: Bearer <token>`. For example, with MCP Inspector: `npx @modelcontextprotocol/inspector`, then choose transport "Streamable HTTP" and add the header.
