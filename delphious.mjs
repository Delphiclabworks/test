#!/usr/bin/env node
// The Delphious Files — connector for Claude Code (Node 18+, no dependencies).
//
// Setup:  export DELPHIOUS_URL="https://your-site.netlify.app"
//         export DELPHIOUS_KEY="dlph_..."           (generate one in /admin)
//
// Usage:  node delphious.mjs --project the-complex --progress 40 --phase "Backend" --message "Auth flow done"
//         node delphious.mjs --project the-complex --delta 5 --message "Fixed map rendering"
//         node delphious.mjs --project the-complex --status blocked --message "Waiting on API access"
//         node delphious.mjs --list      (show projects)
//         node delphious.mjs --ping      (test the connection)

const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (!a.startsWith("--")) continue;
  const k = a.slice(2);
  const next = args[i + 1];
  if (next === undefined || next.startsWith("--")) opts[k] = true;
  else { opts[k] = next; i++; }
}

const base = (opts.url || process.env.DELPHIOUS_URL || "").replace(/\/+$/, "");
const key = opts.key || process.env.DELPHIOUS_KEY;
if (!base || !key) {
  console.error("Set DELPHIOUS_URL and DELPHIOUS_KEY (or pass --url and --key).");
  process.exit(1);
}

const headers = { authorization: `Bearer ${key}`, "content-type": "application/json" };

async function call(path, init = {}) {
  const res = await fetch(base + path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`✗ ${data.error || res.statusText} (${res.status})`);
    process.exit(1);
  }
  return data;
}

if (opts.ping) {
  const d = await call("/api/connector/ping");
  console.log(`✓ ${d.message} (key: ${d.connector})`);
} else if (opts.list) {
  const d = await call("/api/connector/projects");
  for (const p of d.projects) console.log(`${p.slug.padEnd(28)} ${String(p.progress).padStart(5)}%  ${p.status.padEnd(9)} ${p.phase}`);
} else {
  if (!opts.project || !opts.message) {
    console.error("Usage: node delphious.mjs --project <slug> --message \"...\" [--progress 0-100 | --delta n] [--phase ...] [--status ...]");
    process.exit(1);
  }
  const body = { project: opts.project, message: opts.message };
  for (const k of ["progress", "delta"]) if (opts[k] !== undefined) body[k] = Number(opts[k]);
  for (const k of ["phase", "status", "name", "description", "source"]) if (typeof opts[k] === "string") body[k] = opts[k];
  const d = await call("/api/connector/report", { method: "POST", body: JSON.stringify(body) });
  console.log(`✓ ${d.created ? "Opened new file" : "Reported"}: ${d.project.name} → ${d.project.progress}% [${d.project.status}]${d.project.phase ? " · " + d.project.phase : ""}`);
}
