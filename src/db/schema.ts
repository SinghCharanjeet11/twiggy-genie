import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { OrderSchedule } from "../core/domain/lifecycle";
import { DIETS, VEG_TYPES } from "../core/domain/types";

export const dietEnum = pgEnum("diet", DIETS);
export const vegTypeEnum = pgEnum("veg_type", VEG_TYPES);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ── Accounts ────────────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  name: text("name").notNull(),
  /** Created by POST /api/eval/token. Eval users have no password and are pruned after 7 days. */
  isEval: boolean("is_eval").notNull().default(false),
  createdAt: createdAt(),
});

export const profiles = pgTable(
  "profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    diet: dietEnum("diet").notNull(),
    allergens: text("allergens")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    defaultBudget: integer("default_budget"),
    addressLine: text("address_line").notNull(),
    city: text("city").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("profiles_budget_positive", sql`${t.defaultBudget} IS NULL OR ${t.defaultBudget} > 0`),
  ],
);

/** Bearer tokens for MCP clients. Only the SHA-256 of the token is stored. */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    label: text("label").notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("api_tokens_user_idx").on(t.userId)],
);

// ── Catalogue (seeded from the dataset; ids kept as-is) ────────────────────

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    descriptionRaw: text("description_raw").notNull(),
    descriptionClean: text("description_clean").notNull(),
    contentFlags: text("content_flags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [
    index("restaurants_city_cuisine_idx").on(t.city, t.cuisine),
    index("restaurants_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
  ],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
  },
  (t) => [
    index("dishes_restaurant_idx").on(t.restaurantId),
    index("dishes_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    check("dishes_spice_range", sql`${t.spiceLevel} BETWEEN 0 AND 5`),
    check("dishes_price_positive", sql`${t.price} > 0`),
  ],
);

// ── Cart ────────────────────────────────────────────────────────────────────

/** One cart per user. `version` increases on every change; a preview pins one version. */
export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.dishId] }),
    check("cart_items_quantity_range", sql`${t.quantity} BETWEEN 1 AND 20`),
  ],
);

// ── Checkout ────────────────────────────────────────────────────────────────

export interface PreviewLine {
  dishId: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

export interface DeliveryAddress {
  line: string;
  city: string;
  lat: number;
  lng: number;
}

export const orderPreviews = pgTable(
  "order_previews",
  {
    /** The confirmation id handed to the client: "cnf_" + 128 random bits. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    cartVersion: integer("cart_version").notNull(),
    items: jsonb("items").$type<PreviewLine[]>().notNull(),
    total: integer("total").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    travelMinutes: integer("travel_minutes").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    address: jsonb("address").$type<DeliveryAddress>().notNull(),
    highValue: boolean("high_value").notNull(),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [index("order_previews_user_idx").on(t.userId)],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    /** Unique: one preview can never become two orders, even under concurrent calls. */
    previewId: text("preview_id")
      .notNull()
      .unique()
      .references(() => orderPreviews.id),
    total: integer("total").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    schedule: jsonb("schedule").$type<OrderSchedule>().notNull(),
    address: jsonb("address").$type<DeliveryAddress>().notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("orders_user_placed_idx").on(t.userId, t.placedAt.desc())],
);

/** Name and price are copied at order time so later menu edits don't rewrite history. */
export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull(),
    name: text("name").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.dishId] })],
);

// ── Genie conversations and the tool audit log ─────────────────────────────

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    state: jsonb("state").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("conversations_user_idx").on(t.userId, t.updatedAt.desc())],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    parts: jsonb("parts").$type<unknown[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

/** Every tool call from MCP, Genie or evals. Evals read this to prove ordering happened after "yes". */
export const toolCalls = pgTable(
  "tool_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id"),
    source: text("source").notNull(),
    tool: text("tool").notNull(),
    input: jsonb("input").$type<unknown>().notNull(),
    resultCode: text("result_code").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("tool_calls_user_idx").on(t.userId, t.createdAt)],
);

/** Fixed-window counters. Postgres-backed because serverless instances share no memory. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});
