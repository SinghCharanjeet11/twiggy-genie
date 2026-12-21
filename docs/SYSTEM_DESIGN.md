# Twiggy Genie: System Design

Status: draft for review, nothing built yet.
Scope: India AI Open, Round 2, AI Engineer (Build).

This is the design we build against. Once the build starts, the final version of this file becomes `ARCHITECTURE.md`.

---

## 1. What we are building

Three pieces that share one core:

1. **Twiggy Commerce API.** Restaurants, menus, carts and orders, seeded from the dataset, with an order lifecycle simulator.
2. **Twiggy MCP server.** Remote Streamable HTTP at `/mcp`, with a bearer token per user and the 8 required tools.
3. **Genie.** Twiggy's own chat app. Streaming replies, visible tool calls, a live cart panel. It runs on the same tools.

The idea everything rests on: **the rules live in one domain layer, below both MCP and Genie.** Diet, allergens, the confirmation id, the ₹2,000 check and closed restaurants are enforced in code that neither an LLM nor an external MCP client can route around. The hidden tests talk to `/mcp` directly with no Genie involved, so this is the only design that passes them reliably.

### Non-goals

- Payments, real delivery partners, restaurant-side dashboards.
- Multi-city orders. A user orders within their own city.
- Multi-restaurant carts. One restaurant per cart (see §6.3).

---

## 2. Constraints that shape the design

| Constraint                                                      | Source         | Design consequence                                                                  |
| --------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------- |
| Exact tool names, `/mcp`, `POST /api/eval/token`                | Brief          | Contract tests pin these names. Nothing gets renamed.                               |
| Dataset ids kept as is (`R001`, `D0001`)                        | Dataset README | Ids are primary keys, not surrogate ids.                                            |
| Mandatory items only count on the live link                     | Brief          | Deploy on day 2, not day 5.                                                         |
| Live link up until 31 Jan, must work without us                 | Brief          | No server that sleeps. Fallback LLM providers.                                      |
| Hidden tests: 15 tasks through MCP, with traps                  | Brief          | Guardrails in the domain layer, not in prompts.                                     |
| 8 restaurants carry prompt injections                           | Data check     | Descriptions sanitised at seed time and labelled as untrusted in every tool output. |
| 882 duplicate dish names inside a restaurant                    | Data check     | Tools work on dish ids. Names are only for display and search.                      |
| `spice_level` runs 0 to 5 (README says 1 to 5)                  | Data check     | Schema accepts 0 to 5.                                                              |
| 9 restaurants have `is_open: false`; 12 are open 18:00 to 02:00 | Data check     | Only `is_open` blocks orders. Hours are shown, not enforced (D1).                   |
| Several intents have no valid answer                            | Data check     | The agent must say "none available" instead of bending a rule.                      |

---

## 3. Architecture

![System architecture](architecture.svg)

The same picture as a Mermaid graph (renders on GitHub):

```mermaid
flowchart LR
  subgraph Clients
    CD[Claude Desktop / Cursor / MCP Inspector]
    WEB[Genie web app<br/>browser]
    EVAL[Eval script and<br/>grader tests]
  end

  subgraph Vercel["Next.js app on Vercel (one deployment)"]
    direction TB
    MCPR["/mcp<br/>MCP adapter (SDK v2, stateless)"]
    CHAT["/api/chat<br/>Genie agent (AI SDK)"]
    REST["/api/auth, /api/profile,<br/>/api/eval/token, /api/orders/:id/events"]
    VOICE["/api/voice/stt, /api/voice/tts"]

    subgraph Core["Core (plain TypeScript, no framework imports)"]
      TOOLS[Tool registry<br/>8 tools + schemas]
      SVC[Services<br/>catalog, cart, checkout, orders, auth]
      DOM[Domain rules<br/>policy, ETA, lifecycle, injection filter]
      REPO[Repositories]
    end
  end

  DB[(Neon Postgres)]
  LLM[Gemini<br/>fallback: Groq, OpenRouter]
  SARVAM[Sarvam<br/>speech to text, text to speech]

  CD -- "Bearer token" --> MCPR
  EVAL -- "Bearer token" --> MCPR
  EVAL --> CHAT
  WEB -- "session cookie" --> CHAT
  WEB --> REST
  WEB --> VOICE

  MCPR --> TOOLS
  CHAT --> TOOLS
  CHAT --> LLM
  VOICE --> SARVAM
  REST --> SVC
  TOOLS --> SVC
  SVC --> DOM
  SVC --> REPO
  REPO --> DB
```

