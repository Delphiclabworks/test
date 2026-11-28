// Local static preview server. The /api backend runs as a Netlify function
// backed by Netlify DB, which is unavailable here, so API calls return 503.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = import.meta.dirname;
const port = Number(process.env.PORT) || 3000;

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const routes = { "/": "index.html", "/admin": "admin.html", "/admin/": "admin.html" };
const allowed = new Set([".html", ".css", ".js", ".mjs", ".svg", ".png", ".ico"]);

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");

  if (pathname.startsWith("/api/")) {
    res.writeHead(503, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ error: "Backend unavailable in local preview (requires Netlify DB)" }));
    return;
  }

  const rel = routes[pathname] ?? normalize(decodeURIComponent(pathname)).replace(/^[/\\]+/, "");
  if (rel.includes("..") || rel.startsWith(".") || !allowed.has(extname(rel))) {
    res.writeHead(404).end("Not found");
    return;
  }

  try {
    const body = await readFile(join(root, rel));
    res.writeHead(200, { "content-type": types[extname(rel)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "0.0.0.0", () => console.log(`Preview server on http://localhost:${port}`));
