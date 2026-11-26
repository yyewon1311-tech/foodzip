import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const profiles = sqliteTable("profiles", {
  owner: text("owner").primaryKey(),
  profile: text("profile").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const schedules = sqliteTable("schedules", {
  owner: text("owner").primaryKey(),
  enabled: integer("enabled").notNull().default(0),
  days: text("days").notNull(),
  time: text("time").notNull(),
  subscriptionId: text("subscription_id"),
  revision: integer("revision").notNull().default(1),
  updatedAt: text("updated_at").notNull(),
});
export const deliveries = sqliteTable("deliveries", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  day: text("day").notNull(),
  revision: integer("revision").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  status: text("status").notNull(),
  leaseUntil: integer("lease_until").notNull().default(0),
  providerId: text("provider_id"),
  updatedAt: text("updated_at").notNull(),
});
export const integrationState = sqliteTable("integration_state", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
});