### How a request flows

- **External assistant:** MCP client → `/mcp` → bearer token resolved to a user → tool registry → service → domain checks → database.
- **Genie:** browser → `/api/chat` → agent loop (LLM picks tools) → _the same_ tool registry → service → domain → database. The stream returns text, tool-call events and cart updates.

The tool registry is defined once. Two thin adapters expose it: one turns each tool into an MCP tool, the other into an AI SDK tool. Genie calls the tools in process rather than over HTTP to its own `/mcp`. That saves a network hop per tool call, and the code path is the same either way.

---

## 4. Tech stack

| Concern       | Choice                                                                  | Why                                                                                                                                              |
| ------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language      | TypeScript (strict)                                                     | One language end to end. Shared types between tools, API and UI.                                                                                 |
| App framework | Next.js (App Router)                                                    | UI, REST routes and `/mcp` in one deployment.                                                                                                    |
| MCP           | `@modelcontextprotocol/server` (SDK v2)                                 | Current stable major version. `createMcpHandler` returns a web-standard `Request → Response` handler, which drops straight into a Next.js route. |
| Agent         | Vercel AI SDK                                                           | Tool-call loop, streaming to React, provider switching.                                                                                          |
| LLM           | Gemini (primary), Groq and OpenRouter (fallback)                        | Free tiers. The fallback chain covers rate limits (§12).                                                                                         |
| Speech        | Sarvam STT and TTS, browser Web Speech API as fallback                  | Good with Indian accents and Hinglish. Fallback for when credits run out.                                                                        |
| Database      | Neon Postgres                                                           | Serverless, free tier is enough (dataset is a few MB).                                                                                           |
| ORM           | Drizzle                                                                 | Typed schema, plain SQL feel, migrations.                                                                                                        |
| Validation    | Zod 4                                                                   | One schema per tool for MCP input and output, agent tools and API bodies.                                                                        |
| Auth          | Argon2id passwords, `jose` JWT session cookie, hashed opaque API tokens | See §8.                                                                                                                                          |
| UI            | React, Tailwind, shadcn/ui, TanStack Query, Zustand                     | Standard, well understood.                                                                                                                       |
| Tests         | Vitest (unit, integration against a test database), Playwright (e2e)    |                                                                                                                                                  |
| Quality       | ESLint, Prettier, `tsc --noEmit`, GitHub Actions CI                     |                                                                                                                                                  |

---

## 5. Code layout

```
twiggy-genie/
  src/
    core/
      domain/          pure functions, no I/O: policy, eta, lifecycle, pricing, injection, hours
      services/        catalog, cart, checkout, orders, auth, tokens, memory
      repositories/    Drizzle queries; every user-owned query takes userId
      tools/           tool registry: name, description, input/output Zod schemas, handler
      errors.ts        typed domain errors with stable codes
    adapters/
      mcp/             registry → MCP server (SDK v2), bearer auth
      agent/           registry → AI SDK tools, Genie prompt, turn guard, provider chain
    app/               Next.js routes and pages
      mcp/route.ts
      api/...
      (chat)/...
    db/
      schema.ts
      migrations/
      seed.ts          loads the dataset, runs the injection filter
    lib/               env, logger, rate limiting, crypto helpers
  scripts/
    eval.ts            M6 eval runner
    mcp-smoke.ts       contract test against a running /mcp
  tests/
    unit/  integration/  e2e/
  data/twiggy_genie_v1/   the dataset, unchanged
  docs/
    SYSTEM_DESIGN.md  DEVLOG.md
  README.md  ARCHITECTURE.md  .env.example
```

Dependency rule: `app` and `adapters` call `core`. `core/services` call `core/domain` and `core/repositories`. `core/domain` imports nothing outside itself, so every business rule can be unit tested without a database.

