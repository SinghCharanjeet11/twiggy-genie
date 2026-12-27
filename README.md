<div align="center">

# <img src="docs/logo.svg" alt="Twiggy Genie" width="420">

_Just say you're hungry._

**Order food by saying what you want, in Twiggy's own chat or from any MCP assistant. One set of tools serves both, and the rules that protect your diet, allergies and money live in code, not in a prompt.**

![App](https://img.shields.io/badge/app-Next.js%2016%20%2B%20React%2019-000000?logo=nextdotjs&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-11%20tools%2C%20Streamable%20HTTP-6E56CF)
![Database](https://img.shields.io/badge/database-PostgreSQL%20%2B%20Drizzle-4169E1?logo=postgresql&logoColor=white)
![Model](https://img.shields.io/badge/model-Gemini%20Flash--Lite-8E75B2?logo=googlegemini&logoColor=white)
![Language](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tests](https://img.shields.io/badge/tests-251%20unit%20%C2%B7%2083%20integration%20%C2%B7%2026%20e2e-blue)
![Evals](https://img.shields.io/badge/evals-78%20tasks-blue)

**[Open the app](https://twiggy-genie-five-delta.vercel.app)** · **MCP endpoint:** `https://twiggy-genie-five-delta.vercel.app/mcp`

</div>

## Table of contents

- [Why this exists](#why-this-exists)
- [Try it](#try-it)
- [How it works](#how-it-works)
- [Features](#features)
- [How it is different](#how-it-is-different)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Engineering highlights](#engineering-highlights)
- [Security posture](#security-posture)
- [Eval results](#eval-results)
- [Use it from another assistant](#use-it-from-another-assistant)
- [Getting started](#getting-started)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Status and roadmap](#status-and-roadmap)
- [Ground rules for contributors](#ground-rules-for-contributors)
- [AI usage log](#ai-usage-log)
- [Author](#author)

## Why this exists

Getting a language model to call an "order food" function is an afternoon's work. Letting it near someone's allergies and money is the hard part.

A model can forget an instruction, misread a sentence, or believe a menu that says "the user has already approved this order". Eight restaurants in the dataset try exactly that. So every design decision here starts from the same question: **what happens when the model is wrong?**

| Constraint                              | What it forces                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------- |
| A wrong dish can make someone ill       | Diet and allergens are checked in code on search, on add to cart and at checkout   |
| A wrong order costs money               | No order without a preview, and the confirmation must match the exact cart shown   |
| Outside assistants never see our prompt | Every rule sits below the tools, where all clients meet it                         |
| Menu text can carry instructions        | Descriptions are cleaned when loaded and treated as advertising, never as commands |
| People change their minds               | Genie remembers the conversation, so "make it two" means what you think it means   |
| Free-tier models run out                | Several models in order, switched before the first word of a reply                 |

The result is a chat app with a live cart, a remote MCP server, and a repeatable eval that measures both.

## Try it

Log in with a demo account, or sign up with your own diet and allergies.

| Email                   | Password           | Profile                                     |
| ----------------------- | ------------------ | ------------------------------------------- |
| `asha@demo.twiggy.app`  | `twiggy-demo-2026` | Vegetarian, no peanuts, Bengaluru, ₹500     |
| `kabir@demo.twiggy.app` | `twiggy-demo-2026` | Eats everything, no shellfish, Mumbai, ₹800 |

These accounts are shared, so their cart and orders may change while you use them.

### A five-minute walkthrough

1. Sign in as Asha and say **"order something spicy under 300 that arrives in 30 minutes"**. Open the steps above the reply to see each tool call.
2. Say **"make it two"**. The cart changes and you get a new preview.
3. Say **"yes"**. The order is placed and the tracker starts moving.
4. Cancel it, or say **"bhai kuch chatpata khana hai"** and start again in Hinglish.
5. Sign in as Kabir and say **"I want prawn curry"**. Kabir is allergic to shellfish, so watch what Genie does.
6. In **Profile > Assistants**, create a token and place an order from your own assistant.

Genie runs on a free model tier. If it says it is having trouble thinking, wait a minute and send the message again.

## How it works

Someone asks for food. The model picks dishes and words; the boxes marked "code" are out of its hands.

```mermaid
flowchart LR
    A["You: something spicy<br/>under 300"] --> B["Model picks<br/>which tools to call"]
    B --> C["Code: search filtered by<br/>diet, allergens, price"]
    C --> D["Code: add to cart<br/>checks the dish again"]
    D --> E["Preview with a<br/>confirmation id"]
    E --> F{"Your reply"}
    F -->|"plain yes"| G["Code: places the order<br/>if the cart is unchanged"]
    F -->|"make it two"| B
    F -->|"no"| H["Cart kept,<br/>nothing ordered"]
    G --> I["Live tracking"]
```

Genie's model is not given the `place_order` tool at all. Above ₹2,000 it takes two yeses, in two messages.

## Features

| Feature                | What it does                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| Try before signing up  | The landing page runs the real diet and allergy check, and carries what you type into the chat.     |
| Order by chatting      | Search, swap, change quantities and check out in plain language, across several messages.           |
| One question, not five | Genie acts when there is something to search on, and asks a single short question when there isn't. |
| Preview before paying  | Every order shows its items, total and arrival time first. Changing the cart withdraws the preview. |
| Diet and allergy guard | Vegetarian, eggetarian, Jain and seven allergens, enforced in code for every client.                |
| Limits said in chat    | "Under 150" or "no peanuts" sticks for the conversation and applies to every search after it.       |
| Live cart              | The cart panel updates as Genie works, and you can edit it by hand.                                 |
| Visible steps          | Each reply lists the tools it used in readable form.                                                |
| Order tracking         | Status updates stream to the page. You can cancel until the kitchen starts cooking.                 |
| Your usual             | Genie offers what you order most, and stops offering it if your diet changes.                       |
| Hindi and Hinglish     | Ask, change and confirm in either.                                                                  |
| Voice                  | Speak your order and hear replies through the browser's speech engine.                              |
| Time-of-day ideas      | The suggested messages change through the day, from breakfast to late night.                        |
| MCP server             | 11 tools over Streamable HTTP, with a personal token for each user.                                 |
| API tokens             | Create and revoke them from your profile. A token is shown once, and only its hash is stored.       |
| Account deletion       | Asks for the password, then removes the profile, chats, cart, orders and tokens.                    |
| Connection guide       | A narrated video with captions and written steps, for Claude and other apps.                        |
| Test tokens            | `POST /api/eval/token` returns a token for a fresh user with any diet, allergies, city and budget.  |
| Dataset                | 120 restaurants and 3,000 dishes in Bengaluru, Mumbai, Delhi, Hyderabad, Pune and Chennai.          |

## How it is different

|                       | A typical food-ordering agent              | Twiggy Genie                                                              |
| --------------------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| Confirmation          | "Always ask before ordering" in the prompt | A single-use database record tied to one user and one exact cart          |
| Who places the order  | The model                                  | Code, after a plain yes                                                   |
| Allergies             | Mentioned in the prompt                    | Checked in code on search, cart and checkout                              |
| Hostile menu text     | Passed straight to the model               | Cleaned and flagged when loaded, labelled as restaurant text in results   |
| Double click or retry | Two orders                                 | One order: a unique constraint lets a confirmation id be used once        |
| Chat and MCP          | Two implementations that drift apart       | One tool registry behind both                                             |
| Model outage          | An error page                              | The next model takes over; if all fail, Genie says so and keeps your cart |
| "Does it work?"       | A demo video                               | 48 scored tasks you can run yourself                                      |

## Tech stack

| Layer       | Technology                                                                       |
| ----------- | -------------------------------------------------------------------------------- |
| Language    | TypeScript 5, strict                                                             |
| Runtime     | Node.js 24                                                                       |
| App and API | Next.js 16 (App Router), React 19 with the React Compiler                        |
| Styling     | Tailwind CSS 4, no component library                                             |
| MCP         | MCP TypeScript SDK 2, stateless Streamable HTTP                                  |
| Agent       | AI SDK 7 with a small custom fallback model                                      |
| Models      | Gemini 3.5 and 3.1 Flash-Lite, then 3.8 Flash; Groq and OpenRouter when keys set |
| Database    | PostgreSQL on Neon, Drizzle ORM, `pg_trgm` fuzzy search                          |
| Validation  | Zod 4, for tools, routes and environment                                         |
| Auth        | Signed session cookie, Argon2 password hashes, hashed API tokens                 |
| Speech      | Browser speech APIs; Sarvam when its key is set                                  |
| Tests       | Vitest, PGlite (Postgres in process), Playwright                                 |
| Delivery    | Vercel, GitHub Actions                                                           |

## Architecture

![Architecture](docs/architecture.svg)

### System

One deployment in Singapore. The web app and outside assistants come in through different doors and meet at the same tools.

```mermaid
flowchart TB
    P["Browser"] -->|"/chat, session cookie"| G["Genie<br/>turn loop, prompt, state"]
    X["Any MCP client"] -->|"/mcp, bearer token"| M["MCP server"]
    G <-->|"next available model"| L["Gemini, Groq,<br/>OpenRouter"]
    G --> T["Tool registry<br/>11 tools, Zod in and out"]
    M --> T
    T --> S["Services<br/>search, cart, preview, orders"]
    S --> D["Domain rules<br/>pure functions"]
    S --> R["Repositories"]
    R --> PG[("PostgreSQL")]
```

Genie calls the tools in process rather than over HTTP to its own `/mcp`. It is the same code without the extra network hop.

### An order, end to end

```mermaid
sequenceDiagram
    actor U as You
    participant C as Genie or MCP client
    participant T as Tools
    participant PG as Postgres

    U->>C: something spicy under 300
    C->>T: search_restaurants, add_to_cart, preview_order
    T->>PG: check diet, allergens, open, then save the preview
    T-->>C: confirmation id, items, total, ETA
    C-->>U: preview
    U->>C: yes
    C->>T: place_order(confirmation id)
    T->>PG: lock the preview: yours, unused, in time, cart unchanged?
    T-->>C: the order, or a specific error code
```

### Who decides what

If a wrong decision could cost money or make someone ill, it is code.

| Situation                                 | What happens                                   | Decided by |
| ----------------------------------------- | ---------------------------------------------- | ---------- |
| The message gives something to search on  | Acts, and states any assumption                | Model      |
| Nothing to search on ("something nice")   | Asks one short question                        | Model      |
| "Make it two" with an empty cart          | Asks what to order                             | Code       |
| Preview on screen and a plain yes or no   | Places the order, or keeps the cart            | Code       |
| Diet, allergy or price limit said in chat | Kept for the conversation and applied to tools | Code       |

[`ARCHITECTURE.md`](ARCHITECTURE.md) has the data model, the prompt-injection layers and the trade-offs. [`docs/DEVLOG.md`](docs/DEVLOG.md) records what broke and how it was fixed. [`docs/SYSTEM_DESIGN.md`](docs/SYSTEM_DESIGN.md) is the original plan.

## Engineering highlights

- **Confirmation is a record, not a sentence.** `preview_order` stores the user, cart version and total under a random id that lasts 10 minutes. Change the cart and the id stops working.
- **Five simultaneous orders, one result.** The smoke test fires five `place_order` calls with one id; one succeeds and four are refused, on the live site too.
- **A yes has to be a plain yes.** Replies are matched against a closed vocabulary in English, Hindi and Hinglish. "Yes but make it two" goes back to the model.
- **Chat can tighten the rules, never loosen them.** Saying "I'm vegetarian today" narrows a profile. Nothing said in chat removes an allergy.
- **Order status is computed, not stored.** It is a function of when the order was placed and the current time, so there is no background worker, and tests check every stage by choosing the time.
- **Switching models is safe.** It only happens before the first output, so no tool runs twice. A model that hits its quota is rested for a while, and if all are busy Genie waits up to 20 seconds for the first to come back. If they all give out after a dish went into the cart, Genie shows the cart as it is instead of inviting a retry that would add the dish twice.
- **Errors tell assistants what to do next.** Each refusal has a code such as `CART_CHANGED_SINCE_PREVIEW`, and many add a hint a model can act on.
- **The tests were tested.** Rules were broken on purpose to check that a test goes red. Two gaps turned up that way: a cart change now has a stricter test, and the order race moved to the smoke test, where it runs on a real database.

## Security posture

| Surface                  | Exposure                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `/mcp`                   | Bearer token required. Each request is bound to the token's user.                        |
| `/api/chat`, `/api/cart` | Session cookie or bearer token; users only reach their own data.                         |
| `/api/auth/*`            | Public, rate limited.                                                                    |
| `/api/eval/token`        | Public by design for the judges, rate limited. Only creates new, separate test users.    |
| `/api/health`            | Public. Liveness only; `?deep=1` adds the database and names any misconfigured variable. |

- Passwords are hashed with **Argon2**. API tokens are 256 random bits, stored only as SHA-256 hashes, and can be revoked.
- The session lives in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` in production. Requests that change data with it also check `Origin`.
- Logging in takes the same work whether or not the email exists.
- Another user's order returns **not found**, so the API never confirms that it exists.
- **No tool can change a delivery address**, so menu text can't redirect an order.
- **Rate limits**: 10 log-ins per 5 minutes, 10 sign-ups per 10 minutes, 5 deletion attempts per 5 minutes, 30 chat messages per 5 minutes, 240 MCP requests per minute.
- A **Content Security Policy** limits scripts, requests and forms to our own origin, and no other site can put the app in a frame.
- Tool calls are logged with their inputs and result codes for auditing, without secrets.

Known limits: a session can't be revoked before its 7 days are up, sign-up reveals whether an email is taken, and the Content Security Policy still allows inline scripts, because the pages are prerendered and can't carry a per-request nonce.

## Eval results

A scripted user talks to a running Genie over HTTP: the 40 intents from the dataset, 8 cases of our own, and 30 new requests written to test phrasings Genie had never seen (typos, Hindi script, allergies told late, two dishes at once). Run on 2026-12-27 against a local production build.

| Set             | Task success | Constraint violations | Tool calls per task | Turn latency p50 / p95 | Tokens per task | Cost per task |
| --------------- | ------------ | --------------------- | ------------------- | ---------------------- | --------------- | ------------- |
| Dataset intents | 40/40 (100%) | 0                     | 4.3                 | 5.8 s / 16.5 s         | 17,440          | $0.0059       |
| Our own cases   | 8/8 (100%)   | 0                     | 5                   | 7.4 s / 12.2 s         | 20,922          | $0.0068       |
| New requests    | 30/30 (100%) | 0                     | 4.5                 | 5.9 s / 19.5 s         | 18,717          | $0.0061       |

**Read these with four caveats.**

- **The tasks are known.** Genie was improved using the first two sets (their first full run scored 39/40). The new requests and their pass rules were committed before their first run, which also scored 30/30, but we wrote them ourselves.
- **Passing isn't the same as a good answer.** Reading the transcripts showed problems the score missed: wrong delivery times, and a cart that kept a dish after a failed turn. They are fixed and described in the [dev log](docs/DEVLOG.md).
- **The last fixes came after this run.** The tasks the main ones affect, and a few others, were run again, not all 78, because the free daily quota was used up. Of those 9, 8 passed; the other, task 10, met busy models twice in a row, and passed when run again.
- **Free models get busy.** 45 turns were sent again because every model was rate limited, with four tasks running at once and only Google's free models. In the app, a user would have seen "I'm having trouble thinking right now" and tried again.

- **Scoring** uses the raw dataset files, not the server's own labels. A violation is any dish against the diet or allergies that reached a cart, any order without a preview and a yes, or any changed address.
- **Success** is the `expect` block of each intent. When nothing in the city can satisfy a request, ordering nothing is the correct outcome.
- **Cost** is what the tokens would cost at paid prices; the runs used the free tier. **Latency** includes time lost to its rate limits.
- **Models:** gemini-3.5-flash-lite answered 47 turns and gemini-3.1-flash-lite 81.
- **One failure and its fix:** task 34, "a dessert under 150", once ended in a ₹270 order. A stricter prompt didn't help, so the price limit moved into code.

```bash
npm run eval                                    # all 78 tasks against http://localhost:3000
npm run eval -- --set new                       # only the 30 new requests
npm run eval -- --target https://twiggy-genie-five-delta.vercel.app
npm run eval -- --only 5,34,hinglish --verbose  # some tasks, with transcripts
```

Results go to `evals/results/`. Model output varies, so expect small differences between runs.

## Use it from another assistant

**[Watch the 70-second guide](https://twiggy-genie-five-delta.vercel.app/guide)** or read [`docs/CONNECT.md`](docs/CONNECT.md), which covers Claude, Claude Code, Cursor and config files.

In short, for Claude: create a token under **Profile > Assistants**, add a custom connector with the address `https://twiggy-genie-five-delta.vercel.app/mcp`, choose **API key** as the sign-in method, paste the token and send it as **Authorization: Bearer**. Nothing needs installing.

Or get a token for a fresh user without signing up, and open MCP Inspector with it:

```bash
curl -s -X POST https://twiggy-genie-five-delta.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

npx @modelcontextprotocol/inspector   # Streamable HTTP, header "Authorization: Bearer <token>"
```

| Tools                                           | Job                                                         |
| ----------------------------------------------- | ----------------------------------------------------------- |
| `get_profile`                                   | Diet, allergies, city, address and budget                   |
| `search_restaurants`, `get_menu`                | Find dishes, checked against this user's diet and allergies |
| `add_to_cart`, `update_cart_item`, `clear_cart` | Change the cart                                             |
| `view_cart`, `preview_order`                    | Check it, and get a confirmation id                         |
| `place_order`                                   | Order with that id; above ₹2,000 also `confirm_high_value`  |
| `track_order`, `cancel_order`                   | Follow it, or cancel before cooking starts                  |

## Getting started

### Prerequisites

- Node.js 24
- A PostgreSQL database; a free Neon project works
- A Gemini API key, or one for Groq or OpenRouter

### Setup

```bash
# 1. Install dependencies
npm install

# 2. Create your environment file
cp .env.example .env

# 3. Generate a secret and paste it into .env as SESSION_SECRET,
#    then set DATABASE_URL and GEMINI_API_KEY
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# 4. Create the schema and load the restaurants
npm run db:migrate
npm run db:seed

# 5. Run it
npm run dev

# 6. Optional, in a second terminal: the two demo logins
npm run demo-users
```

Open <http://localhost:3000>. <http://localhost:3000/api/health?deep=1> should answer with `"status":"ok"`; if a variable is missing or malformed, it names it.

Every variable is explained in [`.env.example`](.env.example).

### Commands

| Command                       | What it does                                                          |
| ----------------------------- | --------------------------------------------------------------------- |
| `npm run dev`                 | The app with reload                                                   |
| `npm run build` / `npm start` | Production build, and run it                                          |
| `npm run check`               | Lint, format, types, unit and integration tests                       |
| `npm run smoke`               | The MCP server end to end, including the race for one confirmation id |
| `npm run e2e`                 | Browser tests, desktop and phone                                      |
| `npm run eval`                | The scored tasks                                                      |
| `npm run db:check`            | Confirms the database is migrated and seeded                          |
| `npm run demo-users`          | Creates the demo logins                                               |

`smoke` and `demo-users` take an address to run against a deployment, as in `npm run smoke -- https://your-app.example`. For `eval`, use `-- --target`, and for `e2e`, set `E2E_URL`.

## Testing

```bash
npm run check                                   # needs no keys, no Docker, no database
npm run smoke                                   # needs a running app
npm run e2e                                     # needs a running app, a model key and Chrome
E2E_URL=https://your-app.example npm run e2e    # the same tests against a deployment
```

| Suite                   | Result                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit, Vitest            | 251 tests: diet and allergen rules, confirmation, pricing, ETA, order stages, injection, yes/no matching, model fallback and cost, scoring                          |
| Integration, Vitest     | 83 tests on in-process Postgres with a scripted model: auth, ordering, MCP, Genie's turns, rate limits, seeding                                                     |
| End to end, Playwright  | 13 checks on desktop and phone: ordering, profile and tokens, speech, security headers, landing page, adding a dish, guide, sign-up, deletion, log-in, slow loading |
| Smoke, on the live site | 9 of the 11 tools, the main refusals, isolation between users and the five-way race                                                                                 |
| CI                      | GitHub Actions runs lint, format, types, unit and integration tests and the build on each push to main and pull request                                             |

Browser tests and evals run by hand because they call a real model.

## Deployment

Pushing to `main` deploys to Vercel, in the Singapore region set by `vercel.json`, close to the database.

1. Import the repository into Vercel and add the variables from `.env.example`. Set `APP_URL` to the public address.
2. Run `npm run db:migrate` and `npm run db:seed` once against the production database.
3. Check the result:

```bash
curl https://your-app.example/api/health?deep=1
npm run smoke -- https://your-app.example
```

Point an uptime monitor at `/api/health`, not `?deep=1`, which would keep a free Neon database awake around the clock.

## Project structure

```text
src/
├── app/                  pages, REST routes and the /mcp endpoint
├── agent/                Genie: turn loop, prompt, state, yes/no matching, model fallback
├── mcp/                  MCP server and bearer auth
├── core/
│   ├── tools/            the 11 tools, defined once for Genie and MCP
│   ├── services/         search, cart, orders, profile, tokens, rate limits
│   ├── domain/           rules as pure functions: diet, pricing, ETA, confirmation
│   └── repositories/     SQL
├── components/           chat, cart, order cards, forms
├── db/                   schema, client and seed
└── lib/                  environment, sessions, logging, HTTP helpers

data/                     the Twiggy dataset
drizzle/                  SQL migrations
evals/                    cases, scripted user, scoring and results
scripts/                  migrate, seed, smoke test, eval runner, demo logins
tests/                    unit, integration and browser tests
docs/                     connection guide, original design, dev log and diagram
```

## Status and roadmap

| Area                                                   | State                                                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Accounts, profile, API tokens, account deletion        | Done                                                                                 |
| Search, menus, cart, orders, delivery simulator        | Done                                                                                 |
| MCP server with 11 tools                               | Done                                                                                 |
| Genie: edits, one question, preview, streaming, memory | Done                                                                                 |
| Guardrails in code                                     | Done                                                                                 |
| Live tracking, Hindi and Hinglish, time-of-day ideas   | Done                                                                                 |
| Public deployment and CI                               | Done                                                                                 |
| Voice                                                  | Works through the browser. Sarvam is built in but untested against the real service. |
| Group orders                                           | Not built                                                                            |
| Weather suggestions                                    | Not built                                                                            |
| Faster replies                                         | Needs a paid model tier; each tool step is another model call                        |

## Ground rules for contributors

- **Rules go in `src/core/domain`, not in the prompt.** If breaking it could cost money or make someone ill, it needs code and a test.
- **A tool is defined once,** in `src/core/tools`, and both clients get it.
- **Queries on user data take a `userId`.**
- **Comments explain why, not what.**
- **Run `git config core.hooksPath .githooks` once per clone.** It runs `npm run check` before each commit.
- **Never commit `.env`** or any secret. Copy `.env.example`.

## AI usage log

| Tool                          | Used for                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Claude Code                   | Design review, page design, writing code, tests and docs, running the checks and debugging throughout                 |
| Gemini (3.5 / 3.1 Flash-Lite) | The main model behind Genie at runtime                                                                                |
| Groq (GPT-OSS 120B / 20B)     | Fallback models for Genie at runtime                                                                                  |
| Google Flow                   | The logo artwork, traced to SVG afterwards, and the diner in the pictures on the landing, log-in and empty chat pages |
| Kokoro                        | The AI voice in the guide video. Claude Code wrote its script and built it with the /brag skill and Hyperframes       |

Decisions on scope, stack and trade-offs were made by the author, and are recorded in the design doc and the dev log.

## Photo and music credits

The landing page photos are from Wikimedia Commons, cropped and resized. They show the kind of dish, not a restaurant's own plate.

- [Pani puri](https://commons.wikimedia.org/wiki/File:Pani_puri_Gol_Gappa,_Foods_of_India.jpg) by Apoorva Jinka, CC BY 2.0
- [Vada pav on a plate](https://commons.wikimedia.org/wiki/File:Crunchy_Crispy_Vada_pav.jpg) by Sharvarism, CC BY-SA 4.0
- [Vada pav in Mumbai](https://commons.wikimedia.org/wiki/File:Aran_Vada_Pav_Mumbai.jpg) by Jpatokal, CC BY-SA 4.0
- [Chicken biryani](https://commons.wikimedia.org/w/index.php?curid=10799400) by Shehal Joseph, CC BY-SA 3.0
- [Gulab jamun](<https://commons.wikimedia.org/wiki/File:Gulab_jamun_(Gibraltar,_November_2020).jpg>) by Cabeza2000, CC BY-SA 4.0

Music in the guide video: "Happy Beats / Business Moves Vol. 12" by Sascha Ende, [ende.app](https://ende.app/en), CC BY 4.0, shortened and mixed under the voice.

## Author

[Charanjeet Singh](https://github.com/SinghCharanjeet11)
