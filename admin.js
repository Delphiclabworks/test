// The Delphious Files — operator console
const $ = (id) => document.getElementById(id);
let projects = [];
let logs = [];
let snippetProject = "the-complex";
let freshKey = null;

mountChrome();
$("brand").innerHTML = `${BRAND_MARK}<div><div class="brand-title">The <em>Delphious</em> Files</div><div class="brand-sub">Operator console</div></div>`;

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "content-type": "application/json", ...(opts.headers || {}) },
    body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/api/login") { show(false); throw new Error("Session expired — sign in again."); }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function show(authed) {
  $("login-view").hidden = authed;
  $("console-view").hidden = !authed;
  $("logout").hidden = !authed;
}

// ---------- auth ----------
$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("login-err").textContent = "";
  try {
    await api("/api/login", { method: "POST", body: { password: e.target.password.value } });
    e.target.reset();
    show(true);
    refresh();
  } catch (err) {
    $("login-err").textContent = err.message;
  }
});

$("logout").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" }).catch(() => {});
  show(false);
});

// ---------- projects ----------
const statusOptions = (cur) =>
  Object.entries(STATUS_LABEL).map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join("");

function projectCard(p, open) {
  const plogs = logs.filter((l) => l.projectId === p.id).slice(0, 6);
  return `<details class="panel pcard" data-id="${p.id}"${open ? " open" : ""}>
    <summary>
      <div><div class="code">${esc(p.codename || p.slug)}</div><h3>${esc(p.name)}</h3>
        <div style="margin-top:8px">${badge(p.status)} <span class="muted" style="font-size:12px;margin-left:8px">${esc(p.phase || "")}</span></div></div>
      ${gauge(p.progress)}
    </summary>

    <form class="edit">
      <div class="row">
        <label class="field"><span>Name</span><input name="name" value="${esc(p.name)}" required maxlength="160" /></label>
        <label class="field"><span>Codename</span><input name="codename" value="${esc(p.codename)}" maxlength="60" /></label>
        <label class="field"><span>Connector id (slug)</span><input name="slug" value="${esc(p.slug)}" maxlength="60" required /></label>
      </div>
      <div class="row">
        <label class="field"><span>Status</span><select name="status">${statusOptions(p.status)}</select></label>
        <label class="field"><span>Phase</span><input name="phase" value="${esc(p.phase)}" maxlength="120" /></label>
        <label class="field"><span>Order</span><input name="sortOrder" type="number" value="${p.sortOrder}" step="1" /></label>
      </div>
      <label class="field"><span>Progress</span>
        <div class="rng"><input type="range" name="progressR" min="0" max="100" step="1" value="${pct(p.progress)}" />
        <input class="input" name="progress" type="number" min="0" max="100" step="0.1" value="${pct(p.progress)}" /></div></label>
      <label class="field"><span>Briefing</span><textarea name="description" maxlength="2000">${esc(p.description)}</textarea></label>
      <div class="actions">
        <button class="btn solid" type="submit">Save file</button>
        <button class="btn danger sm" type="button" data-act="delete">Delete project</button>
      </div>
    </form>

    <hr />
    <form class="report">
      <div class="label" style="margin-bottom:8px">Post a field report</div>
      <label class="field"><span>Message</span><textarea name="message" required maxlength="4000" placeholder="What changed?" style="min-height:64px"></textarea></label>
      <div class="row">
        <label class="field"><span>Set progress % (optional)</span><input name="progress" type="number" min="0" max="100" step="0.1" /></label>
        <label class="field"><span>Phase (optional)</span><input name="phase" maxlength="120" /></label>
      </div>
      <button class="btn" type="submit">Transmit ›</button>
    </form>

    ${plogs.length ? `<hr /><div class="label">Recent reports</div><ul class="log">${plogs.map((l) => {
      const s = stamp(l.createdAt);
      return `<li><div class="ts">${s.time}<small>${s.date}</small></div><div><div class="msg">${esc(l.message)}</div>
        <div class="tags"><span class="src">via ${esc(l.source)}</span>${l.progress != null ? `<span>${pct(l.progress)}%</span>` : ""}
        <button class="btn ghost sm" type="button" data-act="del-log" data-log="${l.id}" style="padding:1px 8px">Remove</button></div></div></li>`;
    }).join("")}</ul>` : ""}
  </details>`;
}

