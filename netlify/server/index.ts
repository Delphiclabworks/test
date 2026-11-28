import type { Config, Context } from "@netlify/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { goals, profile, updates } from "../../db/schema.ts";

const COOKIE = "pb_session";
const SESSION_DAYS = 30;

// ---------- helpers ----------

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });

const bad = (message: string, status = 400) => json({ error: message }, status);

function adminPassword(): string | undefined {
  const p = process.env.ADMIN_PASSWORD;
  return p && p.length > 0 ? p : undefined;
}

function sign(value: string, key: string) {
  return createHmac("sha256", key).update(value).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function makeSession(key: string) {
  const exp = String(Date.now() + SESSION_DAYS * 86_400_000);
  return `${exp}.${sign(exp, key)}`;
}

function isAuthed(context: Context): boolean {
  const key = adminPassword();
  if (!key) return false;
  const raw = context.cookies.get(COOKIE);
  if (!raw) return false;
  const [exp, sig] = raw.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(exp, key));
}

function str(v: unknown, max: number, fallback = ""): string {
  if (typeof v !== "string") return fallback;
  return v.trim().slice(0, max);
}

function num(v: unknown): number | undefined {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function getProfile() {
  const [row] = await db.select().from(profile).where(eq(profile.id, 1));
  return row ?? { id: 1, name: "My Progress", headline: "", bio: "", updatedAt: null };
}

// ---------- handler ----------

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = req.method;

  try {
    // Public: everything visitors need to render the progress page.
    if (path === "/api/progress" && method === "GET") {
      const [p, g, u] = await Promise.all([
        getProfile(),
        db.select().from(goals).orderBy(asc(goals.sortOrder), asc(goals.id)),
        db.select().from(updates).orderBy(desc(updates.createdAt), desc(updates.id)).limit(100),
      ]);
      return json({ profile: p, goals: g, updates: u });
    }

    // ----- auth -----
    if (path === "/api/session" && method === "GET") {
      return json({ authed: isAuthed(context), configured: Boolean(adminPassword()) });
    }

    if (path === "/api/login" && method === "POST") {
      const key = adminPassword();
      if (!key) return bad("The admin password hasn't been set up for this site yet.", 503);
      const { password } = await body(req);
      if (typeof password !== "string" || !safeEqual(password, key)) {
        await new Promise((r) => setTimeout(r, 600)); // slow down guessing
        return bad("Wrong password.", 401);
      }
      context.cookies.set({
        name: COOKIE,
        value: makeSession(key),
        path: "/",
        httpOnly: true,
        secure: url.protocol === "https:",
        sameSite: "Strict",
        expires: Date.now() + SESSION_DAYS * 86_400_000,
      });
      return json({ ok: true });
    }

    if (path === "/api/logout" && method === "POST") {
      context.cookies.delete({ name: COOKIE, path: "/" });
      return json({ ok: true });
    }

    // ----- everything below requires the owner to be signed in -----
    if (!isAuthed(context)) return bad("Please sign in.", 401);

    if (path === "/api/profile" && method === "PUT") {
      const b = await body(req);
      const values = {
        name: str(b.name, 120) || "My Progress",
        headline: str(b.headline, 200),
        bio: str(b.bio, 2000),
        updatedAt: new Date(),
      };
      const [row] = await db
        .insert(profile)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: profile.id, set: values })
        .returning();
      return json(row);
    }

    if (path === "/api/goals" && method === "POST") {
      const b = await body(req);
      const title = str(b.title, 160);
      if (!title) return bad("A goal needs a title.");
      const target = num(b.target) ?? 100;
      if (target <= 0) return bad("The target must be greater than zero.");
      const [{ max }] = await db
        .select({ max: sql<number>`coalesce(max(${goals.sortOrder}), 0)` })
        .from(goals);
      const [row] = await db
        .insert(goals)
        .values({
          title,
          description: str(b.description, 1000),
          current: num(b.current) ?? 0,
          target,
          unit: str(b.unit, 24, "%"),
          sortOrder: Number(max) + 1,
        })
        .returning();
      return json(row, 201);
    }

    const goalMatch = path.match(/^\/api\/goals\/(\d+)$/);
    if (goalMatch) {
      const id = Number(goalMatch[1]);
      if (method === "PUT") {
        const b = await body(req);
        const set: Partial<typeof goals.$inferInsert> = { updatedAt: new Date() };
        if (b.title !== undefined) {
          const title = str(b.title, 160);
          if (!title) return bad("A goal needs a title.");
          set.title = title;
        }
        if (b.description !== undefined) set.description = str(b.description, 1000);
        if (b.unit !== undefined) set.unit = str(b.unit, 24);
        if (b.current !== undefined) {
          const c = num(b.current);
          if (c === undefined) return bad("Progress must be a number.");
          set.current = c;
        }
        if (b.target !== undefined) {
          const t = num(b.target);
          if (t === undefined || t <= 0) return bad("The target must be greater than zero.");
          set.target = t;
        }
        if (b.sortOrder !== undefined) {
          const s = num(b.sortOrder);
          if (s !== undefined) set.sortOrder = Math.round(s);
        }
        const [row] = await db.update(goals).set(set).where(eq(goals.id, id)).returning();
        return row ? json(row) : bad("Goal not found.", 404);
      }
      if (method === "DELETE") {
        await db.delete(goals).where(eq(goals.id, id));
        return json({ ok: true });
      }
    }

    if (path === "/api/updates" && method === "POST") {
      const b = await body(req);
      const note = str(b.note, 2000);
      if (!note) return bad("Write something for the update.");
      const goalId = num(b.goalId);
      const delta = num(b.delta);
      if (goalId !== undefined && delta !== undefined && delta !== 0) {
        const [g] = await db
          .update(goals)
          .set({ current: sql`${goals.current} + ${delta}`, updatedAt: new Date() })
          .where(eq(goals.id, goalId))
          .returning();
        if (!g) return bad("Goal not found.", 404);
      }
      const [row] = await db
        .insert(updates)
        .values({ note, goalId: goalId ?? null, delta: delta ?? null })
        .returning();
      return json(row, 201);
    }

    const updateMatch = path.match(/^\/api\/updates\/(\d+)$/);
    if (updateMatch && method === "DELETE") {
      await db.delete(updates).where(eq(updates.id, Number(updateMatch[1])));
      return json({ ok: true });
    }

    return bad("Not found.", 404);
  } catch (err) {
    console.error(err);
    return bad("Something went wrong on the server.", 500);
  }
};

export const config: Config = { path: "/api/*" };
