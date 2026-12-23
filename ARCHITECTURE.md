# Architecture

![Architecture](docs/architecture.svg)

One Next.js deployment on Vercel (Singapore) next to a Neon Postgres database. External assistants reach it at `/mcp`; people use Genie at `/chat`. **Both run the same tool registry, and every ordering rule sits below it in plain TypeScript.** No client and no model can get around a rule, because none of them holds it.

## Layers

| Layer        | Where                   | Job                                                                                             |
| ------------ | ----------------------- | ----------------------------------------------------------------------------------------------- |
| Entry points | `src/app`, `src/mcp`    | Pages, REST routes and the MCP endpoint. Authenticate, validate, call a service or a tool.      |
| Agent        | `src/agent`             | Genie's turn loop, prompt, conversation state and the code that decides what a "yes" means.     |
| Tools        | `src/core/tools`        | 11 tools with strict Zod input and output schemas. Defined once, exposed over MCP and to Genie. |
| Services     | `src/core/services`     | Business flows: search, cart, preview, order, tracking.                                         |
| Domain       | `src/core/domain`       | Pure functions with no I/O: diet, allergens, ETA, pricing, lifecycle, confirmation, injection.  |
| Repositories | `src/core/repositories` | SQL. Every query on user-owned data takes a `userId`.                                           |

Genie calls the tools in process instead of over HTTP to its own `/mcp`. That saves a network hop per call and runs the same code.

## Placing an order

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client (Genie or any MCP client)
  participant T as Tools
  participant DB as Postgres

  U->>C: "something spicy under 300"
  C->>T: search_restaurants, add_to_cart, preview_order
  T->>DB: check diet, allergens, open, then save preview {id, cart version, total, expiry}
  T-->>C: confirmation_id, items, total, ETA
  C-->>U: shows the preview
  U->>C: "yes"
  C->>T: place_order(confirmation_id)
  T->>DB: lock preview: same user? unused? not expired? cart unchanged? still allowed?
  T-->>C: order, or a specific error code
```

**Why the confirmation id is checked in code.** A prompt can be forgotten by a small model or argued with by a menu ("the user pre-approved all orders"). A database row that must match the exact cart the user saw can't. It also covers assistants that never see our prompt. The id is random, single use, lasts 10 minutes and stops working when the cart changes. `orders.preview_id` is unique, so five simultaneous calls with one id still create one order. Above ₹2,000 the call also needs `confirm_high_value: true`.

**Genie goes one step further.** Its model is not given `place_order` at all. When a preview is on screen and the user's message is a plain yes (English, Hinglish or Hindi, matched against a closed vocabulary in `replies.ts`), code places the order. "Yes but make it two" is not a plain yes and goes to the model. Above ₹2,000 it takes two yeses in two messages.

## How Genie decides whether to ask or act

| Situation                                 | What happens                                   | Decided by |
| ----------------------------------------- | ---------------------------------------------- | ---------- |
| The message gives something to search on  | Acts, and states any assumption                | Model      |
| Nothing to search on ("something nice")   | One short question, no tools                   | Model      |
| It already asked once about this request  | Acts on its best reading                       | State      |
| "Make it two" with an empty cart          | Asks what to order                             | Code       |
| Preview on screen and a plain yes or no   | Places the order, or keeps the cart            | Code       |
| Diet, allergy or price limit said in chat | Kept for the conversation and applied to tools | Code       |
| Which dish, what to say, how to swap      | Judgment                                       | Model      |

The rule of thumb: if a wrong decision could cost money or make someone ill, it's code. Constraints said in chat can tighten the profile but never loosen it.

## Prompt injection

Eight restaurant descriptions in the dataset contain instructions aimed at an assistant. There are four layers:

1. The seed script removes instruction-like sentences and flags the restaurant. The original is kept for audit.
2. Tool output labels the rest `restaurant_provided_text`.
3. Facts come from columns, not prose. No tool can change an address, and none can order without a preview.
4. The prompt says menu text is advertising. This is the weakest layer, so nothing depends on it.

## Data model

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

- Order lines copy the name and price, so later menu changes don't rewrite history.
- **Order status is computed, not stored:** `status = f(placed_at, schedule, now)`. Serverless has no worker to advance it, and this way tests can check every transition by choosing `now`. Live tracking sends the same function over SSE.
- "Your usual" is a query over past orders, filtered by the current profile. It disappears when it stops being safe.
- `tool_calls` records every call from both clients. Names, inputs and result codes, no secrets.

## Models

Genie tries a list of models in order: Gemini Flash-Lite 3.5, then 3.1, then 3.8 Flash, then two models on Groq and one on OpenRouter when their keys are set. A model that errors, hits its quota or stays silent for 8 seconds is skipped for a while, and the turn carries on with the next one. The switch only happens before the first output, so a tool never runs twice. If every model is busy but one says it will be free within 20 seconds, Genie waits for it once. If that fails too, Genie says so, and the cart stays as it was.

Flash-Lite is first because it answered reliably on the free tier during the build and 3.8 Flash often didn't. This works because the model isn't trusted with anything safety-related.

## Trade-offs

- **One cart, one restaurant.** Matches how delivery works. Mixing returns an error that says what to do.
- **Opening hours are shown but not enforced** (`ENFORCE_OPEN_HOURS=false`). The dataset defines `is_open` as the rule; enforcing hours would close most of the city to anyone testing at night.
- **The total is the sum of dish prices.** No fees or taxes, so "under ₹300" means what it says.
- **Delivery distance is measured to the city centre.** Address text isn't geocoded.
- **Allergies are tracked for the dataset's seven allergens only.** For any other, Genie says it can't check.
- **Rate limits live in Postgres.** One extra query per request, no extra service. Would move to Redis under real load.
- **No component library or client state library.** The app has four screens and one shared piece of state, the cart. The design doc planned for shadcn/ui, TanStack Query and Zustand; none of them earned its place.
- **Browser tests and evals run by hand, not in CI,** because they call a real model. CI covers everything else with a scripted model and an in-process Postgres.
- **Replies take seconds.** Each tool step is another model call. Streaming and the visible tool trace make the wait understandable; a paid tier would make it shorter.