function renderProjects() {
  const open = new Set([...document.querySelectorAll(".pcard[open]")].map((d) => d.dataset.id));
  $("pcount").textContent = `${projects.length} FILE${projects.length === 1 ? "" : "S"}`;
  $("plist").innerHTML = projects.length
    ? projects.map((p) => projectCard(p, open.has(String(p.id)))).join("")
    : `<div class="panel empty"><span class="crt">ARCHIVE EMPTY</span>Open a new file below.</div>`;
  renderSnippets();
}

$("plist").addEventListener("input", (e) => {
  const f = e.target.form;
  if (!f) return;
  if (e.target.name === "progressR") f.progress.value = e.target.value;
  if (e.target.name === "progress" && f.progressR) f.progressR.value = e.target.value;
});

$("plist").addEventListener("submit", async (e) => {
  e.preventDefault();
  const card = e.target.closest(".pcard");
  const id = card.dataset.id;
  const f = e.target;
  const btn = f.querySelector('[type="submit"]');
  btn.disabled = true;
  try {
    if (f.classList.contains("edit")) {
      await api(`/api/projects/${id}`, {
        method: "PUT",
        body: {
          name: f.name.value, codename: f.codename.value, slug: f.slug.value, status: f.status.value,
          phase: f.phase.value, sortOrder: f.sortOrder.value, progress: f.progress.value, description: f.description.value,
        },
      });
      toast("File saved.");
    } else {
      const body = { message: f.message.value };
      if (f.progress.value !== "") body.progress = f.progress.value;
      if (f.phase.value.trim()) body.phase = f.phase.value;
      await api(`/api/projects/${id}/logs`, { method: "POST", body });
      toast("Report transmitted.");
    }
    await refresh();
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

$("plist").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const card = b.closest(".pcard");
  try {
    if (b.dataset.act === "delete") {
      const p = projects.find((x) => String(x.id) === card.dataset.id);
      if (!confirm(`Delete "${p?.name}" and all of its reports? This can't be undone.`)) return;
      await api(`/api/projects/${card.dataset.id}`, { method: "DELETE" });
      toast("Project deleted.");
    } else if (b.dataset.act === "del-log") {
      if (!confirm("Remove this report from the log?")) return;
      await api(`/api/logs/${b.dataset.log}`, { method: "DELETE" });
      toast("Report removed.");
    }
    await refresh();
  } catch (err) {
    toast(err.message, true);
  }
});

$("new-project").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await api("/api/projects", {
      method: "POST",
      body: { name: f.name.value, codename: f.codename.value, status: f.status.value, phase: f.phase.value, progress: f.progress.value, description: f.description.value },
    });
    f.reset();
    toast("New file opened.");
    await refresh();
  } catch (err) {
    toast(err.message, true);
  }
});

// ---------- connector keys ----------
async function loadKeys() {
  const { keys } = await api("/api/keys");
  $("keys").innerHTML = keys.length
    ? keys.map((k) => `<div class="keyrow"><div><b style="font-weight:400;color:var(--g-hi)">${esc(k.label)}</b>
        <span class="muted"> · ${esc(k.prefix)}…</span><br><span class="muted" style="font-size:11px;letter-spacing:.12em">CREATED ${esc(when(k.createdAt)).toUpperCase()} · ${k.lastUsedAt ? "LAST USED " + esc(when(k.lastUsedAt)).toUpperCase() : "NEVER USED"}</span></div>
        <button class="btn danger sm" data-key="${k.id}">Revoke</button></div>`).join("")
    : `<p class="muted" style="font-size:13px">No keys yet. Generate one to connect Claude Code.</p>`;
}

$("keys").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-key]");
  if (!b || !confirm("Revoke this key? Anything using it will stop being able to report.")) return;
  try {
    await api(`/api/keys/${b.dataset.key}`, { method: "DELETE" });
    toast("Key revoked.");
    loadKeys();
  } catch (err) {
    toast(err.message, true);
  }
});