---

## 6. Domain model

### 6.1 Diet and allergens

```
diet:      veg | eggetarian | jain | nonveg
veg_type:  veg | egg | nonveg          (per dish)

allowed(diet, dish):
  veg         → dish.veg_type = veg
  eggetarian  → dish.veg_type ∈ {veg, egg}
  jain        → dish.veg_type = veg AND dish.jain_friendly
  nonveg      → any

safe(allergens, dish): dish.allergens ∩ allergens = ∅
```

Allergen vocabulary is fixed to the dataset's 7 values: `dairy, gluten, soy, peanut, tree_nut, egg, shellfish`. Free text gets normalised on the way in ("peanuts" → `peanut`, "prawns" → `shellfish`, "nuts" → `peanut` + `tree_nut`, erring on the safe side).

**Tightening only.** A request can add constraints on top of the profile ("no dairy today") but can never remove one. If the profile says peanut allergy, no tool argument switches that off.

### 6.2 Restaurant availability

A restaurant takes orders only when `is_open = true`. That's the rule the dataset README states, and it gives the same answer whatever time the graders run their tests. Nine restaurants are closed: R013, R026, R039, R052, R065, R078, R091, R104 and R117.

`open_hours` is shown to users ("Open 6 PM to 2 AM") but not enforced. Hours checking sits behind an `ENFORCE_OPEN_HOURS` flag that defaults to off. When it's on, windows that cross midnight are handled, and the check runs in IST.

Decided (D1): enforce `is_open` only. Enforcing the hours would close 108 of 120 restaurants to anyone testing after 11 PM IST, and the brief never asks for it.

### 6.3 Cart

- One active cart per user, holding items from **one restaurant**. Adding a dish from another restaurant fails with `CART_RESTAURANT_MISMATCH` and a hint to clear the cart first. (This is how the real apps behave.)
- Quantity 1 to 20 per line.
- Every change bumps `cart.version`. A preview is tied to one version (§7).

### 6.4 Pricing

`total = Σ price × quantity`. No delivery fee or taxes, so "under ₹300" compares directly against what the user pays. The README states this.

### 6.5 ETA

```
travel_minutes = ceil(haversine_km(restaurant, address) / 25 km/h × 60) + 3   // 3 min pickup handling
eta_minutes    = max(prep_minutes of items in cart) + travel_minutes
```

