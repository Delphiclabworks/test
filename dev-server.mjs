#!/usr/bin/env node
// Local static preview server. The /api/* backend runs as a Netlify function
// backed by Netlify DB, which is not available outside Netlify, so API calls
// return 503 and the UI shows its offline state.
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
};

const publicFiles = new Set(["index.html", "admin.html", "app.js", "admin.js", "shared.js", "styles.css"]);
const routes = { "/": "index.html", "/admin": "admin.html", "/connector/delphious.mjs": "delphious.mjs" };

createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname).replace(/(.)\/+$/, "$1");

  if (pathname.startsWith("/api/")) {
    res.writeHead(503, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ error: "API unavailable in local preview (requires Netlify DB)." }));
    return;
  }

  const file = routes[pathname] ?? normalize(pathname.slice(1));
  if (!routes[pathname] && !publicFiles.has(file)) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
    return;
  }

  try {
    const body = await readFile(join(root, file));
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`Preview server listening on http://localhost:${port}`);
});