$("new-key").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const k = await api("/api/keys", { method: "POST", body: { label: e.target.label.value } });
    freshKey = k.key;
    $("newkey-slot").innerHTML = `<div class="newkey"><div class="label amber">New key — copy it now, it won't be shown again</div>
      <code id="fresh">${esc(k.key)}</code><button class="btn sm" type="button" data-copy="fresh">Copy key</button></div>`;
    renderSnippets();
    loadKeys();
  } catch (err) {
    toast(err.message, true);
  }
});

// ---------- setup snippets ----------
function renderSnippets() {
  const origin = location.origin;
  const key = freshKey || "<your-connector-key>";
  if (!projects.some((p) => p.slug === snippetProject) && projects[0]) snippetProject = projects[0].slug;
  const proj = projects.find((p) => p.slug === snippetProject);

  $("snip-env").textContent =
`# macOS / Linux (add to ~/.zshrc or ~/.bashrc)
export DELPHIOUS_URL="${origin}"
export DELPHIOUS_KEY="${key}"

# Windows PowerShell
setx DELPHIOUS_URL "${origin}"
setx DELPHIOUS_KEY "${key}"`;

  $("snip-claude").textContent =
`## Progress reporting — The Delphious Files
This repo is the project "${proj ? proj.name : snippetProject}" (connector id: ${snippetProject}) on The Delphious Files, a public progress site.
Whenever you finish a meaningful piece of work (a feature, a fix, a milestone, or the end of a session), send a progress report:

curl -sS -X POST "$DELPHIOUS_URL/api/connector/report" \\
  -H "Authorization: Bearer $DELPHIOUS_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"project":"${snippetProject}","progress":<overall % complete, 0-100>,"phase":"<current phase>","message":"<1-2 sentences on what changed>"}'

Rules: estimate overall progress honestly; set "status":"blocked" with a reason if stuck; keep messages public-safe — never include secrets, keys, credentials, file contents or personal details.`;

  $("snip-curl").textContent =
`curl -sS -X POST "${origin}/api/connector/report" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"project":"${snippetProject}","progress":25,"phase":"Foundations","message":"Core systems online."}'`;

  ["snip-env", "snip-claude", "snip-curl"].forEach((id) => {
    const wrap = $(id).parentElement;
    if (!wrap.querySelector("[data-copy]")) wrap.insertAdjacentHTML("afterbegin", `<button class="btn sm" type="button" data-copy="${id}">Copy</button>`);
  });

  let sel = $("snip-project");
  if (!sel) {
    $("snip-env").parentElement.previousElementSibling.insertAdjacentHTML("beforebegin",
      `<label class="field"><span>Project for these snippets</span><select id="snip-project"></select></label>`);
    sel = $("snip-project");
    sel.addEventListener("change", () => { snippetProject = sel.value; renderSnippets(); });
  }
  sel.innerHTML = projects.map((p) => `<option value="${esc(p.slug)}"${p.slug === snippetProject ? " selected" : ""}>${esc(p.name)} (${esc(p.slug)})</option>`).join("");
}

document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  try {
    await navigator.clipboard.writeText($(b.dataset.copy).textContent);
    toast("Copied to clipboard.");
  } catch {
    toast("Couldn't copy — select the text and copy it manually.", true);
  }
});

// ---------- boot ----------
async function refresh() {
  const data = await fetch("/api/feed", { cache: "no-store" }).then((r) => r.json());
  projects = data.projects || [];
  logs = data.logs || [];
  renderProjects();
}

(async () => {
  try {
    const s = await api("/api/session");
    if (!s.configured) {
      show(false);
      $("login-err").textContent = "The admin password hasn't been set up for this site yet.";
      return;
    }
    show(s.authed);
    if (s.authed) await refresh();
  } catch (err) {
    show(false);
    $("login-err").textContent = err.message;
  }
})();

// Load keys after a fresh login too
new MutationObserver(() => { if (!$("console-view").hidden) loadKeys().catch(() => {}); })
  .observe($("console-view"), { attributes: true, attributeFilter: ["hidden"] });
