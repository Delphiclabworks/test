import { pgTable, serial, text, timestamp, integer, real } from "drizzle-orm/pg-core";

// ---------- The Delphious Files ----------

// A project shown on the public "Progress" tab.
export const projects = pgTable("projects", {
  id: serial().primaryKey(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  codename: text().notNull().default(""),
  description: text().notNull().default(""),
  status: text().notNull().default("active"), // planning | active | blocked | paused | complete
  phase: text().notNull().default(""),
  progress: real().notNull().default(0), // 0-100
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Transmission log: every progress report, from Claude Code or the admin console.
export const projectLogs = pgTable("project_logs", {
  id: serial().primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  message: text().notNull(),
  progress: real(),
  status: text(),
  phase: text(),
  source: text().notNull().default("console"), // console | connector name
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Access keys for the connector. Only a SHA-256 hash of the key is stored.
export const connectorKeys = pgTable("connector_keys", {
  id: serial().primaryKey(),
  label: text().notNull(),
  prefix: text().notNull(),
  keyHash: text("key_hash").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at"),
});

// ---------- Legacy tables from the earlier progress board (no longer used, kept so no data is lost) ----------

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
