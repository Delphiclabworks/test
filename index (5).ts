import type { Config, Context } from "@netlify/server";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { connectorKeys, projectLogs, projects } from "../../db/schema.ts";

const COOKIE = "dlph_session";
const SESSION_DAYS = 30;
const STATUSES = ["planning", "active", "blocked", "paused", "complete"] as const;

// ---------- helpers ----------

const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "cache-control": "no-store", "access-control-allow-origin": "*" },
  });

const bad = (message: string, status = 400) => json({ error: message }, status);

function adminPassword(): string | undefined {
  const p = process.env.ADMIN_PASSWORD;
  return p && p.length > 0 ? p : undefined;
}

const sign = (value: string, key: string) =>
  createHmac("sha256", key).update(value).digest("base64url");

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

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

function str(v: unknown, max: number, fallback = ""): string {
  if (typeof v !== "string") return fallback;
  return v.trim().slice(0, max);
}

function num(v: unknown): number | undefined {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));

function status(v: unknown): string | undefined {
  const s = str(v, 20).toLowerCase();
  return (STATUSES as readonly string[]).includes(s) ? s : undefined;
}

function slugify(v: string) {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function nextSort() {
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${projects.sortOrder}), 0)` })
    .from(projects);
  return Number(max) + 1;
}

async function findProject(ref: string) {
  const slug = slugify(ref);
  if (!slug) return undefined;
  const [row] = await db.select().from(projects).where(eq(projects.slug, slug));
  return row;
}

type Report = {
  progress?: number;
  delta?: number;
  status?: string;
  phase?: string;
  message: string;
  source: string;
};

// Applies a progress report to a project and records it in the transmission log.
async function applyReport(projectId: number, r: Report) {
  const set: Partial<typeof projects.$inferInsert> = { updatedAt: new Date() };
  if (r.progress !== undefined) set.progress = clampPct(r.progress);
  else if (r.delta !== undefined)
    set.progress = sql`least(100, greatest(0, ${projects.progress} + ${r.delta}))` as unknown as number;
  if (r.status) set.status = r.status;
  else if (r.progress !== undefined && r.progress >= 100) set.status = "complete";
  if (r.phase !== undefined) set.phase = r.phase;

  const [project] = await db.update(projects).set(set).where(eq(projects.id, projectId)).returning();
  if (!project) return undefined;
  const [log] = await db
    .insert(projectLogs)
    .values({
      projectId,
      message: r.message,
      progress: project.progress,
      status: project.status,
      phase: r.phase ?? null,
      source: r.source,
    })
    .returning();
  return { project, log };
}

function readReport(b: Record<string, unknown>, defaultSource: string): Report | string {
  const message = str(b.message ?? b.note ?? b.update, 4000);
  if (!message) return "Include a `message` describing what changed.";
  const progress = num(b.progress ?? b.percent);
  const delta = num(b.delta);
  if (b.status !== undefined && b.status !== "" && !status(b.status))
    return `Status must be one of: ${STATUSES.join(", ")}.`;
  return {
    message,
    progress,
    delta,
    status: status(b.status),
    phase: b.phase !== undefined ? str(b.phase, 120) : undefined,
    source: str(b.source, 60) || defaultSource,
  };
}

// ---------- handler ----------

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = req.method;

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "authorization, content-type",
      },
    });
  }

  try {
    // ===== Public feed =====
    if (path === "/api/feed" && method === "GET") {
      const [p, logs] = await Promise.all([
        db.select().from(projects).orderBy(asc(projects.sortOrder), asc(projects.id)),
        db
          .select({
            id: projectLogs.id,
            projectId: projectLogs.projectId,
            message: projectLogs.message,
            progress: projectLogs.progress,
            status: projectLogs.status,
            phase: projectLogs.phase,
            source: projectLogs.source,
            createdAt: projectLogs.createdAt,
          })
          .from(projectLogs)
          .orderBy(desc(projectLogs.createdAt), desc(projectLogs.id))
          .limit(150),
      ]);
      return json({ projects: p, logs, serverTime: new Date().toISOString() });
    }

    // ===== Connector (Claude Code) — authenticated with a connector key =====
    if (path.startsWith("/api/connector")) {
      const auth = req.headers.get("authorization") ?? "";
      const token = auth.replace(/^Bearer\s+/i, "").trim() || req.headers.get("x-delphious-key")?.trim() || "";
      if (!token) return bad("Missing connector key. Send it as `Authorization: Bearer <key>`.", 401);
      const [key] = await db.select().from(connectorKeys).where(eq(connectorKeys.keyHash, hashKey(token)));
      if (!key) return bad("Connector key not recognised (it may have been revoked).", 401);
      await db.update(connectorKeys).set({ lastUsedAt: new Date() }).where(eq(connectorKeys.id, key.id));

      if (path === "/api/connector" || path === "/api/connector/ping") {
        return json({ ok: true, connector: key.label, message: "Link established. The Delphious Files is receiving." });
      }

      if (path === "/api/connector/projects" && method === "GET") {
        const rows = await db.select().from(projects).orderBy(asc(projects.sortOrder), asc(projects.id));
        return json({
          projects: rows.map((p) => ({ slug: p.slug, name: p.name, status: p.status, phase: p.phase, progress: p.progress })),
        });
      }

      if (path === "/api/connector/report" && method === "POST") {
        const b = await body(req);
        const ref = str(b.project ?? b.slug, 160);
        if (!ref || !slugify(ref)) return bad("Include `project` (the project's slug or name, e.g. \"the-complex\").");
        const report = readReport(b, key.label);
        if (typeof report === "string") return bad(report);

        let project = await findProject(ref);
        let created = false;
        if (!project) {
          // Unknown project: open a new file for it so Claude Code can start tracking new work.
          const name = str(b.name, 160) || ref;
          [project] = await db
            .insert(projects)
            .values({
              slug: slugify(ref),
              name,
              description: str(b.description, 2000),
              status: report.status ?? "active",
              phase: report.phase ?? "",
              sortOrder: await nextSort(),
            })
            .returning();
          created = true;
        }
        const result = await applyReport(project.id, report);
        return json({ ok: true, created, project: result?.project, log: result?.log }, created ? 201 : 200);
      }

      return bad("Unknown connector route. Use POST /api/connector/report.", 404);
    }

    // ===== Admin auth =====
    if (path === "/api/session" && method === "GET") {
      return json({ authed: isAuthed(context), configured: Boolean(adminPassword()) });
    }

    if (path === "/api/login" && method === "POST") {
      const key = adminPassword();
      if (!key) return bad("The admin password hasn't been set up for this site yet.", 503);
      const { password } = await body(req);
      if (typeof password !== "string" || !safeEqual(password, key)) {
        await new Promise((r) => setTimeout(r, 600));
        return bad("Access denied.", 401);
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

    // ===== Everything below requires the owner to be signed in =====
    if (!isAuthed(context)) return bad("Please sign in.", 401);

    // --- projects ---
    if (path === "/api/projects" && method === "POST") {
      const b = await body(req);
      const name = str(b.name, 160);
      if (!name) return bad("A project needs a name.");
      const slug = slugify(str(b.slug, 60) || name);
      if (!slug) return bad("The project name needs at least one letter or number.");
      if (await findProject(slug)) return bad(`A project with the slug "${slug}" already exists.`, 409);
      const [row] = await db
        .insert(projects)
        .values({
          slug,
          name,
          codename: str(b.codename, 60),
          description: str(b.description, 2000),
          status: status(b.status) ?? "planning",
          phase: str(b.phase, 120),
          progress: clampPct(num(b.progress) ?? 0),
          sortOrder: await nextSort(),
        })
        .returning();
      return json(row, 201);
    }

    const projectMatch = path.match(/^\/api\/projects\/(\d+)$/);
    if (projectMatch) {
      const id = Number(projectMatch[1]);
      if (method === "PUT") {
        const b = await body(req);
        const set: Partial<typeof projects.$inferInsert> = { updatedAt: new Date() };
        if (b.name !== undefined) {
          const name = str(b.name, 160);
          if (!name) return bad("A project needs a name.");
          set.name = name;
        }
        if (b.slug !== undefined) {
          const slug = slugify(str(b.slug, 60));
          if (!slug) return bad("The slug needs at least one letter or number.");
          const existing = await findProject(slug);
          if (existing && existing.id !== id) return bad(`Another project already uses "${slug}".`, 409);
          set.slug = slug;
        }
        if (b.codename !== undefined) set.codename = str(b.codename, 60);
        if (b.description !== undefined) set.description = str(b.description, 2000);
        if (b.phase !== undefined) set.phase = str(b.phase, 120);
        if (b.status !== undefined) {
          const s = status(b.status);
          if (!s) return bad(`Status must be one of: ${STATUSES.join(", ")}.`);
          set.status = s;
        }
        if (b.progress !== undefined) {
          const p = num(b.progress);
          if (p === undefined) return bad("Progress must be a number.");
          set.progress = clampPct(p);
        }
        if (b.sortOrder !== undefined) {
          const s = num(b.sortOrder);
          if (s !== undefined) set.sortOrder = Math.round(s);
        }
        const [row] = await db.update(projects).set(set).where(eq(projects.id, id)).returning();
        return row ? json(row) : bad("Project not found.", 404);
      }
      if (method === "DELETE") {
        await db.delete(projects).where(eq(projects.id, id));
        return json({ ok: true });
      }
    }

    const logPost = path.match(/^\/api\/projects\/(\d+)\/logs$/);
    if (logPost && method === "POST") {
      const report = readReport(await body(req), "console");
      if (typeof report === "string") return bad(report);
      const result = await applyReport(Number(logPost[1]), report);
      return result ? json(result, 201) : bad("Project not found.", 404);
    }

    const logDel = path.match(/^\/api\/logs\/(\d+)$/);
    if (logDel && method === "DELETE") {
      await db.delete(projectLogs).where(eq(projectLogs.id, Number(logDel[1])));
      return json({ ok: true });
    }

    // --- connector keys ---
    if (path === "/api/keys" && method === "GET") {
      const rows = await db
        .select({
          id: connectorKeys.id,
          label: connectorKeys.label,
          prefix: connectorKeys.prefix,
          createdAt: connectorKeys.createdAt,
          lastUsedAt: connectorKeys.lastUsedAt,
        })
        .from(connectorKeys)
        .orderBy(desc(connectorKeys.createdAt));
      return json({ keys: rows });
    }

    if (path === "/api/keys" && method === "POST") {
      const b = await body(req);
      const label = str(b.label, 60) || "claude-code";
      const raw = `dlph_${randomBytes(24).toString("base64url")}`;
      const [row] = await db
        .insert(connectorKeys)
        .values({ label, prefix: raw.slice(0, 10), keyHash: hashKey(raw) })
        .returning({ id: connectorKeys.id, label: connectorKeys.label, prefix: connectorKeys.prefix });
      // The full key is returned exactly once; only its hash is stored.
      return json({ ...row, key: raw }, 201);
    }

    const keyDel = path.match(/^\/api\/keys\/(\d+)$/);
    if (keyDel && method === "DELETE") {
      await db.delete(connectorKeys).where(eq(connectorKeys.id, Number(keyDel[1])));
      return json({ ok: true });
    }

    return bad("Not found.", 404);
  } catch (err) {
    console.error(err);
    return bad("Something went wrong on the server.", 500);
  }
};

export const config: Config = { path: "/api/*" };
