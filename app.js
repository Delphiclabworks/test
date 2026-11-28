// The Delphious Files — public terminal
const OSIRIS_LAYERS = [
  "maritime", "satellites", "cctv", "cctv_previews", "live_news", "earthquakes", "global_incidents",
  "day_night", "cables", "sdk_sea", "sdk_air", "sdk_naval", "wind_controls", "rain_controls",
];
const OSIRIS_URL = `https://osirisai.live/?layers=${OSIRIS_LAYERS.join(",")}`;

let state = { projects: [], logs: [] };
let lastTopLog = null;
let loaded = false;

const $ = (id) => document.getElementById(id);
const byId = () => Object.fromEntries(state.projects.map((p) => [p.id, p]));

// ---------- chrome ----------
mountChrome();
$("brand").innerHTML = `${BRAND_MARK}<div><h1 class="brand-title">The <em>Delphious</em> Files</h1><div class="brand-sub">Classified progress archive</div></div>`;
$("layers").innerHTML = OSIRIS_LAYERS.map((l) => `<li>${esc(l.replace(/_/g, " "))}</li>`).join("");
$("osiris-open").href = OSIRIS_URL;

// ---------- routing ----------
function route() {
  const [tab, sub] = (location.hash.replace(/^#/, "") || "status").split("/");
  const name = ["status", "progress", "osiris", "logs"].includes(tab) ? tab : "status";
  document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-current", t.dataset.tab === name ? "page" : "false"));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === `view-${name}`));
  if (name === "osiris" && !$("osiris-slot").firstChild) {
    $("osiris-slot").innerHTML = `<iframe src="${OSIRIS_URL}" title="Osiris global monitor" loading="lazy" allow="fullscreen; geolocation" referrerpolicy="no-referrer"></iframe>`;
  }
  if (name === "progress") renderProgress(sub ? decodeURIComponent(sub) : null);
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", route);

// ---------- renderers ----------
function logItem(l, showProject = true) {
  const p = byId()[l.projectId];
  const s = stamp(l.createdAt);
  const tags = [];
  if (showProject && p) tags.push(`<a href="#progress/${encodeURIComponent(p.slug)}">${esc(p.name)}</a>`);
  if (l.progress != null) tags.push(`<span>${pct(l.progress)}%</span>`);
  if (l.phase) tags.push(`<span>Phase: ${esc(l.phase)}</span>`);
  if (l.status) tags.push(`<span class="st-${esc(l.status)}">${esc(l.status)}</span>`);
  tags.push(`<span class="src">via ${esc(l.source)}</span>`);
  return `<li data-id="${l.id}"><div class="ts">${s.time}<small>${s.date}</small></div>
    <div><div class="msg">${esc(l.message)}</div><div class="tags">${tags.join("")}</div></div></li>`;
}

function emptyLog() {
  return `<li class="empty" style="display:block"><span class="crt">NO SIGNAL</span>No transmissions yet. Connect Claude Code from the operator console to start reporting.</li>`;
}

function renderStatus() {
  const ps = state.projects;
  const avg = ps.length ? ps.reduce((a, p) => a + pct(p.progress), 0) / ps.length : 0;
  const R = 130, C = 2 * Math.PI * R;
  let ticks = "";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2, on = i / 60 < avg / 100;
    ticks += `<line x1="${170 + Math.cos(a) * 152}" y1="${170 + Math.sin(a) * 152}" x2="${170 + Math.cos(a) * 164}" y2="${170 + Math.sin(a) * 164}" stroke="${on ? "#3dff96" : "rgba(61,255,150,.2)"}" stroke-width="3"/>`;
  }
  $("reactor").innerHTML = `
    <svg viewBox="0 0 340 340" fill="none" aria-hidden="true">
      ${ticks}
      <circle cx="170" cy="170" r="${R}" stroke="rgba(61,255,150,.12)" stroke-width="14"/>
      <circle class="arc-fill" cx="170" cy="170" r="${R}" stroke="#3dff96" stroke-width="14" stroke-dasharray="${C}"
        stroke-dashoffset="${C * (1 - avg / 100)}" transform="rotate(-90 170 170)"/>
      <g class="spin rev" style="transform-origin:170px 170px"><circle cx="170" cy="170" r="108" stroke="rgba(61,255,150,.5)" stroke-dasharray="30 10 2 10"/></g>
      <g class="spin fast" style="transform-origin:170px 170px"><circle cx="170" cy="170" r="96" stroke="rgba(89,243,255,.35)" stroke-dasharray="2 6"/></g>
      <circle cx="170" cy="170" r="84" stroke="rgba(61,255,150,.25)"/>
    </svg>
    <div class="readout"><div class="big">${Math.round(avg)}<small>%</small></div><div class="cap">Aggregate completion</div></div>`;

  const active = ps.filter((p) => p.status === "active").length;
  const done = ps.filter((p) => p.status === "complete").length;
  const blocked = ps.filter((p) => p.status === "blocked").length;
  const last = state.logs[0];
  $("core-list").innerHTML = `
    <div><span class="label">Files on record</span><span>${ps.length}</span></div>
    <div><span class="label">Last transmission</span><span>${last ? when(last.createdAt) : "—"}</span></div>
    <div><span class="label">Alerts</span><span class="${blocked ? "amber" : ""}">${blocked ? `${blocked} blocked` : "None"}</span></div>`;

  $("stats").innerHTML = [
    [ps.length, "Projects"], [active, "Active"], [done, "Complete"], [state.logs.length, "Transmissions"],
  ].map(([v, k]) => `<div class="stat"><div class="v">${String(v).padStart(2, "0")}</div><div class="k">${k}</div></div>`).join("");

  const f = ps.find((p) => p.slug === "the-complex") || ps[0];
  if (!f) {
    $("feature").innerHTML = `<div class="empty"><span class="crt">ARCHIVE EMPTY</span>No project files yet.</div>`;
  } else {
    const fl = state.logs.find((l) => l.projectId === f.id);
    $("feature").innerHTML = `
      <div class="panel-head">Priority File<span class="rule"></span><span class="meta">${esc(f.codename || f.slug.toUpperCase())}</span></div>
      <div class="feature-body">
        <div>
          ${badge(f.status)}
          <h2>${esc(f.name)}</h2>
          <p>${esc(f.description || "No briefing on file.")}</p>
        </div>
        <a class="btn" href="#progress/${encodeURIComponent(f.slug)}">Open dossier ›</a>
      </div>
      ${seg(f.progress, f.status)}
      <div class="seg-meta"><span>PHASE: <b>${esc(f.phase || "—")}</b></span><span><b>${pct(f.progress)}%</b> // ${fl ? "UPDATED " + esc(when(fl.createdAt)).toUpperCase() : "AWAITING DATA"}</span></div>`;
  }

  $("recent-log").innerHTML = state.logs.length ? state.logs.slice(0, 5).map((l) => logItem(l)).join("") : emptyLog();
}

function renderProgress(slug) {
  const list = $("progress-list"), detail = $("progress-detail");
  if (!loaded) return;
  const p = slug && state.projects.find((x) => x.slug === slug);
  if (slug && !p) {
    list.hidden = true; detail.hidden = false;
    detail.innerHTML = `<a class="btn ghost sm back" href="#progress">‹ All files</a><div class="panel empty"><span class="crt">FILE NOT FOUND</span>No project with the id “${esc(slug)}”.</div>`;
    return;
  }
  if (p) {
    list.hidden = true; detail.hidden = false;
    const logs = state.logs.filter((l) => l.projectId === p.id);
    detail.innerHTML = `
      <a class="btn ghost sm back" href="#progress">‹ All files</a>
      <div class="dossier">
        <div class="panel">
          <div class="panel-head">Dossier<span class="rule"></span><span class="meta">${esc(p.codename || "FILE #" + String(p.id).padStart(3, "0"))}</span></div>
          ${badge(p.status)}
          <h2>${esc(p.name)}</h2>
          <p style="max-width:65ch;opacity:.9;white-space:pre-wrap">${esc(p.description || "No briefing on file.")}</p>
          <div class="kv">
            <div><div class="label">Phase</div><div class="v">${esc(p.phase || "—")}</div></div>
            <div><div class="label">Last update</div><div class="v">${esc(when(p.updatedAt))}</div></div>
            <div><div class="label">Reports</div><div class="v">${logs.length}</div></div>
          </div>
          ${seg(p.progress, p.status)}
          <div class="seg-meta"><span>COMPLETION</span><span><b>${pct(p.progress)}%</b></span></div>
        </div>
        <div class="panel" style="display:grid;place-items:center;text-align:center">
          <div style="transform:scale(2.2);margin:70px 0">${gauge(p.progress)}</div>
          <div class="label">File id: ${esc(p.slug)}</div>
        </div>
      </div>
      <div class="panel" style="margin-top:20px">
        <div class="panel-head">Field Reports<span class="rule"></span><span class="meta">${logs.length} ENTRIES</span></div>
        <ul class="log">${logs.length ? logs.map((l) => logItem(l, false)).join("") : emptyLog()}</ul>
      </div>`;
    return;
  }
  list.hidden = false; detail.hidden = true;
  $("proj-count").textContent = `${state.projects.length} FILE${state.projects.length === 1 ? "" : "S"}`;
  if (!state.projects.length) {
    $("proj-grid").innerHTML = `<div class="panel empty" style="grid-column:1/-1"><span class="crt">ARCHIVE EMPTY</span>Projects appear here once they're added in the operator console or reported by Claude Code.</div>`;
    return;
  }
  $("proj-grid").innerHTML = state.projects.map((p, i) => {
    const last = state.logs.find((l) => l.projectId === p.id);
    return `<a class="panel proj" href="#progress/${encodeURIComponent(p.slug)}" style="text-decoration:none;animation-delay:${i * 70}ms">
      <div>
        <div class="code">${esc(p.codename || "FILE #" + String(p.id).padStart(3, "0"))}</div>
        <h3>${esc(p.name)}</h3>
        ${badge(p.status)}
      </div>
      ${gauge(p.progress)}
      <div class="full">
        <p>${esc(p.description || "No briefing on file.")}</p>
        ${seg(p.progress, p.status)}
        <div class="seg-meta"><span>PHASE: <b>${esc(p.phase || "—")}</b></span><span>${esc(when(p.updatedAt)).toUpperCase()}</span></div>
        <div class="last">${last ? `<b>›</b> ${esc(last.message)}` : "Awaiting first transmission"}</div>
      </div>
    </a>`;
  }).join("");
}

function renderLogs() {
  $("log-count").textContent = `${state.logs.length} ENTRIES`;
  $("all-log").innerHTML = state.logs.length ? state.logs.map((l) => logItem(l)).join("") : emptyLog();
}

function renderAll() {
  renderStatus();
  renderLogs();
  const [tab, sub] = (location.hash.replace(/^#/, "") || "status").split("/");
  if (tab === "progress") renderProgress(sub ? decodeURIComponent(sub) : null);
  else renderProgress(null);
  const p = state.projects;
  $("ticker").textContent = p.length
    ? p.map((x) => `${x.name.toUpperCase()} :: ${pct(x.progress)}% :: ${(x.phase || x.status).toUpperCase()}`).join("   ///   ") + "   ///   THE DELPHIOUS FILES — LIVE"
    : "THE DELPHIOUS FILES — AWAITING TRANSMISSIONS";
}

// ---------- live feed ----------
let incomingTimer;
function announce(log) {
  const p = byId()[log.projectId];
  $("incoming-msg").textContent = `${p ? p.name + ": " : ""}${log.message}`;
  $("incoming").classList.add("show");
  clearTimeout(incomingTimer);
  incomingTimer = setTimeout(() => $("incoming").classList.remove("show"), 5000);
}

async function load() {
  try {
    const res = await fetch("/api/feed", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const top = data.logs[0]?.id ?? null;
    const fresh = loaded && top !== null && top !== lastTopLog;
    state = data;
    loaded = true;
    renderAll();
    if (fresh) {
      announce(data.logs[0]);
      document.querySelectorAll(`.log li[data-id="${top}"]`).forEach((li) => li.classList.add("new"));
    }
    lastTopLog = top;
    $("live-dot").classList.remove("off");
    $("live-text").textContent = "UPLINK LIVE";
    $("sync").textContent = `Last sync ${stamp(data.serverTime).time}`;
  } catch {
    $("live-dot").classList.add("off");
    $("live-text").textContent = "SIGNAL LOST";
    if (!loaded) {
      $("feature").innerHTML = `<div class="empty"><span class="crt">SIGNAL LOST</span>Couldn't reach the archive. Retrying…</div>`;
    }
  }
}

route();
load();
setInterval(() => { if (!document.hidden) load(); }, 15000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