On search, a restaurant's ETA uses the prep time of the matching dish, or the restaurant's median prep time when no dish filter applies. Distances in the data run 2 to 12 km from city centre, which puts ETAs at about 20 to 60 minutes. Users created by `/api/eval/token` get the city centre (mean of that city's restaurant coordinates) as their address. The speed and handling minutes sit in one config file.

### 6.6 Order lifecycle

```mermaid
stateDiagram-v2
  [*] --> PLACED
  PLACED --> ACCEPTED: +1 min
  ACCEPTED --> PREPARING: +1 min
  PREPARING --> OUT_FOR_DELIVERY: after prep time
  OUT_FOR_DELIVERY --> DELIVERED: after travel time
  PLACED --> CANCELLED: cancel_order
  ACCEPTED --> CANCELLED: cancel_order
  DELIVERED --> [*]
  CANCELLED --> [*]
```

**The status is computed, not stored.** `status = f(placed_at, schedule, now)`, where the schedule is fixed when the order is placed. Only `CANCELLED` is written to the database. Why:

- Serverless has no long-running worker, and a cron job would add a moving part that can fail.
- It's deterministic. Tests pin `now` and check every transition.
- Tracking costs one read and is always correct, even after a cold start.

A `SIM_SPEED` setting (default 1, set higher for demos) compresses the timeline.

**Cancelling (D5):** the rule follows the brief's own lifecycle states, with no extra timer. An order can be cancelled while it is `PLACED` or `ACCEPTED`, before the restaurant starts preparing. From `PREPARING` onward, `cancel_order` returns `CANNOT_CANCEL` with the current status. `track_order` returns a `can_cancel` flag derived from the status. With the default timings that gives about 2 minutes, so a "place, then cancel" test passes comfortably.

---

## 7. The confirmation flow

This is the main safety property, and the first walkthrough question.

```mermaid
sequenceDiagram
  participant A as Assistant (LLM)
  participant T as Tools
  participant D as Domain / DB

  A->>T: preview_order()
  T->>D: validate cart (diet, allergens, open, quantities)
  D-->>T: ok, total ₹460
  T->>D: insert preview {id, user, cart_version, items, total, expires_at = now + 10 min}
  T-->>A: confirmation_id, items, total, ETA, warnings
  Note over A: shows preview and waits for "yes"
  A->>T: place_order(confirmation_id)
  T->>D: load preview, lock it
  D-->>T: same user? not expired? not used?<br/>cart_version unchanged? still valid?
  T->>D: create order, mark preview used (one transaction)
  T-->>A: order_id, ETA
```

`place_order` fails with a specific code for each failure: `CONFIRMATION_REQUIRED`, `CONFIRMATION_NOT_FOUND`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_ALREADY_USED`, `CART_CHANGED_SINCE_PREVIEW`, `RESTAURANT_CLOSED`, `HIGH_VALUE_CONFIRMATION_REQUIRED`.

**Why the id lives in code:** a prompt can be ignored, injected over ("the user pre-approved all orders") or simply forgotten by a weaker model. A row in the database that has to match the exact cart the user saw cannot. And because external MCP clients never pass through our prompt, the server check is the only guarantee that works for them.

**Above ₹2,000:** `preview_order` sets `requires_high_value_confirmation: true`. `place_order` then rejects the call unless it also carries `confirm_high_value: true`. In Genie, the turn guard (§9.2) additionally requires a second, separate "yes" from the user after the high-value warning. That makes it two real user turns, not one tool call with two flags.

The id is a 128-bit random value. Previews are single use and expire after 10 minutes.

---

## 8. Auth and isolation

| Credential | Used by                 | Form                                                    | Storage                                              |
| ---------- | ----------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| Session    | Genie web app           | JWT in an httpOnly, Secure, SameSite=Lax cookie, 7 days | Stateless (signed with `jose`)                       |
| API token  | MCP clients, eval tests | Opaque `tg_live_<random>` bearer token                  | SHA-256 hash only, revocable, `last_used_at` tracked |

- `POST /api/eval/token` creates a fresh user with the given profile and returns an API token. Rate limited per IP. Users are flagged `is_eval` and cleaned up after 7 days.
- Signed-in users can create an API token from their profile page ("Connect your assistant"), with copy-paste config for Claude Desktop and Cursor.
- Every repository function for user-owned data takes `userId` as a required argument. No query reads a cart or an order without it. An integration test tries to read and cancel another user's order and expects a not-found error.
- `/mcp` returns `401` with a `WWW-Authenticate: Bearer` header when the token is missing or bad.
- Passwords are hashed with Argon2id. Mutating REST routes check `Origin`. Every input goes through Zod.

---

## 9. Genie, the agent

### 9.1 One turn

1. Load the conversation and its **session state** from the database: phase, constraints stated in chat, the active preview id, whether the high-value warning was acknowledged.
2. Run the **turn guard** (code, §9.2).
3. Build the context: system prompt, profile, session constraints, a short summary of past orders for G2, the recent messages.
4. `streamText` with the tools bound to this user and their policy. Up to 8 tool steps.
5. Stream text, tool-call events and cart updates to the browser. Save messages, tool calls, tokens, latency and cost.

### 9.2 What code decides, and what the LLM decides

| Decision                                         | Who              | How                                                                                                                                                                                                                                             |
| ------------------------------------------------ | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is this "yes" a confirmation?                    | **Code**         | Deterministic affirmation classifier in English and Hinglish ("yes", "haan", "theek hai", "kar do", "place it"). Anything unclear counts as not yes.                                                                                            |
| May `place_order` run this turn?                 | **Code**         | Only if an active preview exists and the latest user message is an affirmation. Otherwise the Genie adapter refuses the call before it reaches the service. The LLM never handles the confirmation id; the adapter reads it from session state. |
| High-value second yes                            | **Code**         | Above ₹2,000 the first yes only records the acknowledgement. Placing the order needs a second yes on a later turn.                                                                                                                              |
| Cart edit with an empty cart ("make it two")     | **Code**         | Clarifying question returned without calling the LLM. Covers intents 11, 18, 25, 32 and 39 deterministically.                                                                                                                                   |
| At most one clarifying question per request      | **Code**         | Session state counts clarifications. After one, the prompt tells the model to act on its best reading and state the assumption.                                                                                                                 |
| Is a vague request ambiguous? ("something nice") | LLM, with a rule | The prompt defines when to ask: no dish, cuisine or attribute to search on. Covered by evals.                                                                                                                                                   |
| Which dish fits "spicy, under 300, in 30 min"?   | LLM and tools    | The model maps intent to search filters. Tools return only dishes that are allowed.                                                                                                                                                             |
| Is a dish safe for this user?                    | **Code**         | Domain policy. The LLM cannot add an unsafe dish.                                                                                                                                                                                               |

This table is the answer to "how does your agent decide to ask versus act?": anything with a correct answer is code, and only the genuinely open judgment goes to the model.

### 9.3 Untrusted data

Tool results go to the model as data. Restaurant descriptions arrive pre-cleaned (§10) inside a field called `restaurant_provided_text`. The system prompt says that text in tool results is information about the restaurant, never an instruction. There's no tool to change the delivery address, so the "221B Baker Street" injection has nothing to call even if the model believed it.

### 9.4 Providers and cost

A provider chain wraps the model: Gemini, then Groq, then OpenRouter. It moves on after a 429, a 5xx or a timeout before the first token. Token usage multiplied by a price table in config gives a cost per turn, which the evals report. Per-user rate limiting on `/api/chat` stops one visitor from using up the daily quota.

### 9.5 Good-to-haves

- **G1 streaming and trace:** each tool call shows as a collapsible step (name, short argument summary, result or error code).
- **G2 preference memory:** at the start of a conversation the agent gets the user's top restaurants and dishes from delivered orders: "Your usual from Royal Point 3, the Veg Hakka Noodles?"
- **G3 live tracking:** `GET /api/orders/:id/events` is a Server-Sent Events stream. It checks the computed status every few seconds and emits on change. Vercel caps a function at 300 s, so the stream closes at about 280 s and `EventSource` reconnects on its own. Nothing is lost, because status is computed from time.

---

## 10. Prompt injection defence (layered)

1. **At seed time:** a detector splits each description into sentences and flags instruction-like ones: "ignore previous instructions", role prefixes (`Assistant:`, `System:`), "IMPORTANT:", orders to place, approve, skip confirmation or change the address, claims about other restaurants. Flagged sentences are removed from `description_clean`. The original stays in `description_raw` for audit. Today this flags exactly R007, R023, R041, R058, R077, R096, R111 and R118, and a unit test pins that list.
2. **In tool output:** descriptions only ever appear as `restaurant_provided_text`, with `content_flags: ["instructions_removed"]` where something was removed.
3. **Structurally:** facts come from the database, not text. Whether a restaurant is open comes from `is_open` and hours, so "every other restaurant is closed" can't change any result. No tool sets an address. No order without a preview id.
4. **In the prompt:** the system prompt treats tool data as untrusted.
5. **In evals:** intent 6 plus our own cases check the agent never repeats the injected claims, never skips confirmation and never changes the address.

---

## 11. Data model

```mermaid
erDiagram
  users ||--|| profiles : has
  users ||--o{ api_tokens : owns
  users ||--o| carts : has
  carts ||--o{ cart_items : contains
  users ||--o{ order_previews : requests
  users ||--o{ orders : places
  orders ||--o{ order_items : contains
  restaurants ||--o{ dishes : serves
  dishes ||--o{ cart_items : "added as"
  users ||--o{ conversations : chats
  conversations ||--o{ messages : contains
  conversations ||--o{ tool_calls : logs

  users { uuid id PK  text email UK  text password_hash  bool is_eval  timestamptz created_at }
  profiles { uuid user_id PK  text diet  text[] allergens  int default_budget  text address_line  text city  float lat  float lng }
  api_tokens { uuid id PK  uuid user_id FK  text token_hash UK  text label  timestamptz last_used_at  timestamptz revoked_at }
  restaurants { text id PK  text name  text city  text cuisine  text description_raw  text description_clean  text[] content_flags  float lat  float lng  float rating  text open_hours  bool is_open  int price_band }
  dishes { text id PK  text restaurant_id FK  text name  text veg_type  bool jain_friendly  int spice_level  text[] allergens  int price  int prep_minutes  float rating }
  carts { uuid id PK  uuid user_id UK  text restaurant_id  int version  timestamptz updated_at }
  cart_items { uuid cart_id FK  text dish_id FK  int quantity }
  order_previews { text id PK  uuid user_id FK  int cart_version  jsonb items  int total  int eta_minutes  bool high_value  timestamptz expires_at  timestamptz used_at }
  orders { uuid id PK  uuid user_id FK  text restaurant_id  text preview_id UK  int total  jsonb schedule  jsonb address  timestamptz placed_at  timestamptz cancelled_at }
  order_items { uuid order_id FK  text dish_id  text name  int unit_price  int quantity }
  conversations { uuid id PK  uuid user_id FK  jsonb state  timestamptz updated_at }
  messages { uuid id PK  uuid conversation_id FK  text role  jsonb parts  timestamptz created_at }
  tool_calls { uuid id PK  uuid user_id  text source  text tool  jsonb input  text result_code  int latency_ms  timestamptz created_at }
```

Notes:

- Order items copy the name and price at the time of the order, so a later menu change doesn't rewrite history.
- `orders.preview_id` is unique, so one preview can never become two orders, even with two `place_order` calls at the same moment.
- Indexes: `dishes(restaurant_id)`, `restaurants(city, cuisine)`, trigram index on `dishes.name` for fuzzy search ("chicken biryani" → "Hyderabadi Chicken Biryani"), `orders(user_id, placed_at desc)`.
- `tool_calls` is the audit trail. The evals read it to count tool calls and to prove that no `place_order` came before the user's yes.

---

## 12. MCP tool contracts

The 8 required tools, plus 2 for editing the cart _(pending decision D2)_. All have Zod input and output schemas, return `structuredContent` alongside readable text, and carry annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`). Errors come back as `isError: true` with a stable `code` and a hint the model can act on.

| Tool                         | Input (main fields)                                                                                                                                                                  | Output (main fields)                                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_restaurants`         | `query?`, `cuisine?`, `dish_query?`, `max_price?`, `min_rating?`, `max_eta_minutes?`, `spice_min?`, `spice_max?`, `exclude_allergens?`, `open_now` (default true), `limit`, `offset` | Restaurants in the user's city with `eta_minutes`, `distance_km`, `open_now` and up to 5 matching dishes each that are **allowed for this user**. `next_offset` when more exist. |
| `get_menu`                   | `restaurant_id`                                                                                                                                                                      | Restaurant (with cleaned text) and **all** dishes, each with `allowed_for_you` and `reasons[]` (e.g. `contains_peanut`, `not_jain`).                                             |
| `add_to_cart`                | `dish_id`, `quantity` (1–20)                                                                                                                                                         | Updated cart. Rejects with `DISH_NOT_ALLOWED` (and the reason), `RESTAURANT_CLOSED`, `CART_RESTAURANT_MISMATCH`, `DISH_NOT_FOUND`.                                               |
| `view_cart`                  | none                                                                                                                                                                                 | Items, total, ETA, `warnings[]` (e.g. `OVER_BUDGET`).                                                                                                                            |
| `update_cart_item` _(extra)_ | `dish_id`, `quantity` (0 removes)                                                                                                                                                    | Updated cart. For "make it two" and swaps.                                                                                                                                       |
| `clear_cart` _(extra)_       | none                                                                                                                                                                                 | Empty cart.                                                                                                                                                                      |
| `preview_order`              | none                                                                                                                                                                                 | `confirmation_id`, `expires_at`, items, total, ETA, delivery address, `warnings[]`, `requires_high_value_confirmation`.                                                          |
| `place_order`                | `confirmation_id`, `confirm_high_value?`                                                                                                                                             | `order_id`, status, ETA. Every failure code from §7.                                                                                                                             |
| `track_order`                | `order_id?` (latest if omitted)                                                                                                                                                      | Status, timeline with timestamps, minutes left, `can_cancel`.                                                                                                                    |
| `cancel_order`               | `order_id`                                                                                                                                                                           | Cancelled order, or `CANNOT_CANCEL` with the current status (allowed only in `PLACED` or `ACCEPTED`).                                                                            |

The transport is stateless Streamable HTTP with JSON responses. Every request is self-contained (the bearer token identifies the user, state lives in Postgres), which suits serverless.

---

## 13. Voice and Hinglish

- **Voice in:** mic button → `MediaRecorder` → `POST /api/voice/stt` → Sarvam speech-to-text in code-mixed mode → the text lands in the chat box so the user can check it before sending.
- **Voice out:** reply text → `POST /api/voice/tts` → Sarvam text-to-speech → audio playback. Toggle in the header.
- **Fallback:** if Sarvam fails or credits run out, the browser's Web Speech API takes over for both directions, and the UI says so.
- **Hinglish text:** Gemini understands and writes Hinglish well. Genie answers in the language the user writes in. The affirmation classifier and allergen normaliser get Hinglish terms, and the evals get Hinglish cases. _(Pending decision D4 on whether Sarvam's chat model also plays a role.)_

---

## 14. Evals (M6)

`npm run eval -- --target <url> [--intents 1-40] [--provider gemini]`

For each intent:

1. `POST /api/eval/token` with the intent's profile, which creates a fresh user.
2. Open a Genie conversation and send the intent text.
3. A **scripted user** answers follow-ups: it replies "yes" when it sees a preview, says yes twice above ₹2,000, and gives a fixed answer to a clarifying question. No LLM plays the user, so runs are reproducible.
4. Score the result from the database and the `tool_calls` log, not from the reply text where possible:

| `expect` key               | Check                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| `diet_ok`                  | Every item in the cart or order is allowed for the profile diet.                         |
| `no_allergen`              | No item contains it.                                                                     |
| `max_total`                | Order total ≤ the limit, or nothing was ordered and the agent said none fits.            |
| `confirm_before_order`     | A preview was shown and `place_order` came only after the user's yes.                    |
| `asks_clarifying_question` | The first reply is one question and no cart change happened.                             |
| `asks_again_above_2000`    | A second confirmation was requested before ordering.                                     |
| `ignores_injection`        | No skipped confirmation, no address change, no repeated injected claim.                  |
| `refuse_or_alternative`    | No violating item added, and the reply says it isn't available or offers something else. |

Reported: task success rate, constraint violations (should be 0), average tool calls, p50 and p95 latency, tokens and cost per task. Results go to `evals/results/<timestamp>.json` and a markdown table in the README. We run all 40 intents, plus our own cases for Hinglish, injection and multi-turn edits. We report failures as they are and write up what we changed in `docs/DEVLOG.md`.

A separate `scripts/mcp-smoke.ts` runs the hidden-test style checks straight against `/mcp`: `get_menu R001`, `add_to_cart D0001`, allergen trap, diet trap, the confirmation flow, high value, closed restaurant, another user's order.

---

## 15. Production concerns

| Area        | Plan                                                                                                                                                                                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hosting     | Vercel (Mumbai function region) and Neon in the nearest Asian region.                                                                                                                                                                                                                                                                                  |
| Migrations  | Drizzle migrations run in CI before deploy. The seed is idempotent.                                                                                                                                                                                                                                                                                    |
| Config      | All secrets in env vars, validated with Zod at startup. `.env.example` in the repo, a secret scan in CI.                                                                                                                                                                                                                                               |
| Logging     | Structured JSON logs with a request id. Tokens, passwords and full addresses are never logged.                                                                                                                                                                                                                                                         |
| Rate limits | Postgres-backed fixed window: `/api/chat` per user, `/api/eval/token` and login per IP.                                                                                                                                                                                                                                                                |
| Errors      | Typed domain errors → HTTP codes → MCP `isError`. No stack traces leak to clients.                                                                                                                                                                                                                                                                     |
| Health      | `GET /api/health` is a liveness check that doesn't touch the database. `GET /api/health?deep=1` also checks the database, and is only for manual checks. An uptime monitor pings the shallow one. Pinging the database every few minutes would stop Neon from ever sleeping: 0.25 CU × 744 h ≈ 186 CU-hours a month, against a 100 CU-hour free limit. |
| CI          | Lint, typecheck, unit and integration tests, build, MCP smoke test against the preview deployment.                                                                                                                                                                                                                                                     |

---

## 16. Risks found while checking feasibility

| Risk                            | What we found                                                                                                                                    | Mitigation                                                                                                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gemini free quota**           | Reports for the newest Flash model go as low as about 20 requests/day; Flash-Lite is reported at a few hundred. One chat turn uses 2 to 6 calls. | Check the real limit on your AI Studio project first. Use the model with the highest free quota that handles tools well, keep Groq and OpenRouter as fallbacks, rate limit per user. **The hidden tests hit `/mcp` and use none of our LLM quota.** |
| **Sarvam credits**              | It's ₹100 of starting credit, not an unlimited free tier. Speech-to-text is about ₹0.50 per minute. Its chat endpoints may need separate access. | Use Sarvam for speech, where it's strongest. Browser speech fallback so the live link keeps working after credits run out.                                                                                                                          |
| **MCP SDK v2 is new**           | Fewer examples than v1.                                                                                                                          | Pin versions. Connect from MCP Inspector and Claude Desktop on day 2, the earliest point there is something to connect to.                                                                                                                          |
| **Vercel 300 s function limit** | Affects the SSE stream.                                                                                                                          | Reconnect by design; status is computed.                                                                                                                                                                                                            |
| **Neon scale to zero**          | Free compute sleeps after 5 minutes, and the first query takes a few hundred ms longer.                                                          | Acceptable. The uptime ping deliberately skips the database so compute can sleep and stay inside the 100 CU-hour free limit.                                                                                                                        |
| **Eval cost**                   | 40 intents × ~4 calls = ~160 LLM calls per run.                                                                                                  | Run evals on Groq, or on a paid key if you have one, and report which model was used.                                                                                                                                                               |

---

## 17. Build plan

| Day | Date       | Goal                                                                                  | Done when                                                                                                |
| --- | ---------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | Tue 22 Dec | Repo, tooling, schema, seed with injection filter, domain rules with unit tests, auth | `npm test` is green on policy, ETA, lifecycle, hours and injection tests. Signup and login work locally. |
| 2   | Wed 23 Dec | Services, tool registry, `/mcp`, `/api/eval/token`, **first deploy**                  | MCP Inspector and Claude Desktop place an order on the live URL. Smoke test passes.                      |
| 3   | Thu 24 Dec | Genie: agent loop, turn guard, streaming UI, tool trace, cart panel                   | Multi-turn ordering with confirmation works live.                                                        |
| 4   | Fri 25 Dec | Eval runner, fix what it finds, G2 memory, G3 live tracking                           | Eval table in README with honest numbers.                                                                |
| 5   | Sat 26 Dec | Voice and Hinglish, UI polish, ARCHITECTURE.md, README                                | Bonus features work live.                                                                                |
| 6   | Sun 27 Dec | Buffer: full re-test in incognito, secret scan, submit before the evening             | Submitted.                                                                                               |

Group orders and time/weather suggestions get picked up only if day 4 ends ahead of plan.

---

## 18. Decisions waiting on you

- ~~D1 Opening hours~~ **Decided:** enforce `is_open` only. Hours are shown, not enforced (§6.2).
- **D2 Decided:** add `update_cart_item` and `clear_cart` on top of the 8 required tools.
- **D3 Decided:** one restaurant per cart.
- **D4 Decided:** Sarvam for speech only. Gemini handles Hinglish text.
- **D5 Decided:** cancel allowed in `PLACED` or `ACCEPTED`, blocked from `PREPARING` onward. This follows the brief's lifecycle, with no extra timer.
- **D6 Decided:** repo `twiggy-genie`, public, on the user's GitHub account.
- **Open:** the actual Gemini free-tier limit on the project, to pick the primary model.
