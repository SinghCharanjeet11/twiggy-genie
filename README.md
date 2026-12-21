# Twiggy Genie

Order food from Twiggy by just saying what you want, in Twiggy's own chat or from any MCP-capable assistant (Claude Desktop, Cursor, MCP Inspector).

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
| Commerce API and MCP server                                                    | Next                     |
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
npm test            # unit and integration tests (in-process Postgres, no Docker needed)
npm run typecheck
npm run lint
```
