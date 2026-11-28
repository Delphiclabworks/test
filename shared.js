// Helpers shared by the public terminal and the admin console.
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function pct(n) {
  const v = Math.max(0, Math.min(100, Number(n) || 0));
  return Math.round(v * 10) / 10;
}

function when(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 45) return "just now";
  if (diff < 3600) return `${Math.max(1, Math.floor(diff / 60))}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function stamp(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return {
    time: `${p(d.getHours())}:${p(d.getMinutes())}`,
    date: `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`,
  };
}

// 25-block vault meter
function seg(value, status) {
  const on = Math.round(pct(value) / 4);
  const cls = status === "blocked" ? "red" : status === "paused" ? "amber" : "";
  let html = `<div class="seg ${cls}" role="img" aria-label="${pct(value)} percent">`;
  for (let i = 0; i < 25; i++) html += `<i class="${i < on ? "on" : ""}${i === on - 1 && pct(value) < 100 ? " tip" : ""}"></i>`;
  return html + "</div>";
}

// Circular gauge
function gauge(value) {
  const r = 42, c = 2 * Math.PI * r, v = pct(value);
  return `<div class="gauge" aria-hidden="true">
    <svg viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(61,255,150,.12)" stroke-width="7"/>
      <circle cx="50" cy="50" r="48" fill="none" stroke="rgba(61,255,150,.35)" stroke-width="1" stroke-dasharray="1 4"/>
      <circle class="arc-fill" cx="50" cy="50" r="${r}" fill="none" stroke="var(--g)" stroke-width="7" stroke-linecap="butt"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}"/>
    </svg>
    <div class="pct">${Math.round(v)}<small>%</small></div>
  </div>`;
}

const STATUS_LABEL = { planning: "Planning", active: "Active", blocked: "Blocked", paused: "Paused", complete: "Complete" };
const badge = (s) => `<span class="badge st-${esc(s)}">${esc(STATUS_LABEL[s] || s)}</span>`;

let toastTimer;
function toast(msg, isError = false) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("error", isError);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

// Live system clock in the top bar
function startClock() {
  const t = document.getElementById("clock-t");
  const d = document.getElementById("clock-d");
  if (!t) return;
  const tick = () => {
    const now = new Date();
    const p = (n) => String(n).padStart(2, "0");
    t.textContent = `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
    d.textContent = `${now.getFullYear()}.${p(now.getMonth() + 1)}.${p(now.getDate())} // LOCAL`;
  };
  tick();
  setInterval(tick, 1000);
}

// Decorative HUD rings for the background
function ringsSVG(cls = "") {
  let ticks = "";
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2, long = i % 10 === 0;
    const r1 = long ? 380 : 390, r2 = 400;
    ticks += `<line x1="${450 + Math.cos(a) * r1}" y1="${450 + Math.sin(a) * r1}" x2="${450 + Math.cos(a) * r2}" y2="${450 + Math.sin(a) * r2}"/>`;
  }
  return `<svg class="${cls}" viewBox="0 0 900 900" fill="none" stroke="#3dff96">
    <g class="spin">${ticks}</g>
    <circle class="spin rev" cx="450" cy="450" r="340" stroke-width="2" stroke-dasharray="120 30 8 30"/>
    <circle class="spin fast" cx="450" cy="450" r="300" stroke-width="1" stroke-dasharray="2 8"/>
    <circle cx="450" cy="450" r="250" stroke-width="1" opacity=".6"/>
    <circle class="spin rev" cx="450" cy="450" r="210" stroke-width="10" stroke-dasharray="40 260" opacity=".7"/>
    <circle cx="450" cy="450" r="150" stroke-width="1" stroke-dasharray="4 4"/>
    <path d="M450 30 V120 M450 780 V870 M30 450 H120 M780 450 H870" stroke-width="1"/>
  </svg>`;
}

function mountChrome() {
  const rings = document.querySelector(".fx-rings");
  if (rings) rings.innerHTML = ringsSVG() + ringsSVG("r2");
  startClock();
}

const BRAND_MARK = `<svg class="brand-mark" viewBox="0 0 64 64" fill="none" stroke="#3dff96" aria-hidden="true">
  <circle cx="32" cy="32" r="29" stroke-width="1.5" stroke-dasharray="3 3" class="spin"/>
  <circle cx="32" cy="32" r="22" stroke-width="2"/>
  <path d="M32 6v8M32 50v8M6 32h8M50 32h8" stroke-width="2"/>
  <path d="M24 20h8a12 12 0 0 1 0 24h-8z" stroke-width="2.5" fill="rgba(61,255,150,.15)"/>
  <circle cx="32" cy="32" r="3" fill="#3dff96" stroke="none"/>
</svg>`;
