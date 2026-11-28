import { pgTable, serial, text, timestamp, integer, real } from "drizzle-orm/pg-core";

// Single-row table holding the owner's public profile.
export const profile = pgTable("profile", {
  id: integer().primaryKey(),
  name: text().notNull().default("My Progress"),
  headline: text().notNull().default(""),
  bio: text().notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const goals = pgTable("goals", {
  id: serial().primaryKey(),
  title: text().notNull(),
  description: text().notNull().default(""),
  current: real().notNull().default(0),
  target: real().notNull().default(100),
  unit: text().notNull().default("%"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const updates = pgTable("updates", {
  id: serial().primaryKey(),
  goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
  note: text().notNull(),
  delta: real(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
