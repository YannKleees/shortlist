// Sift: one page app. Routes live in the hash: #/, #/find, #/calendar, #/mail (both reached from Jobs), #/me/<part>, #/settings/<part>, #/job/<id>,
// #/job/<id>/letter, #/join/<token>.
import { STATUSES, RELATIONS, GROUPS, WORK_SETUPS, sortJobs, sortApplied, appliedMonth, isFollowUpDue, todayISO, addDays, searchJobs, nextAction, payPerYear, parseSearch, deckOrder } from "./logic.js";
import { Offline, canWait } from "./offline.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = iso => iso ? new Date(iso.slice(0, 10) + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
const plural = (n, word, many = word + "s") => `${n} ${n === 1 ? word : many}`;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

const ICONS = {
  find: '<circle cx="12" cy="12" r="8"/><path d="m15.2 8.8-1.8 4.6-4.6 1.8 1.8-4.6z"/>',
  map: '<path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
  home: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>',
  car: '<path d="M5 16.5v-3.2l1.6-4.6A1.5 1.5 0 0 1 8 7.7h8a1.5 1.5 0 0 1 1.4 1l1.6 4.6v3.2M4.5 13.3h15M5 16.5h14v1.8h-2.6v-1.8M5 16.5v1.8h2.6v-1.8"/>',
  bike: '<circle cx="6.5" cy="16" r="3.5"/><circle cx="17.5" cy="16" r="3.5"/><path d="M6.5 16 10 9h5l2.5 7M10 9 9 6.5H7M12.5 16 15 9"/>',
  walk: '<circle cx="12.5" cy="5" r="1.6"/><path d="m12 9-3 2.5v3M12 9l3.5 2 2 .5M12 9l-.8 5 2.8 2.5V20M11.2 14 9 20"/>',
  train: '<rect x="6" y="4" width="12" height="12" rx="2.5"/><path d="M6 11h12M9.5 13.8h.01M14.5 13.8h.01M8.5 16 7 20M15.5 16l1.5 4"/>',
  jobs: '<path d="M4 7.5h16v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M4 12.5h16"/>',
  you: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.2 3.8-5 7-5s5.8 1.8 7 5"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  more: '<circle cx="5.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  paste: '<rect x="6" y="5" width="12" height="15" rx="2"/><path d="M9 5V4h6v1M9 10h6M9 14h4"/>',
  open: '<path d="M14 5h5v5M19 5l-8 8M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  edit: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-4-4L4 16z"/>',
  trash: '<path d="M5 7h14M10 11v6M14 11v6M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5h6V7"/>',
  letter: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4.5 6.5l7.5 6 7.5-6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  share: '<path d="M12 4v11M8 8l4-4 4 4M6 12v6.5A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V12"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  inbox: '<path d="M4 13.5l2.2-7.1A2 2 0 0 1 8.1 5h7.8a2 2 0 0 1 1.9 1.4l2.2 7.1V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z"/><path d="M4 13.5h4.5l1 2h5l1-2H20"/>',
  reply: '<path d="M10 8L5 12.5l5 4.5"/><path d="M5.5 12.5H14a5 5 0 0 1 5 5v1"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6.5L20 7"/>',
  gear: '<path d="M4 7h9M19 7h1M4 12h3M13 12h7M4 17h10M20 17h0"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="12" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>',
  me: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 19.5c.9-3.5 3.7-5.4 7-5.4s6.1 1.9 7 5.4"/>',
};
const icon = (name, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const BRAND_MARK = `<svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5.6" width="14" height="3.1" rx="1.55"/><rect x="8" y="10.6" width="8" height="3.1" rx="1.55"/><circle cx="12" cy="17.6" r="2.1"/></svg>`;
const state = { live: "", ctl: new AbortController(), mails: [], unseen: 0, openMail: false, user: null, needsSetup: false, status: null, jobs: [], loaded: false, group: store.get("group") || "active", job: null, painted: false, lastJob: null };
const isOwner = () => state.user?.role === "owner";
const seesMail = () => isOwner() || Boolean(state.user?.seesMail);  // you, and the people you let read your mails
const ownerName = () => state.status?.firstName || "them";

// Talking to the server

async function api(path, opts = {}) {
  const init = { ...opts, headers: { ...(opts.headers || {}) } }, method = opts.method || "GET";
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers["Content-Type"] = "application/json"; }
  const { r, data } = method === "GET" ? await offline.get(path, init)
    : canWait(method, path) ? await offline.change(path, method, opts.json)
    : await offline.reach(path, init, 300000);  // a letter or a search takes its time
  if (r.status === 401 && !path.startsWith("/api/auth/")) { state.user = null; route(); }
  if (!r.ok) throw Object.assign(new Error(typeof data.detail === "string" ? data.detail : `Something went wrong (${r.status}).`), { status: r.status });
  return data;
}

// Without the laptop: a line at the top says so, and your changes go out when it is back

const offline = new Offline((what, info) => {
  paintSync();
  if (what === "sent") {
    if (info.sent) toast(`Synced ${plural(info.sent, "change")} with your laptop`);
    if (info.refused.length) toast(`${plural(info.refused.length, "change")} could not be saved: ${info.refused[0]}`, { ms: 7000 });
  }
  if (what === "back" || what === "sent") setTimeout(refresh, 0);
});

function paintSync() {
  const el = $("#sync"), n = offline.waiting.length;
  setTimeout(() => document.documentElement.style.setProperty("--sync-h", `${el.offsetHeight}px`), 0);  // the cards on Find make room for it
  el.hidden = !state.user || !(offline.away || n);
  const at = offline.copyAt && new Date(offline.copyAt).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });
  el.textContent = [offline.away ? `Laptop is offline.${at ? ` Your copy from ${at}.` : ""}` : "", n ? `${plural(n, "change")} waiting to sync.` : ""].filter(Boolean).join(" ");
}

async function refresh() {
  if (!state.user) return;
  await offline.send();
  if (offline.away) return;
  await Promise.all([loadStatus(), loadJobs(), loadInbox()]).catch(() => {});
  const r = parseRoute();
  if (r.name === "job" && !r.sub && state.job) reloadJob().catch(() => {});
}

// While the laptop is away, look for it now and then.
setInterval(() => {
  if (document.hidden || !state.user || !(offline.away || offline.waiting.length)) return;
  if (offline.waiting.length) offline.send(); else offline.reach("/api/health", {}, 5000).catch(() => {});
}, 15000);

// The rest of what you may want to look at without the laptop. On the laptop itself Sift is always there.
let keeping = false;
async function keepForLater() {
  if (keeping || offline.away || ["127.0.0.1", "localhost"].includes(location.hostname)) return;
  keeping = true;
  try {
    if (isOwner()) for (const p of ["/api/finds", "/api/calendar"]) await offline.get(p, {});
    await offline.keepJobs(sortJobs(state.jobs));
    navigator.storage?.persist?.();
  } catch { /* next time */ }
  keeping = false;
}

// Toasts, sheets, menus

function toast(msg, { action, onAction, ms = 3200 } = {}) {
  const t = $("#toast");
  t.innerHTML = `<span class="msg">${esc(msg)}</span>${action ? `<button class="btn btn-sm" type="button">${esc(action)}</button>` : ""}`;
  if (action) $("button", t).onclick = () => { t.hidePopover(); onAction?.(); };
  if (!t.matches(":popover-open")) t.showPopover();
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.matches(":popover-open") && t.hidePopover(), ms);
}

const sheet = $("#sheet");
function openSheet(html, onOpen) {
  sheet.classList.remove("wide");
  sheet.innerHTML = `<div class="sheet-grip" aria-hidden="true"></div><div class="sheet-body">${html}</div>`;
  if (!sheet.open) sheet.showModal();
  onOpen?.(sheet);
}
const closeSheet = () => sheet.open && sheet.close();
sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("[data-close]")) closeSheet(); });

// Drag the sheet down to close it. A quick flick is enough; a slow drag needs to pass a third of the height.
(() => {
  let start = null;
  sheet.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" || !e.target.closest(".sheet-grip, .sheet-body > h2") || sheet.scrollTop > 0) return;
    start = { y: e.clientY, t: performance.now() };
    sheet.setPointerCapture(e.pointerId);
    sheet.style.transition = "none";
  });
  sheet.addEventListener("pointermove", e => {
    if (!start) return;
    const dy = e.clientY - start.y;
    sheet.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`; // friction when pulled up
  });
  const end = e => {
    if (!start) return;
    const dy = e.clientY - start.y, v = dy / (performance.now() - start.t);
    start = null;
    sheet.style.transition = "";
    sheet.style.transform = "";
    if (dy > sheet.offsetHeight / 3 || v > 0.5) closeSheet();
  };
  sheet.addEventListener("pointerup", end);
  sheet.addEventListener("pointercancel", end);
})();

const menu = $("#menu");
function openMenu(button, items) {
  // Opens next to the button and grows from the corner nearest to it.
  menu.innerHTML = items.map((it, i) => it.href
    ? `<a role="menuitem" href="${esc(it.href)}" target="_blank" rel="noopener">${icon(it.icon)}${esc(it.label)}</a>`
    : `<button role="menuitem" type="button" data-i="${i}" class="${it.danger ? "danger" : ""}">${icon(it.icon)}${esc(it.label)}</button>`).join("");
  const r = button.getBoundingClientRect(), right = r.left > innerWidth / 2;
  Object.assign(menu.style, { top: `${r.bottom + 6}px`, left: right ? "auto" : `${r.left}px`, right: right ? `${innerWidth - r.right}px` : "auto" });
  menu.style.setProperty("--origin", `top ${right ? "right" : "left"}`);
  menu.onclick = e => { const b = e.target.closest("[data-i]"); if (b) { menu.hidePopover(); items[b.dataset.i].run(); } };
  menu.showPopover();
  $("[role=menuitem]", menu)?.focus();
}

// Routing, with a shared element transition between a card and its job page where the browser supports it.

function transition(update) {
  // No animation for the first screen, or where the browser or the person does not want it.
  if (!document.startViewTransition || reduced() || !$("#root .screen")) return update();
  const t = document.startViewTransition(update);
  t.ready.catch(() => {}); // a quick second tap skips the first animation; that is fine
  return t;
}

// Deeper screens slide in from the right and back out to the right; tabs move sideways in tab bar order.
const TAB_ORDER = { jobs: 0, calendar: 0, mail: 0, inbox: 0, find: 1, me: 2, you: 3, settings: 3 };
const UNDER_JOBS = ["calendar", "mail", "inbox"];  // screens one step into Jobs, not tabs of their own
const wide = () => matchMedia("(min-width: 860px)").matches;
function setDirection(r) {
  // On a phone a part of Settings is a screen of its own, one step deeper. On a wide screen it sits beside the list.
  const part = (r.name === "settings" || r.name === "you") && r.id && !wide();
  const now = { depth: r.name === "job" ? (r.sub === "letter" ? 2 : 1) : part || UNDER_JOBS.includes(r.name) ? 1 : 0, tab: TAB_ORDER[r.name] ?? 0 };
  const was = state.place || now;
  document.documentElement.dataset.nav = now.depth > was.depth ? "forward" : now.depth < was.depth ? "back"
    : now.tab > was.tab ? "right" : now.tab < was.tab ? "left" : "fade";
  state.place = now;
}

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  return { name: parts[0] || "jobs", id: parts[1], sub: parts[2] };
}

async function route() {
  const r = parseRoute();
  // The computer icon opens a one time sign in link; when you are signed in already it is not needed.
  if (r.name === "join" && r.sub === "auto" && state.user) { history.replaceState(null, "", "#/"); return route(); }
  if (r.name === "join") return renderJoin(r.id, r.sub === "auto");
  if (!state.user) return state.needsSetup ? renderSetup() : renderLogin();
  if (isOwner() && state.status?.welcome) return renderWelcome();
  if (r.name === "add") { history.replaceState(null, "", "#/"); renderJobs(); return openAdd(); }
  // Documents and Portfolio were two screens once; old links land on the one they became.
  if (r.name === "docs" || r.name === "portfolio") { history.replaceState(null, "", r.name === "docs" ? "#/me/cv" : "#/me"); return route(); }
  if (r.name === "find" && r.id === "market") { history.replaceState(null, "", "#/me/market"); return route(); }  // Market is a part of Profile
  closeSheet();
  setDirection(r);
  if (r.name === "job" && r.sub === "letter" && isOwner()) return renderLetter(r.id);
  if (r.name === "job") return showJob(r.id);
  // The update itself is synchronous (a skeleton first), so the transition never waits on the network.
  if (r.name === "find" && isOwner()) return transition(() => { renderFind(); });
  if (r.name === "calendar") return transition(() => { renderCalendar(); });
  if ((r.name === "mail" || r.name === "inbox") && seesMail()) return transition(() => { renderInbox(); });
  if (r.name === "me" && isOwner()) return transition(() => { renderMe(); });
  if (r.name === "you" || r.name === "settings") return transition(() => { renderYou(r.id || "", state.screen !== "you"); });
  return transition(renderJobs);
}
addEventListener("hashchange", route);
const go = hash => { if (location.hash !== hash) location.hash = hash; else route(); };

const SIEVE = `<svg class="sieve" viewBox="0 0 160 136" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <clipPath id="sieve-rim"><ellipse cx="80" cy="38" rx="58" ry="20"/></clipPath>
  <g class="sieve-mesh" clip-path="url(#sieve-rim)" stroke-width="1"><path d="M-10 26 110 86M10 6l120 60M30-4l120 60M50-14l120 60M170 26 50 86M150 6 30 66M130-4 10 56M110-14-10 46"/></g>
  <ellipse cx="80" cy="38" rx="58" ry="20"/><path d="M22 38v16c0 11 26 20 58 20s58-9 58-20V38"/>
  <rect class="sieve-kept" x="71" y="29" width="18" height="12" rx="2"/>
  <g class="sieve-fall"><circle cx="60" cy="100" r="2.2"/><circle cx="82" cy="104" r="2.2"/><circle cx="101" cy="98" r="2.2"/></g>
  <ellipse class="sieve-floor" cx="80" cy="128" rx="30" ry="4" stroke-width="1" stroke-dasharray="2 5"/></svg>`;

// The frame around every screen

// The notch and the tab bar are built once and stay: only the screen between them is replaced. So nothing in the bars
// flickers or shifts, and the marker of the screen you are on can slide from one name to the next.
function shell() {
  const owner = isOwner(), newFinds = state.status?.finds?.new || 0;
  const badge = key => key === "jobs" ? `<span class="badge num" data-badge ${state.unseen ? "" : "hidden"}>${state.unseen}</span>`
    : key === "find" ? `<span class="nav-count num" data-count-find ${newFinds ? "" : "hidden"}>${newFinds}</span>` : "";
  const nav = (key, href, label) => `<a data-nav="${key}" href="${href}">${label}${badge(key)}</a>`;
  const ic = (key, href, label) => `<a class="notch-icon" data-nav="${key}" href="${href}" aria-label="${label}" title="${label}">${icon(key === "you" ? "gear" : key)}</a>`;
  const tab = (key, href, label, name) => `<a class="tab" data-nav="${key}" href="${href}">${icon(name)}<span>${label}</span>${badge(key)}</a>`;
  return `
    <header class="topbar"><div class="wrap">
      <a class="brand" href="#/" aria-label="Sift, your jobs">${BRAND_MARK}<span>Sift</span></a>
      <span class="notch-live" role="status" ${state.live ? "" : "hidden"}>${esc(state.live || "")}</span>
      <nav class="nav-desktop" aria-label="Main"><span class="nav-pill" aria-hidden="true"></span>${nav("jobs", "#/", "Jobs")}${owner ? nav("find", "#/find", "Find") : ""}${owner ? nav("me", "#/me", "Profile") : ""}</nav>
      ${owner ? "" : ic("you", "#/settings", "Settings")}
      <button class="notch-add desk-only" type="button" data-add aria-label="Add a job">${icon("plus")}<span>Add job</span></button>
    </div></header>
    <main class="wrap screen"></main>
    <nav class="tabbar" aria-label="Main">
      ${tab("jobs", "#/", "Jobs", "jobs")}
      ${owner ? tab("find", "#/find", "Find", "find") : ""}
      <button class="tab-add" type="button" data-add aria-label="Add a job">${icon("plus")}</button>
      ${owner ? tab("me", "#/me", "Profile", "me") : tab("you", "#/settings", "Settings", "gear")}
    </nav>`;
}

function frame(active, body) {
  state.ctl.abort(); // listeners of the previous screen go with it
  (state.maps || []).forEach(m => m.remove());
  state.maps = [];
  state.ctl = new AbortController();
  state.screen = active;
  const root = $("#root"), role = state.user?.role || "";
  if (root.dataset.shell !== role || !$(".topbar", root)) {
    root.dataset.shell = role;
    root.innerHTML = shell();
    $$("[data-add]", root).forEach(b => b.addEventListener("click", () => openAdd()));
  }
  const main = document.createElement("main");
  main.className = "wrap screen";
  main.innerHTML = body;
  $("main.screen", root).replaceWith(main);
  // For the owner Settings is reached from Profile, so Profile stays marked while they are in it.
  const on = active === "you" && isOwner() ? "me" : UNDER_JOBS.includes(active) ? "jobs" : active;
  $$("[data-nav]", root).forEach(a => a.dataset.nav === on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  placePill();
  const dir = document.documentElement.dataset.nav;
  if (!document.startViewTransition && !reduced() && dir && dir !== "fade" && state.painted) main.dataset.enter = dir;
  window.scrollTo(0, 0);
}

// The marker behind the name of the screen you are on. It moves with a transition, so a second click on the way
// simply sends it somewhere else.
function placePill() {
  const nav = $(".nav-desktop"), pill = $(".nav-pill");
  if (!nav || !pill) return;
  const a = $('[aria-current="page"]', nav), first = !pill.dataset.placed || pill.style.opacity === "0";
  if (!a) { pill.style.opacity = "0"; return; }
  if (first) pill.style.transition = "none"; // it appears in place; it only slides between two names
  pill.style.width = `${a.offsetWidth}px`;
  pill.style.transform = `translateX(${a.offsetLeft}px)`;
  pill.style.opacity = "1";
  if (first) { pill.getBoundingClientRect(); pill.style.transition = ""; pill.dataset.placed = "1"; }
  // A slide that the browser dropped (it happens when a screen change is cut short) must not leave the marker behind.
  clearTimeout(placePill.timer);
  placePill.timer = setTimeout(() => {
    if (!a.isConnected || Math.abs(pill.getBoundingClientRect().left - a.getBoundingClientRect().left) < 1.5) return;
    pill.style.transition = "none"; pill.getBoundingClientRect(); pill.style.transition = "";
  }, 460);
}
addEventListener("resize", placePill);
document.fonts?.ready.then(placePill);

// What is going on right now, said in the notch: it grows to hold the words and shrinks back when they go.
function setLive(text = "") {
  state.live = text;
  const el = $(".notch-live");
  if (el) { el.textContent = text; el.hidden = !text; }
}

// The number next to Find: jobs that were found and that you have not looked at yet.
function paintFindCount() {
  const n = state.status?.finds?.new || 0;
  $$("[data-count-find]").forEach(el => { el.textContent = n; el.hidden = !n; });
  placePill(); // the name got wider or narrower
}

// Small motion helpers

// A short burst of confetti from an element, for the moments worth it: applying, an interview, an offer.
function celebrate(el, n = 18) {
  if (!el || reduced()) return;
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const colors = ["var(--accent)", "var(--accent-2)", "var(--top)", "var(--maybe)", "var(--good)"];
  for (let i = 0; i < n; i++) {
    const d = document.createElement("i");
    d.className = "confetti";
    d.style.left = `${cx}px`; d.style.top = `${cy}px`; d.style.background = colors[i % colors.length];
    document.body.appendChild(d);
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.5, dist = 60 + Math.random() * 70;
    d.animate([
      { transform: "translate(-50%, -50%) scale(1) rotate(0deg)", opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * dist}px), calc(-50% + ${Math.sin(a) * dist - 30}px)) scale(.9) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * dist * 1.1}px), calc(-50% + ${Math.sin(a) * dist + 50}px)) scale(.6) rotate(${Math.random() * 540}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 300, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => d.remove();
  }
}

addEventListener("scroll", () => $(".topbar")?.classList.toggle("scrolled", scrollY > 4), { passive: true });

// Maps: Leaflet is loaded the first time a map is shown

let leaflet;
function loadLeaflet() {
  leaflet ??= new Promise((done, fail) => {
    document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/vendor/leaflet.css" }));
    document.head.append(Object.assign(document.createElement("script"), { src: "/vendor/leaflet.js", onload: () => done(window.L), onerror: fail }));
  });
  return leaflet;
}

function makeMap(L, el, { wheel = false } = {}) {
  const touch = matchMedia("(pointer: coarse)").matches;  // on a phone one finger scrolls the page, two move the map
  const map = L.map(el, { zoomControl: false, scrollWheelZoom: wheel, dragging: !touch, zoomSnap: 0.25, attributionControl: false });
  L.control.attribution({ prefix: false }).addTo(map);
  if (!touch) L.control.zoom({ position: "bottomright" }).addTo(map);
  // OpenStreetMap's own tiles, toned down in CSS so the pins and the route stand out.
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map);
  state.maps.push(map);
  return map;
}

const mins = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
const pinIcon = (L, j, i = 0) => L.divIcon({ className: "", iconSize: [34, 34], iconAnchor: [17, 41],
  html: `<span class="pin ${fitClass(j)}" data-pin="${esc(j.id)}" style="--i:${i}"><b>${typeof j.score === "number" ? j.score : "?"}</b></span>` });
const homeIcon = L => L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<span class="pin home">${icon("home")}</span>` });

// Jobs

const fitClass = j => typeof j.score !== "number" ? "none" : j.fit === "Top pick" ? "top" : j.fit === "Good" ? "good" : j.fit === "Maybe" ? "maybe" : "low";
const fromWho = j => j.addedBy && !["you", "pipeline"].includes(j.addedBy) ? j.addedBy : "";
// "Luxembourg, Luxembourg, Luxembourg" reads as "Luxembourg".
const place = j => [...new Set(String(j.location || "").split(",").map(x => x.trim()).filter(Boolean))].join(", ");
const km = j => typeof j.distanceKm === "number" ? `${Math.round(j.distanceKm)} km` : "";
// The fit as a number in a box. How full the box is says how good the fit is: solid, outlined, thin, dashed.
const scoreBadge = (j, size = "", extra = "") => {
  const n = typeof j.score === "number" ? j.score : null;
  return `<span class="score ${size} ${n === null ? "none" : fitClass(j)}" ${extra} role="img" aria-label="Fit ${n ?? "unknown"} of 100"><b>${n ?? "?"}</b></span>`;
};
const ago = iso => {
  if (!iso) return "";
  const d = Math.floor((Date.now() - new Date(iso.slice(0, 10) + "T12:00:00")) / 864e5);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : "over a month ago";
};

const byCar = j => state.travel?.[j.id] ? `${mins(state.travel[j.id])} by car` : "";
const cardMeta = j => [place(j), byCar(j) || km(j), j.workSetup !== "Unknown" && j.workSetup, j.salary].filter(Boolean).map(esc).join(" · ");

// On a phone a row also says what the job is: the first thing you would do.
const aboutLine = j => { const t = j.facts?.tasks?.[0] || j.about; return t ? `<span class="about">${esc(t)}</span>` : ""; };

function card(j, i) {
  const meta = cardMeta(j);
  const fresh = state.mails.some(m => !m.seen && m.jobId === j.id);
  const act = fresh ? { text: "New mail", tone: "top" }
    : isOwner() ? nextAction(j) : { text: j.status === "To apply" ? "" : j.status, tone: j.status === "Interview" ? "top" : "" };
  const applied = isOwner() && j.appliedOn && j.status !== "To apply" ? `<span class="on-day">Applied ${fmt(j.appliedOn)}</span>` : "";
  const who = fromWho(j);
  const vt = state.lastJob === j.id;
  const name = n => vt ? `style="view-transition-name: ${n}"` : "";
  return `<a class="card" href="#/job/${encodeURIComponent(j.id)}" data-id="${esc(j.id)}" style="--i:${i}">
    <span class="who">
      <span class="company" ${name("job-company")}>${esc(j.role || j.company || "Job")}</span>
      ${j.role ? `<span class="role">${esc(j.company || "Company unknown")}</span>` : ""}
      ${meta || who ? `<span class="meta">${meta}${who ? `${meta ? " · " : ""}from ${esc(who)}` : ""}</span>` : ""}
      ${aboutLine(j)}
      ${act.text || applied ? `<span class="signals">${act.text ? `<span class="signal ${act.tone}">${esc(act.text)}</span>` : ""}${applied}</span>` : ""}
    </span>
    ${scoreBadge(j, "", name("job-score"))}
  </a>`;
}

// Nothing waits for an answer: then the next thing to do is the best job you have not applied to yet.
function nextUp() {
  const todo = sortJobs(state.jobs.filter(j => GROUPS.active.includes(j.status)));  // the same order as the list below
  if (!todo.length) return "All caught up.";
  const j = todo[0], name = [j.role, j.company].filter(Boolean).join(" at ") || "the first one";
  return `${plural(todo.length, "job")} to apply to. Start with <a class="link" href="#/job/${encodeURIComponent(j.id)}">${esc(name)}</a>.`;
}

function summaryLine() {
  const due = state.jobs.filter(j => isFollowUpDue(j)).length;
  const waiting = state.jobs.filter(j => j.cvSent && !j.repliedOn && GROUPS.progress.includes(j.status)).length;
  if (!state.jobs.length) return "Nothing saved yet.";
  return [state.unseen && `<a href="#/mail" class="signal top">${plural(state.unseen, "new reply", "new replies")}</a>`, waiting && `${waiting} waiting for an answer`, due && `<span class="signal low">${plural(due, "follow up")} due</span>`]
    .filter(Boolean).map(s => `<span style="white-space:nowrap">${s}</span>`).join(" · ") || nextUp();
}

function installHint() {
  if (standalone() || !isIOS() || store.get("hint-install")) return "";
  return `<div class="callout info small" style="display:flex;gap:12px;align-items:start;margin-bottom:14px">
    <span style="flex:1">Put Sift on your Home Screen: tap ${icon("share", "").replace("<svg", '<svg style="width:18px;height:18px;vertical-align:-3px"')} Share, then <b>Add to Home Screen</b>. Then it opens like an app and can send you notifications.</span>
    <button class="btn btn-sm btn-quiet" type="button" data-hide-hint>Hide</button></div>`;
}

const SEARCH_FROM = 6;  // a short list needs no search box

// Calendar and Mail are not tabs: they appear beside the title once there is something in them.
const hasMail = () => seesMail() && Boolean(state.mails.length || state.loose?.length || state.unseen);
const sideLinks = () => `${state.status?.calendar ? `<a class="btn btn-quiet btn-sm" href="#/calendar">${icon("calendar")}Calendar</a>` : ""}
  ${hasMail() ? `<a class="btn btn-quiet btn-sm" href="#/mail">${icon("mail")}Mail${state.unseen ? `<span class="badge num">${state.unseen}</span>` : ""}</a>` : ""}`;
const paintSideLinks = () => { const el = $("#side-links"); if (el) el.innerHTML = sideLinks(); };

function renderJobs() {
  const owner = isOwner();
  const counts = Object.fromEntries(Object.keys(GROUPS).map(g => [g, state.jobs.filter(j => GROUPS[g].includes(j.status)).length]));
  const head = owner
    ? `<div class="head-row"><h1 class="title-xl">Jobs</h1><span class="head-links" id="side-links">${sideLinks()}</span></div><p class="muted" id="summary">${state.loaded ? summaryLine() : "&nbsp;"}</p>`
    : `<div class="head-row"><h1 class="title-xl">Jobs for ${esc(ownerName())}</h1><span class="head-links" id="side-links">${sideLinks()}</span></div>
       <p class="muted" style="margin-top:8px">Found something? Tap ${icon("plus").replace("<svg", '<svg style="width:16px;height:16px;vertical-align:-2px"')} to send it. You see how well it fits right away.</p>`;
  frame("jobs", `
    <header class="screen-head">${head}</header>
    ${installHint()}
    ${owner && state.status && !state.status.cv && state.loaded ? onboarding() : ""}
    <div class="home"><div class="map home-map" id="home-map" hidden><div class="canvas"></div></div><div>
    ${state.jobs.length > SEARCH_FROM ? `<div class="search" style="margin-bottom:12px">
      ${icon("search")}
      <input class="field" id="q" type="search" role="combobox" aria-expanded="false" aria-controls="q-list" aria-autocomplete="list"
        autocomplete="off" placeholder="Search company, role or place" aria-label="Search jobs">
      <div class="listbox" id="q-list" role="listbox" hidden></div>
    </div>` : ""}
    ${owner ? `<div class="segments" role="tablist" aria-label="Lists" style="margin-bottom:14px">
      <span class="segment-thumb" aria-hidden="true"></span>
      ${[["active", "To apply"], ["progress", "Applied"], ["done", "Closed"]].map(([g, l]) =>
        `<button class="segment" role="tab" type="button" data-group="${g}" aria-selected="${state.group === g}">${l}<span class="count">${counts[g]}</span></button>`).join("")}
    </div>` : ""}
    <div id="applied"></div>
    <div id="list" class="list"></div></div></div>`);
  $("#applied").addEventListener("click", onAppliedClick);
  $("[data-hide-hint]")?.addEventListener("click", e => { store.set("hint-install", "1"); e.target.closest(".callout").remove(); });
  $$("[data-group]").forEach(b => b.addEventListener("click", () => switchGroup(b.dataset.group)));
  $("[data-onboard-cv]")?.addEventListener("change", uploadCv);
  if ($("#q")) setupSearch();
  renderList();
  drawHomeMap();
}

// The map of your jobs: a pin per job in the list you are looking at, coloured by fit, and your home.
async function homeMap() {
  if (!$("#home-map")) return;
  try { state.mapData = await api("/api/map"); } catch { return; }
  state.travel = Object.fromEntries(state.mapData.jobs.filter(j => j.minutes).map(j => [j.id, j.minutes]));
  $$("#list .card").forEach(c => { const j = state.jobs.find(x => x.id === c.dataset.id), m = $(".meta", c); if (j && m) m.textContent = cardMeta(j); });
  drawHomeMap();
}

async function drawHomeMap() {
  const box = $("#home-map"), d = state.mapData;
  if (!box || !d) return;
  const shown = new Set((isOwner() ? state.jobs.filter(j => GROUPS[state.group].includes(j.status)) : state.jobs).map(j => j.id));
  const pins = d.jobs.filter(j => shown.has(j.id));
  box.hidden = !pins.length;
  if (box.parentElement.classList.toggle("has-map", pins.length > 0) !== box._had) placeThumb(true);  // the list just changed width
  box._had = pins.length > 0;
  if (!pins.length) return;
  const L = await loadLeaflet();
  if (!box.isConnected) return;
  if (!box._map) { box._map = makeMap(L, $(".canvas", box), { wheel: innerWidth >= 980 }); box._pins = L.layerGroup().addTo(box._map); }
  const map = box._map, pts = [];
  box._pins.clearLayers();
  if (d.home) { L.marker([d.home.lat, d.home.lon], { icon: homeIcon(L), interactive: false, keyboard: false }).addTo(box._pins); pts.push([d.home.lat, d.home.lon]); }
  // Jobs in the same town would sit on top of each other: fan them out in a small circle.
  const same = {};
  pins.forEach(j => { (same[`${j.lat},${j.lon}`] ||= []).push(j); });
  pins.forEach((j, i) => {
    const group = same[`${j.lat},${j.lon}`], k = group.indexOf(j), a = (k / group.length) * 2 * Math.PI;
    const at = group.length > 1 ? [j.lat + 0.006 * Math.cos(a), j.lon + 0.009 * Math.sin(a)] : [j.lat, j.lon];
    const card = () => $(`#list .card[data-id="${CSS.escape(j.id)}"]`);
    L.marker(at, { icon: pinIcon(L, j, i), riseOnHover: true, alt: `${j.company}, fit ${j.score}` }).addTo(box._pins)
      .bindTooltip(`${esc(j.company)}<small>${esc(j.role || "")}${j.minutes ? ` · ${mins(j.minutes)} by car` : ""}</small>`, { className: "tip", direction: "top", offset: [0, -40] })
      .on("click", () => go(`#/job/${encodeURIComponent(j.id)}`))
      .on("mouseover", () => card()?.classList.add("on")).on("mouseout", () => card()?.classList.remove("on"));
    pts.push(at);
  });
  map.invalidateSize();
  map.fitBounds(pts, { padding: [44, 44], maxZoom: 12, animate: false });
}

// Switching lists: the thumb springs over, the cards slide in from the side you moved towards.
function switchGroup(g) {
  if (!isOwner()) return;
  const order = Object.keys(GROUPS), dir = Math.sign(order.indexOf(g) - order.indexOf(state.group));
  state.group = g; store.set("group", g);
  state.applied = null;
  renderList();
  drawHomeMap();
  const list = $("#list");
  if (dir && list && !reduced()) list.animate([{ transform: `translateX(${dir * 36}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
    { duration: 380, easing: "cubic-bezier(.23,1,.32,1)" });
}

function onboarding() {
  return `<div class="panel" style="margin-bottom:14px">
    <p class="title-md">Three steps to start</p>
    <ol class="steps" style="margin-top:12px">
      <li><span>Upload your CV, so every job gets a fit score and letters use your real experience.
        <label class="btn btn-sm btn-secondary" style="margin-top:8px;cursor:pointer">Upload CV<input type="file" accept=".pdf,.docx,.tex,.zip,.txt,.md" class="sr" data-onboard-cv></label></span></li>
      <li><span>Add a job: tap ${icon("plus").replace("<svg", '<svg style="width:16px;height:16px;vertical-align:-2px"')} and paste a link.</span></li>
      <li><span>Invite your family under <a href="#/settings/family" class="link">Settings</a>, so they can send you jobs.</span></li>
    </ol></div>`;
}

function placeThumb(jump = false) {
  const thumb = $(".segment-thumb"), sel = $(`[data-group="${state.group}"]`);
  if (!thumb || !sel) return;
  $$("[data-group]").forEach(b => b.setAttribute("aria-selected", String(b === sel)));
  if (jump || !thumb.style.width) { thumb.style.transition = "none"; requestAnimationFrame(() => requestAnimationFrame(() => { thumb.style.transition = ""; })); }
  thumb.style.width = `${sel.offsetWidth}px`;
  thumb.style.transform = `translateX(${sel.offsetLeft}px)`;
}
addEventListener("resize", () => placeThumb(true));

function renderList() {
  const list = $("#list");
  if (!list) return;
  placeThumb();
  if (!state.loaded) { list.innerHTML = '<div class="skeleton"></div>'.repeat(4); return; }
  paintApplied();
  const inGroup = state.jobs.filter(j => GROUPS[state.group].includes(j.status)), day = state.applied?.day;
  const shown = isOwner()
    ? day ? sentJobs().filter(j => j.appliedOn === day) : state.group === "active" ? sortJobs(inGroup) : sortApplied(inGroup)
    : [...state.jobs].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  list.classList.toggle("stagger", !state.painted && !reduced());
  state.painted = true;
  list.innerHTML = shown.length ? shown.map(card).join("") : emptyState();
  $("[data-empty-add]", list)?.addEventListener("click", () => openAdd());
  $$(".card", list).forEach(a => {
    const pin = () => $(`[data-pin="${CSS.escape(a.dataset.id)}"]`);
    a.addEventListener("pointerenter", () => pin()?.classList.add("on"));
    a.addEventListener("pointerleave", () => pin()?.classList.remove("on"));
  });
  $$(".card", list).forEach(a => a.addEventListener("click", () => {
    // Name the clicked card's score and company so they morph into the job page. Only one element may carry a name.
    $$(".card .score, .card .company", list).forEach(el => { el.style.viewTransitionName = ""; });
    state.lastJob = a.dataset.id;
    $(".score", a).style.viewTransitionName = "job-score";
    $(".company", a).style.viewTransitionName = "job-company";
  }));
}

// Applied: a month with the days you applied on. It counts every application, also the ones that are closed by now.
// A day shows what you sent that day in the list below.
const sentJobs = () => state.jobs.filter(j => j.appliedOn && j.status !== "To apply");
const undated = () => state.jobs.filter(j => GROUPS.progress.includes(j.status) && !j.appliedOn);

function paintApplied() {
  const box = $("#applied");
  if (!box) return;
  const sent = sentJobs(), missing = undated();
  if (!isOwner() || state.group !== "progress" || !(sent.length || missing.length)) { box.innerHTML = ""; return; }
  const today = todayISO(), dates = sent.map(j => j.appliedOn).sort();
  const cal = state.applied ||= { month: monthOf(today), day: "" };
  if (cal.day && !dates.includes(cal.day)) cal.day = "";  // its last application moved to another day
  const { lead, days } = appliedMonth(sent, cal.month), n = days.reduce((k, d) => k + d.jobs.length, 0);
  const first = monthOf(dates[0] || today), last = [monthOf(dates.at(-1) || today), monthOf(today)].sort()[1];
  const open = store.get("applied-cal") !== "0";
  const cell = d => {
    const label = `<b class="num">${+d.date.slice(8)}</b>`, cls = `cal-day ${d.date === today ? "today" : ""}`;
    if (!d.jobs.length) return `<span class="${cls}">${label}</span>`;
    const names = d.jobs.map(j => j.company || j.role || "Job");
    return `<button class="${cls} has" type="button" data-day="${d.date}" aria-pressed="${cal.day === d.date}" title="${esc(names.join(", "))}"
      aria-label="${esc(dayName(d.date))}, applied to ${esc(names.join(", "))}">${label}
      <span class="ap-names">${names.slice(0, names.length > 2 ? 1 : 2).map(x => `<span>${esc(x)}</span>`).join("")}${names.length > 2 ? `<span class="num">+${names.length - 1}</span>` : ""}</span>
      ${names.length > 1 ? `<span class="ap-count num">${names.length}</span>` : ""}</button>`;
  };
  box.innerHTML = `<section class="ap-cal" aria-label="When you applied">
    <div class="cal-bar"><h2 class="title-md">${monthName(cal.month)}<span class="ap-total">${n ? `${n} applied` : "none applied"}</span></h2>
      <span class="cal-nav">${open ? `${cal.month === monthOf(today) ? "" : `<button class="btn btn-sm btn-quiet" type="button" data-month="today">Today</button>`}
        <button class="icon-btn" type="button" data-month="-1" aria-label="Month before" ${cal.month <= first ? "disabled" : ""}>${icon("back")}</button>
        <button class="icon-btn flip" type="button" data-month="1" aria-label="Month after" ${cal.month >= last ? "disabled" : ""}>${icon("back")}</button>` : ""}
        <button class="btn btn-sm btn-quiet" type="button" data-fold aria-expanded="${open}">${open ? "Hide" : "Show"}</button></span></div>
    ${open ? `<div class="cal-week">${["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(x => `<span>${x}</span>`).join("")}</div>
    <div class="cal-grid">${'<span class="cal-day out"></span>'.repeat(lead)}${days.map(cell).join("")}</div>` : ""}
    ${missing.length && !cal.day ? `<p class="ap-note">${plural(missing.length, "application")} without a date.<button class="link" type="button" data-undated>Add the date</button></p>` : ""}
    ${cal.day ? `<p class="ap-note"><b>${esc(dayName(cal.day))}</b><button class="link" type="button" data-all>Show all</button></p>` : ""}
  </section>`;
}

function onAppliedClick(e) {
  const b = e.target.closest("button"), cal = state.applied;
  if (!b) return;
  let back = "";  // the button is drawn again, so the keyboard goes back to it
  if (b.dataset.month) {
    cal.month = b.dataset.month === "today" ? monthOf(todayISO()) : shiftMonth(cal.month, +b.dataset.month);
    cal.day = "";
    back = `[data-month="${b.dataset.month}"]`;
  } else if (b.dataset.day) {
    cal.day = cal.day === b.dataset.day ? "" : b.dataset.day;
    back = `[data-day="${b.dataset.day}"]`;
  } else if (b.matches("[data-fold]")) {
    store.set("applied-cal", store.get("applied-cal") === "0" ? "1" : "0");
    cal.day = "";
    back = "[data-fold]";
  } else if (b.matches("[data-all]")) { back = `[data-day="${cal.day}"]`; cal.day = ""; }
  else if (b.matches("[data-undated]")) return askAppliedOn(undated()[0]);
  renderList();
  ($(`#applied ${back}:not(:disabled)`) || $("#applied [data-month]:not(:disabled)"))?.focus({ preventScroll: true });
}

function askAppliedOn(j) {
  openSheet(`
    <h2 id="sheet-title" class="title-lg">When did you apply?</h2>
    <p class="muted" style="margin-top:4px">${esc([j.role, j.company].filter(Boolean).join(" at "))}</p>
    <form class="form" id="applied-form">
      <label class="field-label">Day<input class="field" type="date" name="day" required max="${todayISO()}" value="${esc(j.appliedOn || todayISO())}"></label>
      <p class="error" data-error role="alert"></p>
      <button class="btn btn-primary btn-lg" type="submit">Save</button>
    </form>`, sh => {
    const f = $("#applied-form", sh);
    f.addEventListener("submit", async e => {
      e.preventDefault();
      try {
        const saved = await api(`/api/jobs/${encodeURIComponent(j.id)}`, { method: "PATCH", json: { appliedOn: f.day.value } });
        const i = state.jobs.findIndex(x => x.id === j.id);
        if (i >= 0) state.jobs[i] = { ...state.jobs[i], ...saved };
        closeSheet(); toast(`Applied on ${fmt(saved.appliedOn)}`);
        if (parseRoute().name === "job" && state.job?.id === j.id) reloadJob();
        else if ($("#list")) renderList();
      } catch (ex) { $("[data-error]", f).textContent = ex.message; }
    });
  });
}

function emptyState() {
  if (!state.jobs.length) return `<div class="empty">${SIEVE}
    <p class="title-md">${isOwner() ? "No jobs yet" : `Nothing sent to ${esc(ownerName())} yet`}</p>
    <p class="muted">${isOwner() ? "Let Sift look for jobs that fit you, or paste a link from LinkedIn, Indeed or any company site."
      : "Copy a link from LinkedIn, Indeed or any company site and paste it here."}</p>
    <div class="row-actions" style="margin-top:6px">${isOwner() ? `<a class="btn btn-primary" href="#/find">${icon("find")}Find jobs</a>` : ""}
      <button class="btn ${isOwner() ? "btn-secondary" : "btn-primary"}" type="button" data-empty-add>${icon("plus")}Add a job</button></div></div>`;
  const msg = { active: "Nothing left to apply to. Look under Find, or add a job yourself.",
    progress: "No applications yet. When you apply, the job moves here and Sift reminds you to follow up.",
    done: "Jobs you closed, got or turned down end up here." }[state.group];
  return `<div class="empty">${SIEVE}<p class="muted">${msg}</p></div>`;
}

function setupSearch() {
  const input = $("#q"), box = $("#q-list");
  let items = [], active = -1;
  const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); active = -1; };
  const paint = () => {
    $$(".option", box).forEach((o, i) => o.setAttribute("aria-selected", String(i === active)));
    if (active >= 0) input.setAttribute("aria-activedescendant", `opt-${active}`);
  };
  input.addEventListener("input", () => {
    items = searchJobs(state.jobs, input.value);
    active = items.length ? 0 : -1;
    if (!input.value.trim()) return close();
    box.innerHTML = items.length ? items.map((j, i) => `<div class="option" role="option" id="opt-${i}" data-id="${esc(j.id)}">
        ${scoreBadge(j, "sm")}
        <span style="min-width:0"><span style="display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(j.company)}</span>
        <span class="tiny muted" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(j.role)}</span></span>
        <span class="tag">${esc(j.status)}</span></div>`).join("")
      : `<p class="small muted" style="padding:12px">No job matches “${esc(input.value.trim())}”.</p>`;
    box.hidden = false; input.setAttribute("aria-expanded", "true"); paint();
  });
  input.addEventListener("keydown", e => {
    if (box.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % Math.max(items.length, 1); paint(); }
    else if (e.key === "Enter" && items[active]) { e.preventDefault(); go(`#/job/${encodeURIComponent(items[active].id)}`); }
    else if (e.key === "Escape") { close(); }
  });
  box.addEventListener("pointerdown", e => { const o = e.target.closest("[data-id]"); if (o) { e.preventDefault(); go(`#/job/${encodeURIComponent(o.dataset.id)}`); } });
  input.addEventListener("blur", () => setTimeout(close, 120));
}

// Mail from companies

const MAIL_KIND = { interview: ["Interview", "top"], reply: ["Reply", "good"], rejection: ["Rejection", "low"], confirmation: ["Received", ""], sent: ["You wrote", ""] };
const mailTag = m => { const [l, c] = MAIL_KIND[m.kind] || [m.kind, ""]; return `<span class="tag ${c}">${l}</span>`; };

async function loadInbox() {
  if (!seesMail()) return;
  const r = await api("/api/mails");
  if (!isOwner()) r.unseen = 0;  // what is new is new for the person whose mail it is
  const grew = r.unseen > state.unseen;
  state.mails = r.mails; state.unseen = r.unseen; state.loose = r.loose || [];
  $$("[data-badge]").forEach(b => { b.textContent = r.unseen; b.hidden = !r.unseen; b.classList.toggle("new", grew); });
  const sum = $("#summary");
  if (sum && state.loaded) sum.innerHTML = summaryLine();
  paintSideLinks();
}

async function markSeen(j) {
  j.mails.forEach(m => { m.seen = 1; });
  state.mails.forEach(m => { if (m.jobId === j.id) m.seen = 1; });
  try {
    const r = await api("/api/mails/seen", { method: "POST", json: { jobId: j.id } });
    state.unseen = r.unseen;
    $$("[data-badge]").forEach(b => { b.textContent = r.unseen; b.hidden = !r.unseen; });
  } catch { /* stays unread, no harm */ }
}

function jobMailBody(j) {
  const list = j.mails;
  if (!list) return '<div class="skeleton" style="height:60px"></div>';
  if (!list.length) return `<p class="small muted">${!isOwner() ? "No mail with this company yet." : state.status?.mail?.ready ? "No mail with this company yet." : 'Connect your Gmail under <a href="#/settings/mail" class="link">Settings</a> and replies from this company show up here.'}</p>`;
  return list.map(m => {
    const who = m.kind === "sent" ? "You" : esc(m.senderName || m.sender);
    const reply = m.kind !== "sent" && m.sender ? `mailto:${encodeURIComponent(m.sender)}?subject=${encodeURIComponent(/^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`)}` : "";
    return `<article class="mail ${m.kind === "sent" ? "out" : ""}">
      <header class="mail-head"><b>${who}</b>${mailTag(m)}<span class="when num">${fmt(m.date)}</span></header>
      ${m.subject ? `<p class="mail-subject">${esc(m.subject)}</p>` : ""}
      ${m.body ? `<p class="mail-text clamp6">${esc(m.body)}</p>${m.body.length > 180 ? `<button class="btn btn-sm btn-quiet" type="button" data-more-mail style="margin-left:-12px">Show all</button>` : ""}` : ""}
      <div class="row-actions" style="margin-top:8px">
        ${reply ? `<a class="btn btn-sm btn-secondary" href="${reply}">${icon("reply")}Reply</a>` : ""}
        ${m.gmail ? `<a class="btn btn-sm btn-quiet" href="${esc(m.gmail)}" target="_blank" rel="noopener">${icon("open")}Open in Gmail</a>` : ""}
      </div></article>`;
  }).join("");
}

const MAIL_FILTERS = [["all", "All", () => true], ["reply", "Replies", m => m.kind === "reply" || m.kind === "confirmation"],
  ["interview", "Interviews", m => m.kind === "interview"], ["rejection", "Rejections", m => m.kind === "rejection"], ["sent", "You wrote", m => m.kind === "sent"]];

async function renderInbox() {
  if (!state.status) await loadStatus().catch(() => {});  // opened first: without this it would offer to connect a connected mailbox
  const ready = !isOwner() || state.status?.mail?.ready;
  frame("inbox", `<a class="back" href="#/">${icon("back")}Jobs</a><div class="screen-head" style="display:flex;align-items:end;justify-content:space-between;gap:12px">
      <div><h1 class="title-xl">Mail</h1>${ready && isOwner() ? `<p class="small muted">${state.status.mail.lastCheck ? `Checked ${ago(state.status.mail.lastCheck)}` : "Not checked yet"}</p>` : ""}</div>
      ${ready && isOwner() ? `<button class="btn btn-secondary btn-sm" type="button" data-check-mail>Check now</button>` : ""}</div>
    ${ready ? "" : `<div class="sec stack" style="margin-bottom:14px"><p class="title-md">Connect your email</p>
      <p class="small muted">Then replies, invitations and rejections land here. Sift only reads your mail.</p>
      <a class="btn btn-primary" href="#/settings/mail" style="justify-self:start">Connect email</a></div>`}
    <div class="chips" id="mail-filters" role="tablist" aria-label="Kind of mail"></div>
    <div id="mail-loose"></div>
    <div id="inbox" class="mail-list">${'<div class="skeleton"></div>'.repeat(3)}</div>`);
  $("[data-check-mail]")?.addEventListener("click", async e => { e.currentTarget.disabled = true; await checkMail(); renderInbox(); }, { signal: state.ctl.signal });
  let all = [];
  try { await loadInbox(); all = (await api("/api/mails?all=true")).mails; } catch (ex) { toast(ex.message); }
  const box = $("#inbox"), bar = $("#mail-filters"), loose = $("#mail-loose");
  if (!box) return;
  // Mails that read like an answer to an application but belong to no saved job. Shown first: they are the ones that would be missed.
  const paintLoose = () => {
    loose.innerHTML = state.loose?.length ? `<h2 class="label loose-h">Not linked to a job</h2><div class="mail-list">${state.loose.map(m => `<div class="mail-item loose" data-msgid="${esc(m.msgid)}">
      <span style="min-width:0;display:grid;gap:2px">
        <span class="mail-head"><b>${esc(m.senderName || m.sender)}</b><span class="when num">${fmt(m.date)}</span></span>
        <span class="mail-subject">${esc(m.subject || "(no subject)")}</span>
        ${m.body ? `<span class="small muted clamp2">${esc(m.body)}</span>` : ""}
        <span class="row-actions">${m.gmail ? `<a class="btn btn-sm btn-secondary" href="${esc(m.gmail)}" target="_blank" rel="noopener">Open in Gmail</a>` : ""}
          ${isOwner() ? `<button class="btn btn-sm btn-quiet" type="button" data-loose-done>Not about a job</button>` : ""}</span>
      </span></div>`).join("")}</div>` : "";
  };
  loose.addEventListener("click", async e => {
    const b = e.target.closest("[data-loose-done]"), id = b?.closest("[data-msgid]").dataset.msgid;
    if (!b) return;
    try { await api("/api/mails/loose/dismiss", { method: "POST", json: { msgid: id } }); state.loose = state.loose.filter(m => m.msgid !== id); paintLoose(); } catch (ex) { toast(ex.message); }
  });
  paintLoose();
  const paint = () => {
    const key = state.mailFilter || "all", test = MAIL_FILTERS.find(f => f[0] === key)[2];
    bar.innerHTML = all.length ? MAIL_FILTERS.map(([k, label, t]) => { const n = all.filter(t).length;
      return n || k === "all" ? `<button class="chip" type="button" role="tab" data-filter="${k}" aria-selected="${k === key}">${label}<span class="num">${n}</span></button>` : ""; }).join("") : "";
    const list = all.filter(test);
    box.innerHTML = list.length ? list.map((m, i) => `<a class="mail-item ${m.seen || m.kind === "sent" ? "" : "unseen"}" href="#/job/${encodeURIComponent(m.jobId)}" data-job="${esc(m.jobId)}" style="--i:${i}">
      <span style="min-width:0;display:grid;gap:2px">
        <span class="mail-head"><b>${esc(m.company || "Company")}</b>${mailTag(m)}<span class="when num">${fmt(m.date)}</span></span>
        <span class="mail-subject">${esc(m.subject || "(no subject)")}</span>
        ${m.body ? `<span class="small muted clamp2">${esc(m.body)}</span>` : ""}
      </span></a>`).join("")
      : `<div class="empty">${SIEVE}<p class="title-md">${all.length ? "Nothing of this kind" : "No mail yet"}</p><p class="muted">${all.length ? "Pick another kind above." : "When you apply by mail or a company answers, it shows up here."}</p></div>`;
    $$("[data-job]", box).forEach(a => a.addEventListener("click", () => { state.openMail = true; }));
  };
  box.classList.add("stagger");
  bar.addEventListener("click", e => { const b = e.target.closest("[data-filter]"); if (b) { state.mailFilter = b.dataset.filter; paint(); } });
  paint();
}

// Calendar: what happened and what is planned, on a month and as a list. The people who help see it too, without the words of the mails.
const CAL_KIND = { applied: "Applied", sent: "You wrote", reply: "Reply", invite: "Interview invitation", interview: "Interview", call: "Call",
  rejection: "Rejection", offer: "Offer", followup: "Follow up due", deadline: "Deadline to apply" };
const monthOf = iso => iso.slice(0, 7);
const monthName = ym => new Date(ym + "-15T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const shiftMonth = (ym, by) => { const d = new Date(ym + "-15T12:00:00"); d.setMonth(d.getMonth() + by); return d.toISOString().slice(0, 7); };
const dayName = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const calMark = k => `<i class="cm ${k}" aria-hidden="true"></i>`;

async function renderCalendar() {
  const owner = isOwner();
  if (state.screen !== "calendar") frame("calendar", `<a class="back" href="#/">${icon("back")}Jobs</a><header class="screen-head"><h1 class="title-xl">Calendar</h1></header><div class="skeleton" style="height:320px"></div>`);
  let d;
  try { d = await api("/api/calendar"); } catch (ex) { toast(ex.message); return; }
  if (parseRoute().name !== "calendar") return;
  const cal = state.cal = { month: monthOf(d.today), day: null, ...(state.cal || {}), entries: d.entries, today: d.today };
  const next = d.entries.find(e => e.date >= d.today && ["interview", "call", "deadline", "followup"].includes(e.kind));
  frame("calendar", `
    <a class="back" href="#/">${icon("back")}Jobs</a>
    <header class="screen-head" style="display:flex;align-items:end;justify-content:space-between;gap:12px">
      <div><h1 class="title-xl">Calendar</h1>
        ${next ? `<p class="muted">Next: ${esc(CAL_KIND[next.kind].toLowerCase())}${next.company ? ` at ${esc(next.company)}` : ""}, ${esc(dayName(next.date))}${next.time ? ` at ${next.time}` : ""}.</p>`
          : owner ? "" : `<p class="muted">What happens in ${esc(ownerName())}'s job search.</p>`}</div>
      ${owner ? `<button class="btn btn-secondary btn-sm" type="button" data-plan>${icon("plus")}Add</button>` : ""}</header>
    <div class="cal-layout"><section class="cal" id="cal"></section><section id="agenda" class="agenda"></section></div>`);
  $("[data-plan]")?.addEventListener("click", () => openPlan());
  $("#cal").addEventListener("click", e => {
    const nav = e.target.closest("[data-month]"), day = e.target.closest("[data-day]");
    if (nav) { cal.month = nav.dataset.month === "today" ? monthOf(cal.today) : shiftMonth(cal.month, +nav.dataset.month); cal.day = null; paintCalendar(+nav.dataset.month || 0); }
    if (day) { cal.day = cal.day === day.dataset.day ? null : day.dataset.day; paintCalendar(); }
  });
  $("#agenda").addEventListener("click", e => {
    const b = e.target.closest("[data-plan-job]");
    if (b) { e.preventDefault(); openPlan(b.dataset.planJob); }
    else if (e.target.closest("[data-mail]")) state.openMail = true;
  });
  paintCalendar();
}

function paintCalendar(dir = 0) {
  const cal = state.cal, box = $("#cal"), agenda = $("#agenda");
  if (!box) return;
  const byDay = {};
  for (const e of cal.entries) (byDay[e.date] ||= []).push(e);
  const first = new Date(cal.month + "-01T12:00:00"), lead = (first.getDay() + 6) % 7;  // weeks start on Monday
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(`<span class="cal-day out"></span>`);
  for (let n = 1; n <= days; n++) {
    const iso = `${cal.month}-${String(n).padStart(2, "0")}`, list = byDay[iso] || [];
    const kinds = [...new Set(list.map(e => e.kind))];
    cells.push(`<button class="cal-day ${iso === cal.today ? "today" : ""} ${list.length ? "has" : ""}" type="button" data-day="${iso}" aria-pressed="${cal.day === iso}"
      aria-label="${esc(dayName(iso))}${list.length ? `, ${list.map(e => CAL_KIND[e.kind]).join(", ")}` : ""}"><b class="num">${n}</b>
      <span class="cal-marks">${kinds.slice(0, 3).map(calMark).join("")}${kinds.length > 3 ? `<i class="more num">+${kinds.length - 3}</i>` : ""}</span></button>`);
  }
  box.innerHTML = `<div class="cal-bar"><h2 class="title-md">${monthName(cal.month)}</h2>
      <span class="cal-nav">${cal.month === monthOf(cal.today) ? "" : `<button class="btn btn-sm btn-quiet" type="button" data-month="today">Today</button>`}
        <button class="icon-btn" type="button" data-month="-1" aria-label="Month before">${icon("back")}</button>
        <button class="icon-btn flip" type="button" data-month="1" aria-label="Month after">${icon("back")}</button></span></div>
    <div class="cal-week">${["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(x => `<span>${x}</span>`).join("")}</div>
    <div class="cal-grid" ${dir ? `data-enter="${dir > 0 ? "next" : "prev"}"` : ""}>${cells.join("")}</div>
    <ul class="cal-key">${["applied", "reply", "interview", "rejection", "followup"].map(k => `<li>${calMark(k)}${{ applied: "You applied or wrote", reply: "They answered", interview: "Interview", rejection: "Rejection", followup: "Planned" }[k]}</li>`).join("")}</ul>`;

  const row = e => {
    const owner = isOwner();
    return `<a class="ag-row" href="#/job/${encodeURIComponent(e.jobId)}" ${e.mailId ? "data-mail" : ""}>
      ${calMark(e.kind)}<span class="ag-what"><span><b>${CAL_KIND[e.kind]}</b> · ${esc(e.company || "Company unknown")}${e.role ? `<span class="muted"> · ${esc(e.role)}</span>` : ""}</span>
        ${e.text ? `<span class="small muted clamp2">${esc(e.text)}</span>` : ""}
        ${owner && e.kind === "invite" ? `<button class="btn btn-sm btn-secondary" type="button" data-plan-job="${esc(e.jobId)}" style="margin-top:6px;justify-self:start">Set the interview date</button>` : ""}</span>
      <span class="ag-time num">${e.time || ""}</span></a>`;
  };
  const group = list => {
    const days = [...new Set(list.map(e => e.date))];
    return days.map(day => `<div class="ag-day"><h3 class="label ${day === cal.today ? "now" : ""}">${day === cal.today ? "Today · " : ""}${esc(dayName(day))}</h3>${list.filter(e => e.date === day).map(row).join("")}</div>`).join("");
  };
  const inMonth = cal.entries.filter(e => monthOf(e.date) === cal.month);
  if (cal.day) {
    const list = byDay[cal.day] || [];
    agenda.innerHTML = list.length ? group(list) : `<div class="ag-day"><h3 class="label">${esc(dayName(cal.day))}</h3><p class="muted" style="padding:14px 0">Nothing on this day.</p></div>`;
  } else {
    const ahead = cal.month === monthOf(cal.today) ? cal.entries.filter(e => e.date >= cal.today).slice(0, 6) : [];
    const past = inMonth.filter(e => !ahead.includes(e)).reverse();
    agenda.innerHTML = (ahead.length ? `<h2 class="label ag-title">Coming up</h2>${group(ahead)}` : "")
      + (past.length ? `<h2 class="label ag-title">${ahead.length ? "Earlier this month" : esc(monthName(cal.month))}</h2>${group(past)}` : "")
      || `<div class="empty">${SIEVE}<p class="title-md">Nothing in ${esc(monthName(cal.month))}</p>
          <p class="muted">${isOwner() ? "Applications, answers and interviews show up on their day." : "Applications, answers and interviews show up on their day."}</p></div>`;
  }
}

// Plan something with a date: an interview or a call. It lands on the job's timeline and in the calendar, and you are reminded the day before.
function openPlan(jobId = "") {
  const jobs = state.jobs.filter(j => !["Rejected", "Withdrawn"].includes(j.status));
  if (!jobs.length) return toast("Save a job first, then plan an interview for it.");
  openSheet(`
    <h2 id="sheet-title" class="title-lg">Add to the calendar</h2>
    <form class="form" id="plan-form">
      <label class="field-label">Job<select class="field" name="job">${jobs.map(j => `<option value="${esc(j.id)}" ${j.id === jobId ? "selected" : ""}>${esc(j.company || "Company unknown")}${j.role ? ` · ${esc(j.role)}` : ""}</option>`).join("")}</select></label>
      <label class="field-label">What<select class="field" name="kind"><option>Interview</option><option>Call</option></select></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <label class="field-label">Day<input class="field" type="date" name="date" required value="${state.cal?.day || todayISO()}"></label>
        <label class="field-label">Time<input class="field" type="time" name="time"></label></div>
      <label class="field-label">Note<input class="field" name="note" placeholder="For example: video call with the team lead" autocomplete="off"></label>
      <p class="error" data-error role="alert"></p>
      <button class="btn btn-primary btn-lg" type="submit">Add</button>
    </form>`, sh => {
    const f = $("#plan-form", sh);
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const text = [f.time.value, f.note.value.trim()].filter(Boolean).join(" · ");
      try {
        await api(`/api/jobs/${encodeURIComponent(f.job.value)}/events`, { method: "POST", json: { kind: f.kind.value, date: f.date.value, text } });
        if (f.kind.value === "Interview") { const j = state.jobs.find(x => x.id === f.job.value); if (j && ["To apply", "Applied", "Waiting"].includes(j.status)) await api(`/api/jobs/${encodeURIComponent(j.id)}`, { method: "PATCH", json: { status: "Interview" } }); }
        closeSheet(); toast(`${f.kind.value} added for ${fmt(f.date.value)}`);
        if (state.cal) { state.cal.month = monthOf(f.date.value); state.cal.day = f.date.value; }
        loadJobs();
        loadStatus().catch(() => {});  // the calendar has something in it now, so Jobs shows the way to it
        if (parseRoute().name === "calendar") renderCalendar();
      } catch (ex) { $("[data-error]", f).textContent = ex.message; }
    });
  });
}

async function loadJobs() {
  state.jobs = await api("/api/jobs");
  state.loaded = true;
  setTimeout(keepForLater, 1500);
  if (parseRoute().name === "jobs" && $("#list")) {
    const counts = Object.fromEntries(Object.keys(GROUPS).map(g => [g, state.jobs.filter(j => GROUPS[g].includes(j.status)).length]));
    $$("[data-group]").forEach(b => { $(".count", b).textContent = counts[b.dataset.group]; });
    if (state.jobs.length > SEARCH_FROM && !$("#q")) return renderJobs();
    const s = $("#summary");
    if (s) s.innerHTML = summaryLine();
    renderList();
    homeMap();
  }
}

async function loadStatus() { state.status = await api("/api/status"); paintFindCount(); paintSideLinks(); }

// Find: jobs Sift looked up for the titles and places you asked for. Open one to see what it is, then save or skip it.

const onFind = () => { const r = parseRoute(); return r.name === "find" && !r.id; };
async function renderFind() {
  if (state.screen !== "find") frame("find", `<header class="screen-head"><h1 class="title-xl">Find</h1></header>${'<div class="skeleton"></div>'.repeat(4)}`);
  try { state.finds = await api("/api/finds"); state.findSpots = null; await matchWords(); } catch (ex) { toast(ex.message); return; }
  if (!onFind()) return;
  paintFind();
  const stale = !state.finds.at || Date.now() - new Date(state.finds.at) > 12 * 3600e3;
  if (offline.away) return;
  if (state.finds.ready && stale) searchFinds(); else if (onCards()) deckAhead(); else readAhead();
}

const findMeta = f => {
  const x = f.facts || {};
  return [place(f), ago(f.posted), f.read && x.years ? `asks ${x.years} ${x.years === 1 ? "year" : "years"}` : "",
    f.read && f.workSetup && f.workSetup !== "Unknown" ? f.workSetup : "", f.hours, f.salary, f.source ? `on ${f.source}` : "", f.rank > f.score ? "moved up" : f.rank < f.score ? "moved down" : ""].filter(Boolean).map(esc).join(" · ");
};

function findRow(f, i = 0) {
  return `<article class="find" data-fid="${esc(f.id)}" style="--i:${i}">
    <button class="find-head" type="button" aria-expanded="false">
      <span class="who"><span class="company">${esc(f.title)}</span><span class="role">${esc(f.company || "Company unknown")}</span>
        <span class="meta">${findMeta(f)}</span>${aboutLine(f)}</span>
      ${scoreBadge(f)}
    </button>
    <div class="find-body" hidden></div>
  </article>`;
}

function findBody(f) {
  const x = f.facts || {};
  const rows = (f.reasons || []).filter(r => ["field", "level", "experience", "cv", "degree", "languages", "distance", "pay"].includes(r.key));
  return `${f.read ? "" : `<p class="small muted">The posting could not be read, so this is a guess from the title.</p>`}
    ${x.tasks?.length ? `<h3 class="label">What you would do</h3><ul class="tasks">${x.tasks.slice(0, 4).map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    ${x.mix?.length ? `<h3 class="label">What kind of work it is</h3>${mixBar(x.mix)}` : ""}
    ${rows.length ? `<h3 class="label">How it fits you</h3><ul class="spec">${rows.map(r => specRow(r, x)).join("")}</ul>` : ""}
    ${(f.moved || []).map(m => `<p class="small muted moved">${f.rank < f.score ? "Moved down" : "Moved up"}: ${esc(m)}</p>`).join("")}
    ${levelFix(f.level)}
    <div class="row-actions"><button class="btn btn-primary" type="button" data-save>${icon("plus")}Save to my jobs</button>
      <button class="btn btn-secondary" type="button" data-skip>Not for me</button>
      <button class="btn btn-quiet" type="button" data-compare>Compare</button>
      <a class="btn btn-quiet" href="${esc(f.link)}" target="_blank" rel="noopener">${icon("open")}Posting</a></div>`;
}

// Feedback. When Sift read the level wrong you say what it is; when you skip a job you can say why, and jobs like it
// move down the list.
const LEVELS = [["intern", "Internship"], ["junior", "Junior"], ["mid", "Mid"], ["senior", "Senior"]];
const levelFix = now => `<details class="fix"><summary class="small muted">Level wrong?</summary>
  <div class="fchips">${LEVELS.map(([k, l]) => `<button class="fchip" type="button" data-level="${k}" aria-pressed="${k === now}">${l}</button>`).join("")}</div></details>`;
const WHY = [["senior", "Too senior", () => true, () => "Jobs like it move down."],
  ["field", "Wrong field", () => true, () => "Jobs in this field move down."],
  ["far", "Too far", f => f.distanceKm != null, f => `Jobs ${Math.round(f.distanceKm)} km away or more move down.`],
  ["language", "Language", f => f.facts?.languages?.length, () => "Jobs asking for that language move down."],
  ["company", "This company", f => f.company, f => `${f.company} stays hidden.`],
  ["", "Other reason", () => true, () => "It will not come back."]];
const whyHtml = f => `<div class="why"><p class="small muted">Why not? Jobs like it then move down.</p>
  <div class="fchips">${WHY.filter(w => w[2](f)).map(([k, l]) => `<button class="fchip" type="button" data-why="${k}">${l}</button>`).join("")}</div></div>`;

// Two jobs side by side: every row of "How it fits you", then the skills.
const comparable = j => ({ id: j.id, title: j.title || j.role, company: j.company, score: j.score, reasons: j.reasons || [], have: j.have || [], need: j.need || [] });
function compareWith(j) {
  state.compare = [...(state.compare || []).filter(x => x.id !== j.id), comparable(j)].slice(-2);
  if (state.compare.length < 2) return toast("Open a second job and press Compare.", { ms: 5000 });
  const [a, b] = state.compare, both = [a, b];
  const keys = [...new Set(both.flatMap(j => j.reasons.map(r => r.key)))];
  const part = (j, k) => j.reasons.find(r => r.key === k);
  const cell = (j, k) => { const r = part(j, k); return `<td>${r ? `${esc(r.note)}${r.max ? ` <span class="num muted">${r.points}/${r.max}</span>` : ""}` : ""}</td>`; };
  const tags = (list, cls) => `<td><span class="chips">${list.map(x => `<span class="tag ${cls}">${esc(x)}</span>`).join("")}</span></td>`;
  state.compare = [];
  openSheet(`<h2 class="title-md">Side by side</h2><table class="cmp">
    <thead><tr><td></td>${both.map(j => `<th scope="col"><b class="num">${j.score ?? ""}</b>${esc(j.title)}<span class="small muted">${esc(j.company || "")}</span></th>`).join("")}</tr></thead>
    <tbody>${keys.map(k => `<tr><th scope="row">${esc((part(a, k) || part(b, k)).label)}</th>${cell(a, k)}${cell(b, k)}</tr>`).join("")}
      <tr><th scope="row">You have</th>${both.map(j => tags(j.have, "top")).join("")}</tr>
      <tr><th scope="row">You would need</th>${both.map(j => tags(j.need, "maybe")).join("")}</tr></tbody></table>
    <div class="row-actions" style="margin-top:18px"><button class="btn btn-secondary" type="button" data-close>Close</button></div>`);
}
// On a saved job the same two buttons work from the job page.
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-level], [data-compare]");
  if (!b || b.closest(".find") || parseRoute().name !== "job" || !state.job) return;
  if (b.matches("[data-compare]")) return compareWith(state.job);
  try {
    await api(`/api/jobs/${encodeURIComponent(state.job.id)}`, { method: "PATCH", json: { level: b.dataset.level } });
    toast("Level corrected.");
    route();
  } catch (ex) { toast(ex.message); }
});

// The filter on Find: beside the list on a computer, a sheet on a phone. Sliders for how new, how well paid and how
// near; choices for the rest, each with how many jobs it would leave. The list follows at once. What a posting does not
// say stays unknown, and unknown never matches.
const FIND_GROUPS = [["setup", "Work setup", ["Hybrid", "Remote", "On site"]], ["type", "Kind", ["Job", "Internship", "Working student", "Programme"]],
  ["hours", "Hours", ["Full time", "Part time"]], ["level", "Level", ["Junior", "Mid", "Senior"]]];
const FIND_SLIDERS = {
  fit: ["Fit", [0, 50, 60, 70, 80], v => !v ? "Any" : `${v} and up`],
  age: ["Posted", [0, 30, 14, 7, 3, 1], v => !v ? "Any time" : v === 1 ? "Today" : `Last ${v} days`],
  pay: ["Pay per year", [0, 1, 20000, 30000, 40000, 50000, 60000, 80000], v => !v ? "Any" : v === 1 ? "Stated" : `From €${v / 1000}k`],
  km: ["From home", [0, 100, 50, 25, 10], v => !v ? "Any distance" : `Within ${v} km`],
};
const NO_FILTER = () => ({ fit: 0, age: 0, pay: 0, km: 0, setup: [], type: [], hours: [], level: [], skill: [], out: [], site: [], words: [] });
const FIND_SLIDES = ["fit", "age", "pay", "km"], FIND_CHOICES = ["setup", "type", "hours", "level", "skill", "out", "site"];
const FIND_OUT = { "A language I lack": "languages", "A degree above mine": "degree" };
function findFilter() {
  if (!state.findFilter) {
    let saved = {};
    try { saved = JSON.parse(store.get("find-filter") || "{}"); } catch { /* start empty */ }
    state.findFilter = { ...NO_FILTER(), ...Object.fromEntries(Object.entries(saved).filter(([k]) => k in NO_FILTER())) };
    for (const k of FIND_SLIDES) state.findFilter[k] = +state.findFilter[k] || 0;
  }
  return state.findFilter;
}
const daysOld = f => f.posted ? Math.floor((Date.now() - new Date(f.posted.slice(0, 10) + "T12:00:00")) / 864e5) : null;
// Does this job have that choice? For skills and for what to leave out every chosen one must hold, elsewhere any one.
const findHas = {
  setup: (f, v) => f.workSetup === v, type: (f, v) => f.type === v, hours: (f, v) => f.hours === v, site: (f, v) => f.source === v,
  level: (f, v) => ({ junior: "Junior", mid: "Mid", senior: "Senior" })[f.level] === v,
  skill: (f, v) => f.have.includes(v) || f.need.includes(v),
  out: (f, v) => !f.reasons.some(r => r.key === FIND_OUT[v] && r.tone === "bad"),
};
const findAll = k => k === "skill" || k === "out";
const findPick = (f, k, values) => findAll(k) ? values.every(v => findHas[k](f, v)) : values.some(v => findHas[k](f, v));
async function matchWords() {
  const w = findFilter().words;
  state.findIds = w.length ? new Set((await api(`/api/finds/match?q=${encodeURIComponent(w.join(" "))}`)).ids) : null;
}
function findMatch(f, x, skip = "") {
  const d = daysOld(f);
  if (x.fit && !(f.score >= x.fit)) return false;
  if (x.words.length && state.findIds && !state.findIds.has(f.id)) return false;
  if (x.age && (d === null || d >= x.age)) return false;
  if (x.pay && !(f.salary && (x.pay === 1 || payPerYear(f.salary) >= x.pay))) return false;
  if (x.km && f.workSetup !== "Remote" && !(f.distanceKm != null && f.distanceKm <= x.km)) return false;
  for (const k of FIND_CHOICES) if (skip !== k && x[k].length && !findPick(f, k, x[k])) return false;
  return true;
}
const findShown = () => state.finds.items.filter(f => findMatch(f, findFilter()));
const findActive = () => { const x = findFilter(); return FIND_SLIDES.filter(k => x[k]).length + FIND_CHOICES.reduce((n, k) => n + x[k].length, 0) + x.words.length; };

// What is switched on, as chips above the list: tap one to switch it off. A search you use often can be kept.
const filterName = x => [...FIND_SLIDES.filter(k => x[k]).map(k => FIND_SLIDERS[k][2](x[k])), ...FIND_CHOICES.flatMap(k => x[k]), ...x.words.map(w => `"${w}"`)].join(" · ");
const keptSearches = () => { try { return JSON.parse(store.get("find-kept") || "[]"); } catch { return []; } };
function findChips() {
  const x = findFilter(), kept = keptSearches(), name = filterName(x);
  const on = [...FIND_SLIDES.filter(k => x[k]).map(k => `<button class="fchip" type="button" aria-pressed="true" data-f-zero="${k}">${FIND_SLIDERS[k][2](x[k])}<span aria-hidden="true">×</span></button>`),
    ...[...FIND_CHOICES, "words"].flatMap(k => x[k].map(v => `<button class="fchip" type="button" aria-pressed="true" data-f="${k}" data-v="${esc(v)}">${esc(k === "out" ? `Not: ${v.toLowerCase()}` : v)}<span aria-hidden="true">×</span></button>`))];
  return `${on.join("")}${on.length && !kept.some(s => s.name === name) ? `<button class="fchip" type="button" data-f-keep>Keep this search</button>` : ""}
    ${kept.filter(s => s.name !== name).map(s => `<span class="fkept"><button class="fchip" type="button" data-f-use="${esc(s.name)}">${esc(s.name)}</button><button class="fchip" type="button" data-f-forget="${esc(s.name)}" aria-label="Forget this search">×</button></span>`).join("")}`;
}
function onFindSearch(e) {
  e.preventDefault();
  const input = $("input", e.target), all = state.finds.items, x = findFilter();
  const { filter, words } = parseSearch(input.value, { sites: [...new Set(all.map(f => f.source).filter(Boolean))], skills: [...new Set(all.flatMap(f => [...f.have, ...f.need]))] });
  for (const [k, v] of Object.entries(filter)) x[k] = Array.isArray(v) ? [...new Set([...x[k], ...v])] : v;
  x.words = [...new Set([...x.words, ...words])].slice(0, 6);
  input.value = "";
  filterChanged(true).then(() => paintPanels());
}

function findFilterHtml() {
  const x = findFilter(), all = state.finds.items;
  const chip = (k, v) => {
    const on = x[k].includes(v), n = all.filter(f => findMatch(f, x, k) && findPick(f, k, findAll(k) ? [...x[k].filter(o => o !== v), v] : [v])).length;
    return `<button class="fchip" type="button" data-f="${k}" data-v="${esc(v)}" aria-pressed="${on}" ${n || on ? "" : "disabled"}>${esc(v)}<span class="num">${n}</span></button>`;
  };
  const group = (title, values, k) => `<fieldset class="fgroup"><legend>${title}</legend><div class="fchips">${values.map(v => chip(k, v)).join("")}</div></fieldset>`;
  const slider = k => {
    const [title, steps, say] = FIND_SLIDERS[k], i = Math.max(0, steps.indexOf(x[k]));
    return `<label class="fgroup fslider"><span class="fslider-head"><span>${title}</span><output>${say(steps[i])}</output></span>
      <input type="range" min="0" max="${steps.length - 1}" step="1" value="${i}" data-fs="${k}" style="--at:${i / (steps.length - 1)}" aria-valuetext="${say(steps[i])}"></label>`;
  };
  const sites = [...new Set(all.map(f => f.source).filter(Boolean))].sort();
  const count = {};
  for (const f of all) for (const s of [...f.have, ...f.need]) count[s] = (count[s] || 0) + 1;
  const skills = [...new Set([...x.skill, ...Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 8)])];
  const unread = all.filter(f => !f.read).length;
  // Fit, age, distance, setup, kind and level are what a list is narrowed by nearly every time. The rest waits behind one line.
  const byKey = Object.fromEntries(FIND_GROUPS.map(g => [g[0], g])), more = (x.pay ? 1 : 0) + ["hours", "skill", "out", "site"].reduce((n, k) => n + x[k].length, 0);
  return `<div class="ffilter-head"><h2 class="title-md">Filter</h2>${findActive() ? `<button class="btn btn-sm btn-quiet" type="button" data-f-clear>Clear</button>` : ""}</div>
    ${slider("fit")}${slider("age")}${state.finds.items.some(f => f.distanceKm != null) ? slider("km") : ""}
    ${["setup", "type", "level"].map(k => group(byKey[k][1], byKey[k][2], k)).join("")}
    <details class="fmore" ${more || store.get("find-more") ? "open" : ""}><summary>More filters${more ? `<span class="num">${more}</span>` : ""}</summary>
    ${slider("pay")}${group(byKey.hours[1], byKey.hours[2], "hours")}
    ${skills.length ? group("Names the skill", skills, "skill") : ""}
    ${group("Leave out jobs that ask for", Object.keys(FIND_OUT), "out")}
    ${sites.length > 1 ? group("Site", sites, "site") : ""}
    ${state.finds.hidden?.length ? `<fieldset class="fgroup"><legend>Hidden companies</legend><div class="fchips">${state.finds.hidden.map(c =>
      `<button class="fchip" type="button" data-unhide="${esc(c)}" aria-label="Show ${esc(c)} again">${esc(c)}<span aria-hidden="true">×</span></button>`).join("")}</div></fieldset>` : ""}
    </details>
    ${unread ? `<p class="small muted fnote">${plural(unread, "job")} not read yet: setup, hours and pay unknown. <button type="button" data-f-read>Read them</button></p>` : ""}
    <div class="row-actions" style="margin-top:18px"><button class="btn btn-primary" type="button" data-close data-f-show>Show ${plural(findShown().length, "job")}</button></div>`;
}

function paintPanels(focus = "") {
  $$("[data-ffilter]").forEach(p => {
    const had = p.contains(document.activeElement);
    p.innerHTML = findFilterHtml();
    if (had && focus) $(focus, p)?.focus();
  });
  paintFilterCount();
}
function paintFilterCount() {
  const note = $("#find-note"), n = $("[data-filter-open] .num"), show = $("[data-f-show]");
  if (note && !$("[data-search]")?.disabled) note.textContent = findNote();
  if (n) { n.textContent = findActive(); n.hidden = !findActive(); }
  if (show) show.textContent = `Show ${plural(findShown().length, "job")}`;
}
async function filterChanged(words = false) {
  store.set("find-filter", JSON.stringify(findFilter()));
  if (words) await matchWords().catch(ex => toast(ex.message));
  const list = $("#finds"), chips = $("#find-chips");
  if (list) { list.classList.add("quick"); list.innerHTML = findList(); }
  if ($("#deck")) { state.deckTop = null; paintDeck(); }
  if (chips) chips.innerHTML = findChips();
}

async function onFilterClick(e) {
  const b = e.target.closest("button"), x = findFilter(), d = b?.dataset, kept = keptSearches(), words = x.words.join(" ");
  if (!b) return;
  if (b.matches("[data-f-read]")) { b.disabled = true; b.textContent = "Reading"; readAhead(999); return; }
  if (b.matches("[data-f-clear]")) Object.assign(x, NO_FILTER());
  else if (d.fZero) x[d.fZero] = 0;
  else if (b.matches("[data-f-keep]")) store.set("find-kept", JSON.stringify([...kept, { name: filterName(x), filter: x }].slice(-6)));
  else if (d.fUse) Object.assign(x, NO_FILTER(), JSON.parse(JSON.stringify(kept.find(s => s.name === d.fUse)?.filter || {})));
  else if (d.fForget) store.set("find-kept", JSON.stringify(kept.filter(s => s.name !== d.fForget)));
  else if (d.unhide) { try { state.finds = await api("/api/finds/hidden", { method: "POST", json: { company: d.unhide, hide: false } }); } catch (ex) { return toast(ex.message); } }
  else if (d.f) x[d.f] = x[d.f].includes(d.v) ? x[d.f].filter(v => v !== d.v) : [...x[d.f], d.v];
  else return;
  await filterChanged(words !== x.words.join(" "));
  paintPanels(d.f ? `[data-f="${d.f}"][data-v="${CSS.escape(d.v)}"]` : "[data-fs]");
}
// A slider answers while it moves: its own words and the list follow each step, and the counts on the other choices
// catch up when it is let go, so the thumb is never taken from under the finger.
function onFilterSlide(e) {
  const r = e.target.closest("[data-fs]");
  if (!r) return;
  const k = r.dataset.fs, [, steps, say] = FIND_SLIDERS[k];
  if (e.type === "change") return paintPanels(`[data-fs="${k}"]`);
  findFilter()[k] = steps[+r.value];
  r.style.setProperty("--at", +r.value / (steps.length - 1));
  r.setAttribute("aria-valuetext", say(steps[+r.value]));
  $("output", r.closest(".fslider")).textContent = say(steps[+r.value]);
  filterChanged();
  paintFilterCount();
}
const bindFilter = el => { el.addEventListener("click", onFilterClick); el.addEventListener("input", onFilterSlide); el.addEventListener("change", onFilterSlide);
  el.addEventListener("toggle", e => { if (e.target.matches(".fmore")) store.set("find-more", e.target.open ? "1" : ""); }, true); };

function openFilter() {
  openSheet(`<div data-ffilter>${findFilterHtml()}</div>`, s => bindFilter($("[data-ffilter]", s)));
}

function paintFind() {
  const d = state.finds;
  if (d.ready && onCards()) return paintCards();
  const want = d.ready ? `${d.roles.join(", ")}${d.where.length ? ` in ${d.where.join(", ")}` : ""}` : "";
  frame("find", `
    <header class="screen-head"><h1 class="title-xl">Find</h1>
      <p class="${d.ready ? "small muted" : "muted"}">${d.ready ? `${esc(want)} · <a class="link" href="#/settings/profile">Change</a>` : "Say which jobs you want, and Sift looks for them and tells you how each one fits."}</p></header>
    ${d.ready ? `<div class="find-main">
        <div class="find-bar"><span class="small muted" id="find-note">${findNote()}</span>
          <span class="find-tools">${isPhone() ? `<button class="btn btn-secondary btn-sm" type="button" data-cards>Cards</button>` : ""}<button class="btn btn-secondary btn-sm" type="button" data-find-view>${icon(findOnMap() ? "jobs" : "map")}${findOnMap() ? "List" : "Map"}</button>
            <button class="btn btn-secondary btn-sm filter-open" type="button" data-filter-open>Filter<span class="num" ${findActive() ? "" : "hidden"}>${findActive()}</span></button>
            <button class="btn btn-secondary btn-sm" type="button" data-search>Search again</button></span></div>
        <form class="search find-q" role="search">${icon("search")}<input class="field" type="search" enterkeyhint="search" autocomplete="off"
          placeholder="remote python internship within 25 km" aria-label="Search the jobs Sift found"></form>
        <div class="fchips" id="find-chips">${findChips()}</div>
        <div class="home ${findOnMap() ? "has-map" : ""}"><div class="map home-map" id="find-map" ${findOnMap() ? "" : "hidden"}><div class="canvas"></div></div><div>
        <div id="finds" class="list">${findList()}</div>${findSources()}
        <details class="weaker" id="find-about"><summary><span>About these jobs</span>${icon("chev")}</summary><div data-about><div class="skeleton"></div></div></details></div></div></div>`
    : `<a class="btn btn-primary" href="#/settings/profile">Say what you are looking for</a>`}`);
  $("[data-search]")?.addEventListener("click", searchFinds);
  $("#finds")?.addEventListener("click", onFindClick);
  $("#finds")?.addEventListener("click", onFilterClick);
  $("#find-chips")?.addEventListener("click", onFilterClick);
  $(".find-q")?.addEventListener("submit", onFindSearch);
  $("[data-filter-open]")?.addEventListener("click", openFilter);
  $("[data-cards]")?.addEventListener("click", () => { store.set("find-view", ""); paintFind(); deckAhead(); });
  $("[data-find-view]")?.addEventListener("click", () => { store.set("find-view", findOnMap() ? "list" : "map"); state.findPlace = null; paintFind(); });
  $("#finds")?.addEventListener("click", e => { if (e.target.closest("[data-all-places]")) { state.findPlace = null; $("#finds").innerHTML = findList(); } });
  // The marks follow the list: whenever its rows change (a filter, a save, a skip), the map is drawn again.
  if ($("#finds") && findOnMap()) { new MutationObserver(drawFindMap).observe($("#finds"), { childList: true }); drawFindMap(); }
  $("#find-about")?.addEventListener("toggle", async e => {
    const box = $("[data-about]", e.target);
    if (!e.target.open || box.dataset.done) return;
    box.dataset.done = "1";
    try { box.innerHTML = aboutJobsHtml(await api("/api/market")); } catch (ex) { box.dataset.done = ""; toast(ex.message); }
  });
}

const findNote = () => {
  const d = state.finds, n = d.items.length, shown = findShown().length;
  if (onCards()) return `${deck().length} to look at`;
  return n ? `${shown < n ? `${shown} of ${plural(n, "job")}` : plural(n, "job")}${d.at ? ` · searched ${ago(d.at)}` : ""}` : d.at ? `Searched ${ago(d.at)}` : "";
};
// Where the last search looked: every site with how many jobs it gave, and the ones that did not answer.
const findSources = () => {
  const all = Object.entries(state.finds.sources || {});
  if (!all.length) return "";
  const gave = all.filter(([, s]) => s.ok).map(([name, s]) => `${esc(name)} ${s.found}`).join(" · ");
  const down = all.filter(([, s]) => !s.ok).map(([name]) => esc(name));
  return `<p class="find-sources small muted">Last search: ${gave || "no site answered"}.${down.length ? ` No answer from ${down.join(", ")}.` : ""}</p>`;
};
const OLD_DAYS = 30;
const isWeak = f => f.fit === "Stretch" || daysOld(f) > OLD_DAYS;  // not worth reading first: a weak fit, or posted over a month ago
const worthReading = () => state.finds.items.filter(f => !isWeak(f)).length;
// Find on a map: one mark per place with the number of jobs there. A tap on a place shows its jobs in the list.
const findOnMap = () => store.get("find-view") === "map";
const spotKey = f => (state.findSpots?.[f.id] || []).join(",");
async function drawFindMap() {
  const box = $("#find-map");
  if (!box || !findOnMap()) return;
  if (!state.findSpots) {
    try { const d = await api("/api/finds/map"); state.findSpots = d.spots; state.findHome = d.home; } catch (ex) { return toast(ex.message); }
  }
  const L = await loadLeaflet();
  if (!box.isConnected) return;
  if (!box._map) { box._map = makeMap(L, $(".canvas", box), { wheel: innerWidth >= 980 }); box._pins = L.layerGroup().addTo(box._map); }
  box._pins.clearLayers();
  const places = {}, home = state.findHome, near = [];
  for (const f of findShown()) { const k = spotKey(f); if (k) (places[k] ||= []).push(f); }
  if (home) { L.marker([home.lat, home.lon], { icon: homeIcon(L), interactive: false, keyboard: false }).addTo(box._pins); near.push([home.lat, home.lon]); }
  for (const [k, list] of Object.entries(places)) {
    const at = k.split(",").map(Number), size = 26 + Math.min(20, Math.round(Math.sqrt(list.length) * 4));
    const name = place(list[0]).split(",")[0] || "This place", best = Math.max(...list.map(f => f.score ?? 0));
    L.marker(at, { icon: L.divIcon({ className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2],
        html: `<span class="pin place ${k === state.findPlace ? "on" : ""}" style="--s:${size}px"><b>${list.length}</b></span>` }),
      alt: `${name}, ${plural(list.length, "job")}`, zIndexOffset: list.length })
      .addTo(box._pins)
      .bindTooltip(`${esc(name)}<small>${plural(list.length, "job")} · best fit ${best}</small>`, { className: "tip", direction: "top", offset: [0, -size / 2] })
      .on("click", () => { state.findPlace = state.findPlace === k ? null : k; $("#finds").innerHTML = findList(); });
    // The first look is at the places around home; a job found for a town far away does not shrink everything else to a dot.
    if (!home || (Math.abs(at[0] - home.lat) < 0.9 && Math.abs(at[1] - home.lon) < 1.4)) near.push(at);
  }
  box._map.invalidateSize();
  if (!box._fit && near.length) { box._map.fitBounds(near, { padding: [44, 44], maxZoom: 12, animate: false }); box._fit = true; }
}

const findList = () => {
  const there = findOnMap() && state.findPlace ? findShown().filter(f => spotKey(f) === state.findPlace) : null;
  if (there && !there.length) state.findPlace = null;  // its last job was saved or skipped
  const items = (there?.length ? there : findShown()).sort((a, b) => (b.rank ?? -1) - (a.rank ?? -1));
  const fits = items.filter(f => !isWeak(f)), weak = items.filter(isWeak);
  if (!state.finds.items.length) return findEmpty();
  if (!items.length) return `<div class="empty">${SIEVE}<p class="muted">No job matches the filter.</p><button class="btn btn-secondary btn-sm" type="button" data-f-clear>Clear the filter</button></div>`;
  return `${there?.length ? `<p class="small place-on">${plural(there.length, "job")} in <b>${esc(place(there[0]).split(",")[0])}</b><button class="btn btn-sm btn-quiet" type="button" data-all-places>All places</button></p>` : ""}
    ${fits.map(findRow).join("") || `<p class="muted" style="padding:18px 0">Nothing that fits well right now.</p>`}
    ${weak.length ? `<details class="weaker" ${fits.length ? "" : "open"}><summary><span><b data-weak-n>${weak.length}</b> older or weaker</span>
        <button class="btn btn-sm btn-quiet" type="button" data-skip-weak>Skip all</button>${icon("chev")}</summary>${weak.map(findRow).join("")}</details>` : ""}`;
};
const findEmpty = () => `<div class="empty">${SIEVE}<p class="muted">${state.finds.at ? "Nothing new. You have seen everything that was found." : "Looking for jobs."}</p></div>`;

async function searchFinds() {
  const b = $("[data-search]"), note = $("#find-note");
  if (!b || b.disabled) return;
  b.disabled = true; b.classList.add("busy");
  if (note) note.textContent = onCards() ? "Searching 14 sites" : "Searching LinkedIn, jobs.lu, EURES and eleven more job sites for your job titles. This takes a few minutes.";
  setLive("Searching 14 sites");
  if ($("#deck") && !deck().length) paintDeck();
  const before = state.finds?.at;
  try {
    const d = await api("/api/finds/search", { method: "POST" }).finally(() => setLive());
    state.finds = d; state.findSpots = null;
    if (state.status) state.status.finds = { new: worthReading(), at: d.at };
    paintFindCount();
    if (!onFind()) { if (d.added) toast(`${plural(d.added, "new job")} found`, { action: "Look", onAction: () => go("#/find") }); return; }
    paintFind();
    toast(d.added ? `${plural(d.added, "new job")} found` : "Nothing new since the last search");
    if (onCards()) deckAhead(); else readAhead();
  } catch (ex) {
    // A phone gives up on an answer that takes minutes, but the search goes on: look for its result now and then.
    if (ex.offline || ex.status === 409) { waitForSearch(before); return; }
    toast(ex.message, { ms: 6000 });
    if ($("#deck")) paintDeck();
    if (b.isConnected) { b.disabled = false; b.classList.remove("busy"); }
    if (note?.isConnected) note.textContent = findNote();
  }
}

async function waitForSearch(before, tries = 40) {
  setLive("Searching 14 sites");
  if ($("#deck") && !deck().length) paintDeck();
  for (let i = 0; i < tries; i++) {
    await new Promise(r => setTimeout(r, 15000));
    const d = await api("/api/finds").catch(() => null);
    if (!d?.at || d.at === before) continue;
    setLive();
    state.finds = d; state.findSpots = null;
    if (state.status) state.status.finds = { new: worthReading(), at: d.at };
    paintFindCount();
    if (onFind()) { paintFind(); if (onCards()) deckAhead(); }
    return;
  }
  setLive();
  if (onFind()) paintFind();
}

// Read a posting in full: the first guess from the title becomes a real score, with the years and degree asked.
async function readFind(id) {
  const f = state.finds?.items.find(x => x.id === id);
  if (!f || f.read) return f;
  const fresh = await api(`/api/finds/${encodeURIComponent(id)}/read`, { method: "POST" });
  Object.assign(f, fresh);
  const row = $(`.find[data-fid="${CSS.escape(id)}"]`);
  if (fresh.same) {
    // Its text is the text of a job that is here already under another name: one of the two is enough.
    state.finds.items = state.finds.items.filter(x => x.id !== id);
    if (state.status?.finds) state.status.finds.new = worthReading();
    paintFindCount();
    if (row && $('.find-head[aria-expanded="true"]', row)) toast(`The same job as ${fresh.same}. Shown once.`, { ms: 5000 });
    row?.remove();
    const note = $("#find-note"); if (note) note.textContent = findNote();
    return f;
  }
  if (row) {
    $(".score", row).outerHTML = scoreBadge(f);
    $(".meta", row).innerHTML = findMeta(f);
  }
  return f;
}

// Find on a phone: one job at a time, as a card that says what the job is. Swipe right to save it, left to skip it;
// the buttons below do the same. Nothing is final: Undo brings the last card back.

const isPhone = () => matchMedia("(max-width: 759px) and (pointer: coarse)").matches;
const onCards = () => isPhone() && !["list", "map"].includes(store.get("find-view"));
const deck = () => deckOrder(findShown(), { top: state.deckTop, later: state.deckLater || [], weak: state.deckWeak, isWeak });
matchMedia("(max-width: 759px) and (pointer: coarse)").addEventListener("change", () => { if (onFind() && state.finds) paintFind(); });

function deckCard(f) {
  const x = f.facts || {}, good = f.read ? f.have.slice(0, 6) : [], need = f.read ? f.need.slice(0, 5) : [];
  const facts = [f.workSetup !== "Unknown" && f.workSetup, f.type && f.type !== "Job" && f.type, f.hours, f.salary, x.years ? `${plural(x.years, "year")} asked` : ""].filter(Boolean);
  const bad = (f.reasons || []).filter(r => r.tone === "bad").slice(0, 2);
  const rows = (f.reasons || []).filter(r => ["field", "level", "experience", "cv", "degree", "languages", "distance", "pay"].includes(r.key));
  return `<div class="dcard-scroll" tabindex="0" role="group" aria-label="${esc(`${f.title}, ${f.company || "company unknown"}`)}">
    <header class="dcard-head"><div><h2>${esc(f.title)}</h2><p>${esc(f.company || "Company unknown")}</p>
      <p class="small muted">${[place(f), km(f), ago(f.posted)].filter(Boolean).map(esc).join(" · ")}</p></div>${scoreBadge(f)}</header>
    ${facts.length ? `<ul class="dcard-facts">${facts.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    ${x.tasks?.length ? `<h3 class="label">What you would do</h3><ul class="tasks">${x.tasks.slice(0, 5).map(t => `<li>${esc(t)}</li>`).join("")}</ul>`
      : f.about ? `<h3 class="label">How the posting begins</h3><p class="dcard-about">${esc(f.about)}</p>`
      : f.read || f.failed || offline.away ? `<p class="muted">${f.read ? "The posting does not say what you would do." : "Sift could not read this posting, so the fit is a guess from the title."}</p>`
      : `<div class="dcard-wait"><p class="small muted">Reading the posting</p><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>`}
    ${bad.map(r => `<p class="dcard-bad"><b>${esc(r.label)}</b> ${esc(r.note)}</p>`).join("")}
    ${good.length || need.length ? `<h3 class="label">Skills</h3><ul class="dcard-skills">${good.map(s => `<li>${icon("check")}${esc(s)}</li>`).join("")}${need.map(s => `<li class="need">${esc(s)}</li>`).join("")}</ul>
      <p class="small muted">${good.length ? "Ticked: you have it." : ""}${need.length ? ` Dashed: you would need it.` : ""}</p>` : ""}
    ${x.mix?.length ? `<h3 class="label">What kind of work it is</h3>${mixBar(x.mix)}` : ""}
    ${rows.length ? `<h3 class="label">How it fits you</h3><ul class="spec">${rows.map(r => specRow(r, x)).join("")}</ul>` : ""}
    <a class="btn btn-secondary" href="${esc(f.link)}" target="_blank" rel="noopener">${icon("open")}Open the posting${f.source ? ` on ${esc(f.source)}` : ""}</a>
  </div>`;
}

function paintCards() {
  frame("find", `<header class="deck-head"><h1>Find</h1><span class="small muted num" id="find-note" role="status">${findNote()}</span>
      <button class="btn btn-secondary btn-sm filter-open" type="button" data-filter-open>Filter<span class="num" ${findActive() ? "" : "hidden"}>${findActive()}</span></button>
      <button class="btn btn-secondary btn-sm" type="button" data-list>List</button><button type="button" data-search hidden></button></header>
    <div class="deck" id="deck"></div>
    <div class="deck-act"><button class="btn btn-quiet" type="button" data-deck="undo" aria-label="Undo the last card">${icon("undo")}</button>
      <button class="btn btn-secondary" type="button" data-deck="skip">Skip</button>
      <button class="btn btn-secondary" type="button" data-deck="later">Later</button>
      <button class="btn btn-primary" type="button" data-deck="save">Save</button></div>`);
  $("[data-filter-open]").addEventListener("click", openFilter);
  $("[data-list]").addEventListener("click", () => { store.set("find-view", "list"); paintFind(); });
  $("[data-search]").addEventListener("click", searchFinds);
  $(".deck-act").addEventListener("click", e => { const b = e.target.closest("[data-deck]"); if (b) deckDo(b.dataset.deck); });
  $("#deck").addEventListener("click", e => {
    if (e.target.closest("[data-deck-weak]")) { state.deckWeak = true; paintDeck(); deckAhead(); }
    if (e.target.closest("[data-deck-search]")) { e.target.closest("button").disabled = true; searchFinds(); }
  });
  bindSwipe($("#deck"));
  paintDeck();
  if (!store.get("deck-hint") && deck().length) { store.set("deck-hint", "1"); toast("Swipe right to save, left to skip.", { ms: 5000 }); }
}

function paintDeck() {
  const box = $("#deck");
  if (!box) return;
  const [f, next] = deck(), weak = findShown().filter(isWeak).length;
  state.deckTop = f?.id ?? null;
  box.innerHTML = f ? `${next ? `<article class="dcard under" aria-hidden="true" inert>${deckCard(next)}</article>` : ""}
      <article class="dcard top" data-id="${esc(f.id)}">${deckCard(f)}<span class="stamp yes" aria-hidden="true">Save</span><span class="stamp no" aria-hidden="true">Skip</span></article>`
    : state.live ? `<div class="deck-end">${SIEVE}<h2 class="title-md">Looking for your jobs</h2>
        <p class="muted">Sift is asking 14 job sites. That takes a few minutes. You can close it: the jobs are here when you come back.</p></div>`
    : `<div class="deck-end"><h2 class="title-md">${findActive() ? "No more jobs match this filter" : "You have seen them all"}</h2>
        <p class="muted">${weak && !state.deckWeak ? `${plural(weak, "job")} left that fit less well or are over a month old.` : "Sift tells you when it finds a new one."}</p>
        ${weak && !state.deckWeak ? `<button class="btn btn-primary" type="button" data-deck-weak>Show them</button>` : ""}
        <button class="btn btn-secondary" type="button" data-deck-search>Search again</button></div>`;
  $$("[data-deck]").forEach(b => { b.disabled = b.dataset.deck === "undo" ? !state.deckUndo : !f; });
  const note = $("#find-note"); if (note) note.textContent = findNote();
}

// The card on top and the next two are read in full before you reach them.
async function deckAhead() {
  const run = state.findRun = Symbol("run");
  for (const f of deck().slice(0, 3)) {
    if (state.findRun !== run || !$("#deck") || offline.away) return;
    if (f.read || f.failed) continue;
    try { await readFind(f.id); } catch { f.failed = true; }
    if (state.findRun !== run || !$("#deck")) return;
    if (!state.finds.items.includes(f) || deck()[1]?.id === f.id) paintDeckKeep();
    else if (state.deckTop === f.id) paintDeckKeep();
  }
}

// Draw the cards again without losing your place in the one you are reading.
function paintDeckKeep() {
  if ($(".dcard.drag, .dcard.gone")) return setTimeout(paintDeckKeep, 350);
  const id = state.deckTop, y = $(".dcard.top .dcard-scroll")?.scrollTop || 0;
  paintDeck();
  if (state.deckTop === id && y) $(".dcard.top .dcard-scroll").scrollTop = y;
}

const deckLeft = () => { if (state.status?.finds) state.status.finds.new = worthReading(); paintFindCount(); };

async function deckDo(act, from = 0) {
  if (act === "undo") return deckUndo();
  const el = $(".dcard.top"), f = state.finds.items.find(x => x.id === state.deckTop);
  if (!el || !f || el.classList.contains("gone")) return;
  el.classList.add("gone");
  const to = act === "save" ? 1 : act === "skip" ? -1 : 0;
  if (!reduced()) {
    await el.animate([{ transform: `translateX(${from}px) rotate(${from / 24}deg)`, opacity: 1 },
      { transform: to ? `translateX(${to * innerWidth * 1.15}px) rotate(${to * 14}deg)` : "translateY(40px) scale(.94)", opacity: to ? 1 : 0 }],
    { duration: 260, easing: "cubic-bezier(.4,0,.8,.6)" }).finished.catch(() => {});
  }
  const path = `/api/finds/${encodeURIComponent(f.id)}`;
  state.deckTop = null;
  if (act === "later") {
    state.deckLater = [...(state.deckLater || []).filter(x => x !== f.id), f.id];
    state.deckUndo = { f, act };
  } else {
    state.finds.items = state.finds.items.filter(x => x !== f);
    const had = new Set(state.jobs.map(j => j.id));
    const sent = api(`${path}/${act}`, { method: "POST", ...(act === "skip" ? { json: {} } : {}) });
    state.deckUndo = { f, act, sent, had };
    sent.then(job => {
      if (act === "save") {
        toast(job.waiting ? "Saved on this phone. It joins your jobs when the laptop is back." : `Saved. Fit ${job.score}.`,
          job.waiting ? { ms: 4000 } : { action: "Open", onAction: () => go(`#/job/${encodeURIComponent(job.id)}`) });
        loadJobs().catch(() => {});
      } else toast("Skipped.", { action: "Say why", onAction: () => deckWhy(f) });
    }).catch(ex => {  // it did not arrive: the card comes back
      toast(ex.message);
      if (!state.finds.items.includes(f)) state.finds.items.unshift(f);
      state.deckTop = f.id; state.deckUndo = null;
      deckLeft(); paintDeck();
    });
  }
  deckLeft();
  paintDeck();
  deckAhead();
}

async function deckUndo() {
  const u = state.deckUndo;
  if (!u) return;
  state.deckUndo = null;
  const path = `/api/finds/${encodeURIComponent(u.f.id)}`;
  try {
    if (u.act === "later") state.deckLater = state.deckLater.filter(x => x !== u.f.id);
    else {
      const job = await u.sent;
      if (!(u.act === "save" && job.waiting && offline.cancel(`${path}/save`))) {
        // A job that was in your list before keeps its place there.
        if (u.act === "save" && job.id && !job.waiting && !u.had.has(job.id)) await api(`/api/jobs/${encodeURIComponent(job.id)}`, { method: "DELETE" });
        await api(`${path}/skip`, { method: "POST", json: { undo: true } });
      }
      if (!state.finds.items.includes(u.f)) state.finds.items.push(u.f);
      state.finds.items.sort((a, b) => (b.rank ?? b.score ?? 0) - (a.rank ?? a.score ?? 0));
      if (u.act === "save") loadJobs().catch(() => {});
    }
    state.deckTop = u.f.id;
    deckLeft(); paintDeck();
    if (!reduced()) $(".dcard.top")?.animate([{ transform: `translateX(${u.act === "save" ? 60 : u.act === "skip" ? -60 : 0}%) rotate(4deg)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.23,1,.32,1)" });
  } catch (ex) { toast(ex.message); }
}

function deckWhy(f) {
  openSheet(`<h2 id="sheet-title" class="title-md">Why not this one?</h2><p class="small muted">${esc(f.title)}${f.company ? ` at ${esc(f.company)}` : ""}. Jobs like it then move down.</p>
    <div class="fchips">${WHY.filter(w => w[0] && w[2](f)).map(([k, l]) => `<button class="fchip" type="button" data-why="${k}">${l}</button>`).join("")}</div>`, s =>
    $(".fchips", s).addEventListener("click", async e => {
      const why = e.target.closest("[data-why]")?.dataset.why;
      if (!why) return;
      closeSheet();
      if (state.deckUndo?.f === f) state.deckUndo = why === "company" ? null : state.deckUndo;
      try {
        await api(`/api/finds/${encodeURIComponent(f.id)}/skip`, { method: "POST", json: { why } });
        state.finds = await api("/api/finds");
        deckLeft(); if (onFind()) { paintDeck(); deckAhead(); }
        toast(WHY.find(w => w[0] === why)[3](f));
      } catch (ex) { toast(ex.message); }
    }));
}

// A swipe follows the finger. Up and down scrolls the card; sideways, far or fast enough, decides.
function bindSwipe(box) {
  let s = null;
  const el = () => $(".dcard.top", box);
  const show = dx => {
    const c = el();
    c.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 24}deg)` : "";
    $(".stamp.yes", c).style.opacity = Math.max(0, Math.min(1, (dx - 24) / 70));
    $(".stamp.no", c).style.opacity = Math.max(0, Math.min(1, (-dx - 24) / 70));
  };
  box.addEventListener("pointerdown", e => {
    if (!e.isPrimary || !e.target.closest(".dcard.top") || el().classList.contains("gone") || e.clientX < 18) return;  // the edge belongs to the phone's own back swipe
    s = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, on: false };
  });
  box.addEventListener("pointermove", e => {
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }
      if (Math.abs(dx) < 10) return;
      s.on = true; box.setPointerCapture(e.pointerId); el().classList.add("drag");
    }
    s.dx = dx; show(dx);
  });
  const end = e => {
    if (!s) return;
    const { dx, on, t } = s, c = el();
    s = null;
    if (!on) return;
    c.classList.remove("drag");
    const fast = Math.abs(dx) / (performance.now() - t) > 0.5 && Math.abs(dx) > 40;
    if (e.type === "pointerup" && (Math.abs(dx) > box.clientWidth * 0.3 || fast)) return deckDo(dx > 0 ? "save" : "skip", dx);
    if (!reduced()) c.animate([{ transform: c.style.transform }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.23,1,.32,1)" });
    show(0);
  };
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
  // A link under the finger must not open at the end of a swipe.
  box.addEventListener("dragstart", e => e.preventDefault());
}

// The best few are read without asking, one at a time, so the list sorts itself out while you look at it.
async function readAhead(n = 6) {
  const run = state.findRun = Symbol("run");
  for (const f of (state.finds?.items || []).filter(x => !x.read).slice(0, n)) {
    if (state.findRun !== run || state.screen !== "find") return;
    try { await readFind(f.id); } catch { /* opened by hand later */ }
    await new Promise(r => setTimeout(r, 900));
  }
  // The real scores are in: put the best fit first again, unless you are reading one right now.
  const list = $("#finds");
  if (state.findRun === run) paintPanels();
  if (state.findRun !== run || !list || $('.find-head[aria-expanded="true"]', list)) return;
  list.innerHTML = findList();
}

async function onFindClick(e) {
  const row = e.target.closest(".find");
  const id = row?.dataset.fid, f = state.finds.items.find(x => x.id === id), body = row && $(".find-body", row), head = row && $(".find-head", row);
  const drop = () => {
    state.finds.items = state.finds.items.filter(x => x.id !== id);
    if (state.status?.finds) state.status.finds.new = worthReading();
    paintFindCount();
    paintPanels();
    const weak = row.closest(".weaker");
    row.remove();
    if (weak) { const n = $$(".find", weak).length; if (n) $("[data-weak-n]", weak).textContent = n; else weak.remove(); }
    if (!state.finds.items.length) $("#finds").innerHTML = findList();
    const note = $("#find-note"); if (note) note.textContent = findNote();
  };
  if (e.target.closest("[data-skip-weak]")) {
    e.preventDefault();
    const gone = state.finds.items.filter(isWeak);
    state.finds.items = state.finds.items.filter(f => !isWeak(f));
    if (state.status?.finds) state.status.finds.new = worthReading();
    paintFindCount();
    $("#finds").innerHTML = findList();
    $("#find-note").textContent = findNote();
    const send = undo => Promise.all(gone.map(f => api(`/api/finds/${encodeURIComponent(f.id)}/skip`, { method: "POST", json: undo ? { undo: true } : {} })));
    send(false).catch(ex => toast(ex.message));
    toast(`Skipped ${plural(gone.length, "job")}.`, { action: "Undo", onAction: async () => {
      await send(true).catch(() => {});
      state.finds.items.push(...gone);
      if (state.status?.finds) state.status.finds.new = worthReading();
      paintFindCount();
      if (parseRoute().name === "find") paintFind();
    } });
    return;
  }
  if (!row) return;
  if (e.target.closest("[data-save]")) {
    const b = e.target.closest("[data-save]"); b.disabled = true; b.classList.add("busy");
    try {
      const job = await api(`/api/finds/${encodeURIComponent(id)}/save`, { method: "POST" });
      drop(); loadJobs();
      if (job.waiting) return toast("Saved on this phone. It joins your jobs when the laptop is back.", { ms: 5000 });
      toast(`Saved. Fit ${job.score}.`, { action: "Open", onAction: () => go(`#/job/${encodeURIComponent(job.id)}`) });
    } catch (ex) { toast(ex.message); b.disabled = false; b.classList.remove("busy"); }
    return;
  }
  if (e.target.closest("[data-skip]")) { $(".row-actions", body).outerHTML = whyHtml(f); return; }
  if (e.target.closest("[data-compare]")) return compareWith(f);
  const level = e.target.closest("[data-level]")?.dataset.level, why = e.target.closest("[data-why]")?.dataset.why;
  if (level) {
    try {
      Object.assign(f, await api(`/api/finds/${encodeURIComponent(id)}/level`, { method: "POST", json: { level } }));
      $(".score", row).outerHTML = scoreBadge(f);
      $(".meta", row).innerHTML = findMeta(f);
      body.innerHTML = findBody(f);
      toast(`Level corrected. Fit ${f.score}.`);
    } catch (ex) { toast(ex.message); }
    return;
  }
  if (why != null) {
    const skip = json => api(`/api/finds/${encodeURIComponent(id)}/skip`, { method: "POST", json });
    const again = async () => { state.finds = await api("/api/finds"); if (onFind()) paintFind(); paintFindCount(); };
    drop();
    try { await skip(why ? { why } : {}); if (why) await again(); } catch (ex) { toast(ex.message); }
    toast(`Skipped. ${WHY.find(w => w[0] === why)[3](f)}`, { ms: 5000, action: "Undo", onAction: async () => {
      await skip({ undo: true }).catch(() => {});
      if (why === "company") await api("/api/finds/hidden", { method: "POST", json: { company: f.company, hide: false } }).catch(() => {});
      await again().catch(() => {});
    } });
    return;
  }
  if (!e.target.closest(".find-head")) return;
  const open = head.getAttribute("aria-expanded") !== "true";
  head.setAttribute("aria-expanded", String(open));
  body.hidden = !open;
  if (!open) return;
  if (!f.read) {
    body.innerHTML = `<p class="small muted">Reading the posting.</p>`;
    try { await readFind(id); } catch { /* shown as a guess */ }
  }
  if (body.isConnected) body.innerHTML = findBody(f);
}

// Market: everything Sift has read, as one set of data. What the jobs ask for, which kinds there are, which site brings
// the ones that fit, and what your own choices say. Bars are ink; a hatched bar is something you do not show yet.

const barRow = (label, x, total, open = false) => `<li title="${x.n} of ${plural(total, "posting")}"><span class="bar-k">${esc(label)}</span>
  <span class="bar-track"><i class="${open ? "open" : ""}" style="width:${x.share}%"></i></span><b class="num">${x.share}%</b></li>`;

function tasteHtml(t) {
  if (!t.ready) return `<p class="muted">Sift learns what you like from the jobs you save and skip. It starts at ${t.need} of each: ${t.liked} saved, ${t.passed} skipped so far.</p>`;
  return `<p>Tested on choices it had not seen, it was right on <b class="num">${t.right} of ${t.of}</b>. Jobs it expects you to save are marked on Find.</p>
    <ul class="spec">${t.pull.length ? `<li><span class="k">Draws you</span><span class="v chips">${t.pull.map(w => `<span class="tag top">${esc(w)}</span>`).join("")}</span></li>` : ""}
    ${t.push.length ? `<li><span class="k">Puts you off</span><span class="v chips">${t.push.map(w => `<span class="tag maybe">${esc(w)}</span>`).join("")}</span></li>` : ""}</ul>`;
}

const SITES_SHOWN = 6;
// What the postings ask besides skills, shown under the skills list on Profile.
const askedHtml = m => !m?.n ? "" : `<div class="bento asked">
    ${m.languages.length ? `<section class="sec b-3"><h3 class="label">Languages asked</h3><ul class="bars">${m.languages.map(l => barRow(l.name, l, m.n, !l.spoken)).join("")}</ul></section>` : ""}
    <section class="sec ${m.languages.length ? "b-3" : "b-6"}"><h3 class="label">Experience asked</h3><ul class="bars">${m.years.map(y => barRow(y.label, y, m.n)).join("")}</ul></section></div>`;

// About the jobs Sift found: the kinds there are, which site brings the ones that fit, who answers, what your choices say.
function aboutJobsHtml(m) {
  if (!m?.n) return `<p class="muted" style="padding:14px 0">Nothing read yet.</p>`;
  const site = s => `<li><span class="kind-what"><b>${esc(s.name)}</b></span>
        <span class="kind-n num">${s.fit} of ${s.n} fit${s.saved ? ` · ${s.saved} saved` : ""}</span></li>`;
  return `<div class="bento">
    ${m.kinds.length ? `<section class="sec b-3"><h2 class="label">Kinds of jobs</h2>
      <ul class="kinds">${m.kinds.map(k => `<li><span class="kind-what"><b>${k.skills.map(esc).join(" · ")}</b><span class="small muted">${k.titles.map(esc).join(", ")}</span></span>
        <span class="kind-n num">${plural(k.n, "job")}${k.score != null ? ` · fit ${k.score}` : ""}</span></li>`).join("")}</ul></section>` : ""}
    <section class="sec ${m.kinds.length ? "b-3" : "b-6"}"><h2 class="label">Where the jobs that fit come from</h2>
      <ul class="kinds">${m.sites.slice(0, SITES_SHOWN).map(site).join("")}</ul>
      ${m.sites.length > SITES_SHOWN ? `<details class="weaker"><summary><span>${plural(m.sites.length - SITES_SHOWN, "more site")}</span>${icon("chev")}</summary>
        <ul class="kinds">${m.sites.slice(SITES_SHOWN).map(site).join("")}</ul></details>` : ""}</section>
    ${m.answers.length ? `<section class="sec b-3"><h2 class="label">Who answers you</h2>
      <ul class="kinds">${m.answers.map(a => `<li><span class="kind-what"><b>${esc(a.kind)}</b></span>
        <span class="kind-n num">${a.applied} applied · ${a.answered} answered · ${plural(a.interviews, "interview")} · ${a.no} no</span></li>`).join("")}</ul></section>` : ""}
    <section class="sec ${m.answers.length ? "b-3" : "b-6"}"><h2 class="label">Your choices</h2>${tasteHtml(m.taste)}</section>
    </div>`;
}

// Market over time: how the postings change from week to week, set against what you show. Every chart is drawn in ink:
// solid is what fits you or what you show, hatched is what you do not show yet or a week Sift did not watch.
const HATCH = `<pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.2" height="4" style="fill:var(--ink-2)"/></pattern>`;
// A line of one number per week, in a strip. Weeks with too few postings are left out and the line runs past them.
function spark(values, label = "") {
  const w = 120, h = 28, pts = values.map((v, i) => [i, v]).filter(p => p[1] != null), top = Math.max(1, ...pts.map(p => p[1]));
  if (pts.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"></svg>`;
  const at = ([i, v]) => [3 + i * (w - 6) / (values.length - 1), h - 3 - v * (h - 6) / top], last = at(pts.at(-1));
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>
    <polyline points="${pts.map(p => at(p).map(n => n.toFixed(1)).join(",")).join(" ")}"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.6"/></svg>`;
}
// Postings per week as bars: the part that fits you at the bottom in ink, the rest above it in grey.
function weekBars(weeks) {
  const w = 600, h = 190, left = 30, base = h - 24, top = Math.max(4, ...weeks.map(x => x.n)), step = (w - left) / weeks.length, bar = Math.min(34, step - 8);
  const y = n => base - n * (base - 14) / top;
  const bars = weeks.map((x, i) => {
    const cx = left + i * step + (step - bar) / 2, yf = y(x.fit), yn = y(x.n), day = fmt(x.week);
    const say = `Week of ${day}: ${plural(x.n, "posting")}, ${x.fit} that fit you${x.early ? " (before Sift was watching)" : x.open ? " (so far)" : ""}`;
    return `<g><title>${say}</title><rect class="hit" x="${left + i * step}" y="0" width="${step}" height="${h}"/>
      ${x.n > x.fit ? `<rect class="rest" x="${cx}" y="${yn}" width="${bar}" height="${Math.max(0, yf - yn - (x.fit ? 2 : 0))}" rx="2"/>` : ""}
      ${x.fit ? `<rect class="fit" x="${cx}" y="${yf}" width="${bar}" height="${base - yf}" rx="2" ${x.early ? 'style="fill:url(#hatch)"' : ""}/>` : ""}
      ${x.open ? `<rect class="open" x="${cx - 3}" y="${Math.min(yn, base - 8) - 3}" width="${bar + 6}" height="${base - Math.min(yn, base - 8) + 3}" rx="3"/>` : ""}
      ${i % 2 === weeks.length % 2 || x.open ? "" : `<text x="${cx + bar / 2}" y="${h - 6}" text-anchor="middle">${day}</text>`}
      ${x.open ? `<text x="${cx + bar / 2}" y="${h - 6}" text-anchor="middle">now</text>` : ""}</g>`;
  }).join("");
  return `<svg class="weekbars" viewBox="0 0 ${w} ${h}" role="img" aria-label="Postings per week, and how many of them fit you"><defs>${HATCH}</defs>
    <line x1="${left}" x2="${w}" y1="${y(top)}" y2="${y(top)}"/><text x="${left - 6}" y="${y(top) + 4}" text-anchor="end">${top}</text>
    <line class="base" x1="${left}" x2="${w}" y1="${base}" y2="${base}"/><text x="${left - 6}" y="${base + 4}" text-anchor="end">0</text>${bars}</svg>`;
}
const moved = c => c == null ? `<span class="tr-move none">–</span>` : Math.abs(c) < 5 ? `<span class="tr-move none">steady</span>`
  : `<span class="tr-move">${c > 0 ? "▲" : "▼"} ${Math.abs(c)}</span>`;
const list = names => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] || "";

function trendHtml(t) {
  if (!t?.n) return `<p class="muted">Nothing to show yet. Sift searches by itself every six hours while it runs, and this fills up.</p>`;
  const rough = t.weeks.slice(0, -4).some(w => w.early), by = k => (a, b) => (b[k] ?? -1) - (a[k] ?? -1);
  const up = t.skills.filter(s => s.change >= 8).sort(by("change")), down = t.skills.filter(s => s.change <= -8).sort((a, b) => a.change - b.change);
  const lack = up.filter(s => !s.have), field = [...t.fields].sort(by("now"))[0];
  const says = [
    up.length || down.length ? `${up.length ? `Asked for more than two months ago: ${esc(list(up.map(s => s.name)))}.` : ""} ${down.length ? `Asked for less: ${esc(list(down.map(s => s.name)))}.` : ""}` : "",
    lack.length ? `Of the rising ones you do not show ${esc(list(lack.map(s => s.name)))} yet.` : up.length ? "You show every skill that is rising." : "",
    field?.now != null ? `${esc(field.name)} is the largest field, ${field.now}% of postings${field.change >= 5 ? `, up ${field.change} points` : field.change <= -5 ? `, down ${-field.change} points` : ""}.` : "",
  ].filter(s => s.trim());
  const row = (s, hatch) => `<li><span class="tr-name">${hatch ? `<i class="tr-open" title="You do not show it yet"></i>` : ""}${esc(s.name)}</span>
      ${spark(s.weeks, `${s.name}: share of postings per week`)}<b class="num">${s.now ?? "–"}${s.now == null ? "" : "%"}</b>${moved(s.change)}</li>`;
  const tile = (n, label, s, name, size) => `<section class="sec stat ${size}"><b class="num">${n ?? "–"}${n == null ? "" : `<small>%</small>`}</b><span>${label}</span>${spark(s.weeks, name)}</section>`;
  return `${says.length ? `<p class="tr-says">${says.join(" ")}</p>` : ""}
    <div class="bento">
      <section class="sec b-6"><h3 class="label">Jobs posted per week</h3>${weekBars(t.weeks)}
        <p class="small muted bars-key"><i></i>fit you<i class="rest"></i>other${rough ? `<i class="open"></i>before Sift was watching` : ""}</p></section>
      <section class="sec stat b-2"><b class="num">${t.fit.now}</b><span>jobs that fit you, posted in the last four weeks${rough ? "" : ` (${t.fit.before} in the eight weeks before)`}</span></section>
      ${tile(t.cover.now, "of the skills a posting names, you show", t.cover, "Share of a posting's skills you show, per week", "b-2")}
      ${tile(t.starters.now, "ask for one year of experience at most, or none", t.starters, "Share of postings open to starters, per week", "b-2")}
      <section class="sec b-6"><h3 class="label">Skills, last four weeks against the eight before</h3>
        <ul class="tr-rows">${[...t.skills].sort(by("now")).map(s => row(s, !s.have)).join("")}</ul>
        <p class="small muted bars-key"><i class="open"></i>you do not show it yet · ▲▼ points up or down</p></section>
      <section class="sec b-3"><h3 class="label">Kinds of work</h3><ul class="tr-rows">${[...t.fields].sort(by("now")).map(s => row(s, false)).join("")}</ul></section>
      <section class="sec b-3"><h3 class="label">Who posts most</h3>
        ${t.employers.length ? `<ul class="kinds">${t.employers.map(e => `<li><span class="kind-what"><b>${esc(e.name)}</b></span><span class="kind-n num">${plural(e.n, "job")} · best fit ${e.best}</span></li>`).join("")}</ul>`
          : `<p class="muted">No employer with two postings yet.</p>`}</section>
    </div>
    <p class="small muted tr-note">Shares are of the ${t.read} postings Sift has read. ${t.since ? `It has watched since ${fmt(t.since)}${rough ? ": weeks before that only hold the jobs still open then, so the comparison is rough for now" : ""}.` : ""} It searches by itself twice a day while it runs.</p>`;
}

// Adding a job: one box for a link, a list of links, or the job text

function openAdd(prefill = "") {
  const owner = isOwner();
  const canPaste = !!navigator.clipboard?.readText;
  openSheet(`
    <h2 id="sheet-title" class="title-lg">Add a job</h2>
    <p class="muted" style="margin-top:-8px">A link, a list of links, or the whole job text.</p>
    <form class="form" id="add-form">
      <textarea class="field" name="text" rows="3" placeholder="https://" aria-label="Link or job text" autocapitalize="off" autocorrect="off" spellcheck="false">${esc(prefill)}</textarea>
      ${owner ? "" : `<details><summary class="small muted" style="cursor:pointer;min-height:32px;display:flex;align-items:center">Add a message for ${esc(ownerName())}</summary>
        <input class="field" name="note" placeholder="For example: this one is close to home" style="margin-top:8px"></details>`}
      <p class="error" data-error role="alert"></p>
      <div class="row-actions">
        ${canPaste ? `<button class="btn btn-secondary btn-lg" type="button" data-paste>${icon("paste")}Paste</button>` : ""}
        <button class="btn btn-primary btn-lg" type="submit">Add</button>
      </div>
    </form>
    <div id="add-results"></div>
    <p class="hint">How to copy a link: on LinkedIn or Indeed tap <b>Share</b>, then <b>Copy link</b>. Then come back here and tap Paste.</p>`, s => {
    const f = $("#add-form", s);
    if (!prefill && !matchMedia("(pointer: coarse)").matches) f.text.focus();
    f.addEventListener("submit", e => { e.preventDefault(); submitAdd(f); });
    $("[data-paste]", s)?.addEventListener("click", async () => {
      try {
        const t = (await navigator.clipboard.readText()).trim();
        if (!t) return toast("Nothing copied yet. Copy a link first.");
        f.text.value = t;
        submitAdd(f);
      } catch { f.text.focus(); toast("Press and hold in the box, then tap Paste."); }
    });
  });
}

async function submitAdd(f) {
  const err = $("[data-error]", f), btn = $("[type=submit]", f), text = f.text.value.trim();
  err.textContent = "";
  if (!text) { err.textContent = "Paste a link or the job text first."; return; }
  btn.disabled = true; btn.classList.add("busy");
  try {
    const { results, waiting } = await api("/api/jobs/add", { method: "POST", json: { text, note: f.note?.value || "" } });
    f.text.value = "";
    if (waiting) {
      $("#add-results").innerHTML = `<p class="muted">Kept on this phone. Sift reads it when the laptop is back.</p>`;
      btn.disabled = false; btn.classList.remove("busy");
      return;
    }
    const label = { added: ["Added", "top"], exists: ["Already saved", ""], improved: ["Updated", "good"] };
    $("#add-results").innerHTML = `<p class="label" style="margin-bottom:4px">${results.length > 1 ? plural(results.length, "job") : "Done"}</p>` + results.map(({ job, outcome }) =>
      `<a class="result" href="#/job/${encodeURIComponent(job.id)}" style="--i:${results.indexOf(results.find(r => r.job === job))}">${scoreBadge(job)}
        <span style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(job.company || "Company unknown")}</b>
        <span class="small muted" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(job.role || job.fit || "")}</span></span>
        <span class="tag ${label[outcome][1]}">${label[outcome][0]}</span></a>`).join("");
    if (results.length === 1 && results[0].outcome !== "exists") toast(results[0].job.fit ? `${results[0].job.fit}: fit ${results[0].job.score}` : "Saved");
    loadJobs();
  } catch (ex) { err.textContent = ex.message; }
  btn.disabled = false; btn.classList.remove("busy");
}

// One job

async function showJob(id) {
  const cached = state.jobs.find(j => j.id === id);
  state.lastJob = id;
  if (cached) {
    state.job = { ...cached, contacts: null, events: null, letters: null };
    await transition(renderJob)?.updateCallbackDone;
  } else {
    frame("jobs", '<div class="skeleton" style="height:180px;margin-top:20px"></div>');
  }
  try {
    const j = await api(`/api/jobs/${encodeURIComponent(id)}`);
    if (parseRoute().id !== id) return;
    const first = !cached;
    state.job = j;
    if (first) renderJob(); else refreshJobParts();
  } catch (ex) { toast(ex.message); if (!cached) go("#/"); }
}

const KIND_CLASS = { Reply: "good", Offer: "good", Rejection: "bad", Applied: "accent", Interview: "accent" };

function renderJob() {
  const j = state.job, owner = isOwner();
  const who = fromWho(j);
  const meta = [esc(place(j)), km(j) && `<span data-far>${km(j)} from home</span>`,
    j.workSetup !== "Unknown" && esc(j.workSetup), esc(j.salary), who && `from ${esc(who)}`].filter(Boolean).join(" · ");
  frame("jobs", `
    <div style="display:flex;align-items:center;justify-content:space-between">
      <a class="back" href="#/">${icon("back")}Jobs</a>
      ${owner ? `<button class="icon-btn" type="button" data-more aria-label="More actions" aria-haspopup="menu">${icon("more")}</button>`
        : j.link ? `<a class="btn btn-sm btn-quiet" href="${esc(j.link)}" target="_blank" rel="noopener">${icon("open")}Posting</a>` : ""}
    </div>
    <header class="job-head">
      <h1 class="title-lg" style="view-transition-name: job-company">${esc(j.role || j.company || "Job")}</h1>
      ${j.role ? `<p class="title-md muted">${esc(j.company || "Company unknown")}</p>` : ""}
      ${meta ? `<p class="meta">${meta}</p>` : ""}
    </header>
    <div class="stack rise">
      ${fitPanel(j)}
      ${owner ? `<section class="panel next" id="next"></section>` : ""}
      ${j.hasText === false ? needsTextPanel(j) : ""}
      ${briefPanel(j.facts)}
      ${fitsPanel(j)}
      <section class="panel travel" id="travel" hidden></section>
      ${owner ? "" : helperNotePanel(j)}
      ${seesMail() ? `<details class="fold" id="fold-mail" ${state.openMail || state.mails.some(m => !m.seen && m.jobId === j.id) ? "open" : ""} hidden><summary><span class="s-title">Mail</span><span class="s-note" data-note="mail"></span>${icon("chev")}</summary><div class="fold-body" id="mail"></div></details>` : ""}
      ${aboutFold(j)}
      ${owner ? `
        <details class="fold" id="fold-progress"><summary><span class="s-title">Progress</span><span class="s-note num" data-note="dates"></span>${icon("chev")}</summary>
          <div class="fold-body stack"><div id="status-row"></div><div id="dates"></div><div><p class="label" style="margin-bottom:8px">Timeline</p><div id="timeline"></div></div></div></details>
        <details class="fold" id="fold-people" hidden><summary><span class="s-title">People</span><span class="s-note" data-note="people"></span>${icon("chev")}</summary><div class="fold-body" id="people"></div></details>`
      : `<details class="fold" id="fold-timeline" open><summary><span class="s-title">Notes and updates</span><span class="s-note num" data-note="timeline"></span>${icon("chev")}</summary><div class="fold-body" id="timeline"></div></details>`}
    </div>
    ${owner ? `<p class="job-end"><span class="muted">Not applying any more?</span><button class="btn btn-sm btn-danger" type="button" data-delete-job>${icon("trash")}Delete job</button></p>` : ""}`);
  $(".fit .score")?.style.setProperty("view-transition-name", "job-score");
  $$(".stack.rise > *").forEach((el, i) => el.style.setProperty("--i", i));
  $("[data-more]")?.addEventListener("click", e => openMenu(e.currentTarget, [
    ...(j.link ? [{ label: "Open the posting", icon: "open", href: j.link }] : []),
    { label: "Write a letter", icon: "letter", run: () => go(`#/job/${encodeURIComponent(j.id)}/letter`) },
    { label: "Edit details", icon: "edit", run: () => editJob() },
    { label: "Delete job", icon: "trash", danger: true, run: () => deleteJob() },
  ]));
  $("[data-delete-job]")?.addEventListener("click", () => deleteJob());
  bindJob();
  refreshJobParts();
  state.openMail = false;
  jobTravel(j);
}

// Getting there: the way from home on a map, and how long it takes by car, by bike and on foot.
const MODE_NAME = { car: "Car", bike: "Bike", walk: "Walk" };
async function jobTravel(j) {
  let t;
  try { t = await api(`/api/jobs/${encodeURIComponent(j.id)}/travel`); } catch { return; }
  const box = $("#travel");
  if (!box || state.job?.id !== j.id || !t.place) return;
  if (!t.home || !Object.keys(t.modes).length) {
    if (!t.home && isOwner()) { box.hidden = false; box.className = "callout small"; box.innerHTML = `Add your home address under <a href="#/settings/profile" style="color:var(--accent-ink);text-decoration:underline">You</a> to see how long it takes to get there.`; }
    return;
  }
  let mode = t.modes.car ? "car" : Object.keys(t.modes)[0];
  const far = $("[data-far]");
  if (far && t.modes.car) far.textContent = `${mins(t.modes.car.minutes)} by car`;
  const gmaps = how => `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(t.homeName)}&destination=${encodeURIComponent(t.placeName)}&travelmode=${how}`;
  box.hidden = false;
  box.innerHTML = `<div class="map"><div class="canvas"></div></div>
    <div class="travel-body">
      <p class="label">From home to ${esc(place(j))}</p>
      <div class="modes" role="group" aria-label="How you travel">${Object.entries(t.modes).map(([k, r]) =>
        `<button class="mode" type="button" data-mode="${k}" aria-pressed="${k === mode}"><span>${icon(k)}${MODE_NAME[k]}</span><b>${mins(r.minutes)}</b><small>${r.km} km</small></button>`).join("")}</div>
      <div class="travel-links"><a href="${esc(gmaps("transit"))}" target="_blank" rel="noopener">${icon("train")}Bus and train times</a>
        <a href="${esc(gmaps("driving"))}" target="_blank" rel="noopener">${icon("open")}Open in Google Maps</a></div>
    </div>`;
  const L = await loadLeaflet();
  if (!box.isConnected) return;
  const map = makeMap(L, $(".canvas", box)), lines = L.layerGroup().addTo(map);
  L.marker([t.home.lat, t.home.lon], { icon: homeIcon(L), interactive: false, keyboard: false }).addTo(map);
  L.marker([t.place.lat, t.place.lon], { icon: pinIcon(L, j), interactive: false, keyboard: false }).addTo(map);
  const draw = () => {
    lines.clearLayers();
    const pts = t.modes[mode].line;
    L.polyline(pts, { className: "route-halo", interactive: false }).addTo(lines);
    const path = L.polyline(pts, { className: "route-line", interactive: false }).addTo(lines).getElement();
    map.fitBounds(pts, { padding: [36, 36], animate: false });
    if (path && !reduced()) {
      path.style.setProperty("--len", path.getTotalLength());
      path.classList.add("draw");
      path.addEventListener("animationend", () => path.classList.remove("draw"), { once: true });  // zooming must not bring the dashes back
    }
  };
  map.invalidateSize();
  draw();
  $$("[data-mode]", box).forEach(b => b.addEventListener("click", () => {
    mode = b.dataset.mode;
    $$("[data-mode]", box).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    draw();
  }));
}

// The score and, in one line, the main thing for or against the job.
function fitPanel(j) {
  const reasons = j.reasons || [];
  const bad = reasons.filter(r => r.tone === "bad"), good = reasons.filter(r => r.tone === "good");
  const line = typeof j.score !== "number" ? "No score yet." : j.hasText === false ? "A first guess from the title. Paste the job text for a real score."
    : (bad.length ? bad : good).slice(0, 2).map(r => r.note).join(" ");
  return `<section class="fit">${scoreBadge(j, "lg")}
    <div><p class="verdict">${esc(j.fit || "Fit")}</p><p class="small muted" style="margin-top:4px">${esc(line)}</p></div></section>`;
}

// What the job is: the tasks, and what kind of work fills the day, by the words the posting uses.
function mixBar(mix) {
  if (!mix?.length) return "";
  return `<div class="mix">
    <div class="mix-bar" role="img" aria-label="${esc(mix.map(m => `${m.label} ${m.share} percent`).join(", "))}">${mix.map((m, i) => `<i class="m${i}" style="flex:${m.share}"></i>`).join("")}</div>
    <ul class="mix-key">${mix.map((m, i) => `<li><i class="m${i}"></i><span>${esc(m.label)}</span><b>${m.share}%</b></li>`).join("")}</ul></div>`;
}

function briefPanel(f, limit = 5) {
  if (!f || (!f.tasks?.length && !f.mix?.length)) return "";
  return `<section class="sec">
    ${f.tasks?.length ? `<h2 class="label">What you would do</h2><ul class="tasks">${f.tasks.slice(0, limit).map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    ${f.mix?.length ? `<h2 class="label" ${f.tasks?.length ? 'style="margin-top:22px"' : ""}>What kind of work it is</h2>${mixBar(f.mix)}` : ""}
  </section>`;
}

// What the job asks for next to what you have: one row per thing, with the points it gave.
const MARK = { good: "✓", bad: "✕", ok: "–" };
// For the degree, the posting's own sentence sits under the verdict, so you can check it.
const specRow = (r, f) => `<li><span class="k">${esc(r.label)}</span><span class="v">${esc(r.note)}${r.key === "degree" && f?.degree?.quote ? `<q>${esc(f.degree.quote)}</q>` : ""}</span>
    <span class="pts">${r.max ? `${r.points}/${r.max}` : r.points ? r.points : ""}</span><span class="mark ${r.tone}" aria-label="${{ good: "fits", bad: "does not fit", ok: "partly" }[r.tone] || ""}">${MARK[r.tone] || ""}</span></li>`;
const skillRows = j => {
  const chips = (list, cls) => list.map(x => `<span class="tag ${cls}">${esc(x)}</span>`).join("");
  return `${j.have?.length ? `<li><span class="k">You have</span><span class="v chips">${chips(j.have, "top")}</span></li>` : ""}
    ${j.need?.length ? `<li><span class="k">You would need</span><span class="v chips">${chips(j.need, "maybe")}</span></li>` : ""}`;
};

function fitsPanel(j) {
  const reasons = j.reasons || [];
  if (!reasons.length && !j.have?.length && !j.need?.length) return "";
  return `<section class="sec"><h2 class="label">How it fits you</h2>
    <ul class="spec">${reasons.map(r => specRow(r, j.facts)).join("")}${skillRows(j)}</ul>
    ${isOwner() ? `${levelFix(j.facts?.level)}<button class="btn btn-quiet btn-sm" type="button" data-compare>Compare with another job</button>` : ""}
    <div id="job-projects">${projectsBlock(j)}</div></section>`;
}

function projectsBlock(j) {
  // Arrives with the full job, after the page is already shown, so it lives in its own slot.
  return j.projects?.length ? `<div style="margin-top:16px"><p class="label" style="margin-bottom:6px">Projects to mention</p>
      <ul class="projects">${j.projects.map((p, i) => `<li style="--i:${i}"><a href="${esc(p.url)}" target="_blank" rel="noopener" title="${esc(p.description)}"><b>${esc(p.name)}</b>${icon("open")}</a>
        <div class="chips">${p.matched.map(m => `<span class="tag top">${esc(m)}</span>`).join("")}</div></li>`).join("")}</ul></div>` : "";
}

function needsTextPanel(j) {
  return `<form class="callout form" id="text-form">
    <div><p style="font-weight:650">This page could not be read</p>
    <p class="small muted">Some sites, like Indeed, block apps. Open the posting, copy the whole job description, and paste it here.</p></div>
    <textarea class="field" name="text" rows="4" placeholder="Paste the job description"></textarea>
    <p class="error" data-error role="alert"></p>
    <div class="row-actions">${j.link ? `<a class="btn btn-secondary" href="${esc(j.link)}" target="_blank" rel="noopener">${icon("open")}Open posting</a>` : ""}
      <button class="btn btn-primary" type="submit">Read it</button></div>
  </form>`;
}

function helperNotePanel(j) {
  return `<form class="panel form" id="note-form">
    <p class="title-md">Tell ${esc(ownerName())} something</p>
    <textarea class="field" name="text" rows="2" placeholder="For example: I know someone who works there"></textarea>
    <button class="btn btn-primary" type="submit">Send note</button>
  </form>`;
}

function aboutFold(j) {
  const owner = isOwner();
  const field = (f, ph) => owner ? `<textarea class="inline prose" data-field="${f}" placeholder="${ph}">${esc(j[f])}</textarea>` : `<p class="prose">${esc(j[f]) || `<span class="faint">${ph}</span>`}</p>`;
  return `<details class="fold" ${owner ? "" : "open"}><summary><span class="s-title">About the job</span><span class="s-note">${esc(j.source || "")}</span>${icon("chev")}</summary>
    <div class="fold-body stack">
      <div><p class="label" style="margin-bottom:6px">The role</p>${field("summary", "What the role is about")}</div>
      <div><p class="label" style="margin-bottom:6px">The company</p>${field("companyAbout", "What the company does")}</div>
      ${owner ? `<div><p class="label" style="margin-bottom:6px">Your notes</p><textarea class="inline prose" data-field="notes" placeholder="Anything worth remembering">${esc(j.notes)}</textarea></div>` : ""}
      ${j.link ? `<a class="btn btn-secondary btn-sm" href="${esc(j.link)}" target="_blank" rel="noopener">${icon("open")}Open the posting</a>` : ""}
    </div></details>`;
}

function nextPanel(j) {
  const today = todayISO(), id = encodeURIComponent(j.id);
  let title, text, actions;
  if (j.status === "To apply") {
    title = "Ready to apply?";
    text = j.deadline ? `Deadline: ${fmt(j.deadline)}${j.deadline < today ? " (passed)" : ""}` : (j.letters?.length ? `${plural(j.letters.length, "letter draft")} ready.` : "Write a letter, send it, then mark it as applied.");
    actions = `<a class="btn btn-secondary" href="#/job/${id}/letter">${icon("letter")}${j.letters?.length ? "Open letter" : "Write letter"}</a>
      <button class="btn btn-primary" type="button" data-do="applied">${icon("check")}I applied</button>`;
  } else if (["Applied", "Waiting"].includes(j.status)) {
    const due = isFollowUpDue(j, today);
    title = j.repliedOn ? `They replied on ${fmt(j.repliedOn)}` : due ? "Time to follow up" : "Waiting for an answer";
    text = [`Applied: ${fmt(j.appliedOn) || "recently"}`, !j.repliedOn && j.followUp && `${due ? "follow up was due" : "follow up"}: ${fmt(j.followUp)}`].filter(Boolean).join(" · ");
    actions = `${!j.repliedOn ? `<button class="btn ${due ? "btn-primary" : "btn-secondary"}" type="button" data-do="nudge">I followed up</button>` : ""}
      <button class="btn btn-secondary" type="button" data-do="replied">They replied</button>
      <button class="btn btn-secondary" type="button" data-do="interview">Interview</button>`;
  } else if (j.status === "Interview") {
    title = "Interview stage"; text = j.nextStep || "Good luck. Note the date and who you meet under Dates and People.";
    actions = `<button class="btn btn-primary" type="button" data-do="offer">Got an offer</button><button class="btn btn-secondary" type="button" data-do="rejected">Rejected</button>`;
  } else {
    title = { Accepted: "You got it", Rejected: "Not this time", "Not interested": "Set aside" }[j.status];
    text = j.status === "Accepted" ? "Congratulations." : "It stays here for your records.";
    actions = `<button class="btn btn-secondary" type="button" data-do="reopen">Move back to To apply</button>`;
  }
  return `<div><p class="title-md">${esc(title)}</p><p class="small muted" style="margin-top:2px">${esc(text)}</p></div>
    <div class="row-actions">${actions}</div>`;
}

const statusRow = j => `<label class="setting-row small" style="min-height:40px"><span class="muted">Status</span>
    <select class="field" data-status style="width:auto;min-height:40px;padding-top:6px;padding-bottom:6px">${STATUSES.map(s => `<option ${s === j.status ? "selected" : ""}>${s}</option>`).join("")}</select></label>`;

function datesBody(j) {
  const date = f => `<input type="date" class="inline num" data-field="${f}" value="${esc(j[f] || "")}">`;
  return `<dl class="facts">
    <dt>Deadline</dt><dd>${date("deadline")}</dd>
    ${j.status === "To apply" ? "" : `<dt>Applied on</dt><dd>${date("appliedOn")}</dd>
    <dt>Follow up on</dt><dd>${date("followUp")}</dd>`}
    <dt>Next step</dt><dd><textarea class="inline" data-field="nextStep" rows="1" placeholder="For example: call on Friday">${esc(j.nextStep)}</textarea></dd>
  </dl>`;
}

function peopleBody(j) {
  const ppl = j.contacts;
  if (!ppl) return '<div class="skeleton" style="height:40px"></div>';
  return `${ppl.length ? `<ul class="stack">${ppl.map(c => `<li class="person" data-cid="${c.id}">
      <div style="min-width:0"><b>${esc(c.name)}</b><span class="muted">${[c.role, c.relation].filter(Boolean).map(x => " · " + esc(x)).join("")}</span>
      <p class="small muted">${[c.email && `<a href="mailto:${esc(c.email)}" style="color:var(--accent)">${esc(c.email)}</a>`,
        c.linkedin && `<a href="${esc(c.linkedin)}" target="_blank" rel="noopener" style="color:var(--accent)">LinkedIn</a>`,
        c.lastContact && `last contact ${fmt(c.lastContact)}`].filter(Boolean).join(" · ")}</p>
      ${c.notes ? `<p class="small">${esc(c.notes)}</p>` : ""}</div>
      <button class="icon-btn" type="button" data-person aria-label="Edit ${esc(c.name)}">${icon("edit")}</button></li>`).join("")}</ul>`
    : ""}`;
}

function timelineBody(j) {
  const ev = j.events;
  if (!ev) return '<div class="skeleton" style="height:40px"></div>';
  const owner = isOwner();
  const list = ev.length ? `<ol class="timeline">${ev.map(e => `<li data-eid="${e.id}">
      <span class="when">${fmt(e.date)}</span>
      <p style="min-width:0"><span class="kind ${KIND_CLASS[e.kind] || ""}">${esc(e.kind)}</span>${e.text ? `<span class="muted"> · </span>${esc(e.text)}` : ""}</p>
      ${owner ? `<button class="icon-btn" type="button" data-del-event aria-label="Remove">${icon("trash")}</button>` : "<span></span>"}</li>`).join("")}</ol>`
    : `<p class="small muted">${owner ? "Nothing yet. What your mail shows is added by itself." : "Nothing yet."}</p>`;
  return list;
}

function refreshJobParts() {
  const j = state.job;
  if (!j || !$("#root .job-head")) return;
  const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  const slot = document.getElementById("job-projects");
  if (slot && !slot.children.length && j.projects?.length) slot.innerHTML = projectsBlock(j);
  if (isOwner()) {
    set("next", nextPanel(j));
    if (!$("#status-row :focus")) set("status-row", statusRow(j));
    if (!$("#dates :focus")) set("dates", datesBody(j));
    set("people", peopleBody(j));
    const pf = $("#fold-people");
    if (pf) pf.hidden = !j.contacts?.length;
    const note = (k, v) => { const el = $(`[data-note="${k}"]`); if (el) el.textContent = v; };
    note("dates", j.followUp && GROUPS.progress.includes(j.status) ? `Follow up ${fmt(j.followUp)}` : j.deadline ? `Deadline ${fmt(j.deadline)}` : j.status);
    note("people", j.contacts ? (j.contacts.length ? plural(j.contacts.length, "person", "people") : "None yet") : "");
  }
  set("timeline", timelineBody(j));
  if (isOwner()) {
    set("mail", jobMailBody(j));
    const mf = $("#fold-mail");
    if (mf) mf.hidden = !j.mails?.length;
    const mn = $('[data-note="mail"]'), unread = (j.mails || []).filter(m => !m.seen).length;
    if (mn) mn.innerHTML = j.mails ? (unread ? `<span class="signal top">${plural(unread, "new mail", "new mails")}</span>` : j.mails.length ? plural(j.mails.length, "mail") : "None yet") : "";
    if (unread && isOwner() && $("#fold-mail")?.open) markSeen(j);
  }
  const tn = $('[data-note="timeline"]');
  if (tn) tn.textContent = j.events ? (j.events.length ? plural(j.events.length, "entry", "entries") : "") : "";
}

async function reloadJob(msg) {
  const j = await api(`/api/jobs/${encodeURIComponent(state.job.id)}`);
  state.job = j;
  const i = state.jobs.findIndex(x => x.id === j.id);
  if (i >= 0) state.jobs[i] = { ...state.jobs[i], ...j };
  refreshJobParts();
  if (msg) toast(msg);
}

// Optimistic: the page changes at once, the server catches up, and a failure puts things back.
async function patchJob(fields, msg) {
  const before = { ...state.job };
  Object.assign(state.job, fields);
  if (fields.status === "Applied") Object.assign(state.job, { cvSent: 1, appliedOn: state.job.appliedOn || todayISO(), followUp: state.job.followUp || addDays(todayISO(), 10) });
  refreshJobParts();
  try {
    const j = await api(`/api/jobs/${encodeURIComponent(before.id)}`, { method: "PATCH", json: fields });
    Object.assign(state.job, j);
    const i = state.jobs.findIndex(x => x.id === j.id);
    if (i >= 0) state.jobs[i] = { ...state.jobs[i], ...j };
    refreshJobParts();
    if (msg) toast(msg);
    if (fields.status || fields.appliedOn) reloadJob();  // the timeline changed too
  } catch (ex) { state.job = before; refreshJobParts(); toast(ex.message); }
}

async function logEvent(kind, text = "", msg) {
  const j = state.job;
  j.events = [{ id: "tmp", date: todayISO(), kind, text }, ...(j.events || [])];
  refreshJobParts();
  try { await api(`/api/jobs/${encodeURIComponent(j.id)}/events`, { method: "POST", json: { kind, text, date: todayISO() } }); await reloadJob(msg); }
  catch (ex) { toast(ex.message); reloadJob(); }
}

function bindJob() {
  const root = $("#root"), on = { signal: state.ctl.signal };
  root.addEventListener("change", e => {
    if (e.target.matches("[data-status]")) patchJob({ status: e.target.value }, `Moved to ${e.target.value}`);
    else if (e.target.matches("[data-field]")) patchJob({ [e.target.dataset.field]: e.target.value }, "Saved");
  }, on);
  root.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    const act = b.dataset.do;
    if (act === "applied") {
      const j = state.job;
      celebrate(b);
      await patchJob({ status: "Applied" });
      if (state.job === j && j.status === "Applied") toast("Applied today. Sift reminds you to follow up in 10 days.", { action: "Other day", onAction: () => askAppliedOn(j), ms: 6000 });
    }
    if (act === "nudge") logEvent("Email sent", "Follow up", "Logged. Next reminder in a week.");
    if (act === "replied") { await logEvent("Reply", "", "Nice. Noted their reply."); }
    if (act === "interview") { celebrate(b, 14); patchJob({ status: "Interview" }, "Interview! Good luck."); }
    if (act === "offer") { celebrate(b, 36); patchJob({ status: "Accepted" }); logEvent("Offer", "", "Congratulations!"); }
    if (act === "rejected") patchJob({ status: "Rejected" }, "Moved to Closed");
    if (act === "reopen") patchJob({ status: "To apply" }, "Back in To apply");
    if (b.matches("[data-more-mail]")) { b.previousElementSibling.classList.remove("clamp6"); b.remove(); }
    if (b.matches("[data-add-person]")) editPerson(null);
    if (b.matches("[data-person]")) editPerson(state.job.contacts.find(c => c.id === Number(b.closest("[data-cid]").dataset.cid)));
    if (b.matches("[data-del-event]")) {
      const eid = b.closest("[data-eid]").dataset.eid;
      state.job.events = state.job.events.filter(x => String(x.id) !== eid); refreshJobParts();
      api(`/api/events/${eid}`, { method: "DELETE" }).then(() => reloadJob()).catch(ex => toast(ex.message));
    }
  }, on);
  root.addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target, data = Object.fromEntries(new FormData(f));
    if (f.id === "event-form") { f.text.value = ""; return logEvent(data.kind, data.text, "Added to the timeline"); }
    if (f.id === "note-form") {
      if (!data.text.trim()) return;
      const btn = $("[type=submit]", f); btn.disabled = true;
      try {
        await api(`/api/jobs/${encodeURIComponent(state.job.id)}/notes`, { method: "POST", json: { text: data.text } });
        f.reset(); await reloadJob(`Sent to ${ownerName()}`);
      } catch (ex) { toast(ex.message); }
      btn.disabled = false;
    }
    if (f.id === "text-form") {
      const btn = $("[type=submit]", f); btn.disabled = true; btn.textContent = "Reading";
      try {
        await api(`/api/jobs/${encodeURIComponent(state.job.id)}/text`, { method: "POST", json: data });
        state.job = await api(`/api/jobs/${encodeURIComponent(state.job.id)}`);
        renderJob(); toast("Read. The fit is up to date."); loadJobs();
      } catch (ex) { $("[data-error]", f).textContent = ex.message; btn.disabled = false; btn.textContent = "Read it"; }
    }
  }, on);
}

function editJob() {
  const j = state.job;
  const input = (name, label, type = "text", ph = "") => `<label class="field-label">${label}<input class="field" name="${name}" type="${type}" value="${esc(j[name] || "")}" placeholder="${ph}"></label>`;
  openSheet(`<h2 id="sheet-title" class="title-lg">Edit job</h2>
    <form class="form" id="job-form">
      <div class="grid-2">${input("company", "Company")}${input("role", "Role")}</div>
      ${input("link", "Link", "url", "https://")}
      <div class="grid-2">${input("location", "Location")}
        <label class="field-label">Work setup<select class="field" name="workSetup">${WORK_SETUPS.map(s => `<option ${s === j.workSetup ? "selected" : ""}>${s}</option>`).join("")}</select></label></div>
      <div class="grid-2">${input("salary", "Salary", "text", "Not stated")}${input("source", "Found on", "text", "LinkedIn")}</div>
      <p class="error" data-error role="alert"></p>
      <div class="row-actions"><button class="btn btn-secondary" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
    </form>`, s => $("#job-form", s).addEventListener("submit", async e => {
    e.preventDefault();
    try {
      state.job = { ...state.job, ...await api(`/api/jobs/${encodeURIComponent(j.id)}`, { method: "PATCH", json: Object.fromEntries(new FormData(e.target)) }) };
      closeSheet(); renderJob(); loadJobs(); toast("Saved");
    } catch (ex) { $("[data-error]", e.target).textContent = ex.message; }
  }));
}

function deleteJob() {
  // Gone at once, with a few seconds to undo before the server forgets it.
  const j = state.job;
  state.jobs = state.jobs.filter(x => x.id !== j.id);
  let undone = false;
  go("#/");
  toast(`Deleted ${j.company || "the job"}`, { action: "Undo", ms: 5000, onAction: () => { undone = true; loadJobs(); } });
  setTimeout(() => { if (!undone) api(`/api/jobs/${encodeURIComponent(j.id)}`, { method: "DELETE" }).catch(ex => toast(ex.message)); }, 5200);
}

function editPerson(c) {
  const v = k => esc(c?.[k] || "");
  openSheet(`<h2 id="sheet-title" class="title-lg">${c ? "Edit person" : "Add a person"}</h2>
    <form class="form" id="person-form">
      <div class="grid-2"><label class="field-label">Name<input class="field" name="name" required value="${v("name")}"></label>
        <label class="field-label">How you know them<select class="field" name="relation">${RELATIONS.map(r => `<option ${r === (c?.relation || "Recruiter") ? "selected" : ""}>${r}</option>`).join("")}</select></label></div>
      <div class="grid-2"><label class="field-label">Their role<input class="field" name="role" value="${v("role")}"></label>
        <label class="field-label">Last contact<input class="field num" type="date" name="lastContact" value="${v("lastContact")}"></label></div>
      <div class="grid-2"><label class="field-label">Email<input class="field" type="email" name="email" value="${v("email")}"></label>
        <label class="field-label">LinkedIn<input class="field" type="url" name="linkedin" value="${v("linkedin")}" placeholder="https://"></label></div>
      <label class="field-label">Notes<input class="field" name="notes" value="${v("notes")}"></label>
      <p class="error" data-error role="alert"></p>
      <div class="row-actions">${c ? `<button class="btn btn-quiet btn-danger" type="button" data-remove>Remove</button>` : ""}
        <button class="btn btn-secondary" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
    </form>`, s => {
    const f = $("#person-form", s);
    if (!c && !matchMedia("(pointer: coarse)").matches) f.name.focus();
    $("[data-remove]", s)?.addEventListener("click", async () => { closeSheet(); await api(`/api/contacts/${c.id}`, { method: "DELETE" }); reloadJob("Removed"); });
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(f));
      try {
        if (c) await api(`/api/contacts/${c.id}`, { method: "PATCH", json: data });
        else await api(`/api/jobs/${encodeURIComponent(state.job.id)}/contacts`, { method: "POST", json: data });
        closeSheet(); $("#fold-people")?.setAttribute("open", ""); reloadJob(c ? "Saved" : "Added");
      } catch (ex) { $("[data-error]", f).textContent = ex.message; }
    });
  });
}

// Letter

async function renderLetter(id) {
  frame("jobs", '<div class="skeleton" style="height:60vh;margin-top:20px"></div>');
  let job, list;
  try { [job, list] = await Promise.all([api(`/api/jobs/${encodeURIComponent(id)}`), api(`/api/jobs/${encodeURIComponent(id)}/letters`)]); }
  catch (ex) { toast(ex.message); return go("#/"); }
  let current = list[0] || null, dirty = false;
  const llm = state.status?.llm || {};
  frame("jobs", `
    <a class="back" href="#/job/${encodeURIComponent(id)}">${icon("back")}${esc(job.company || "Job")}</a>
    <div class="screen-head"><h1 class="title-lg">Motivation letter</h1>
      <p class="muted">${esc(job.role || "")}${job.role ? " · " : ""}written by ${esc(llm.label || current?.model || "your model")} from your CV and this posting.</p></div>
    <div class="stack">
      ${current ? `<details class="fold no-print"><summary><span class="s-title">Write a new draft</span><span class="s-note">${plural(list.length, "version")}</span>${icon("chev")}</summary><div class="fold-body form">` : `<div class="panel form no-print">`}
        <div class="grid-2">
          <label class="field-label">Language<select class="field" id="l-lang">${["English", "French", "German", "Dutch", "Luxembourgish"].map(l => `<option>${l}</option>`).join("")}</select></label>
          <label class="field-label">Anything to stress?<input class="field" id="l-notes" placeholder="For example: my NLP thesis"></label>
        </div>
        <button class="btn btn-primary btn-lg" type="button" id="l-write">${current ? "Write a new draft" : "Write the letter"}</button>
        ${!state.status?.cv ? `<p class="hint">Upload your CV under <a href="#/me/cv" class="link">Profile</a> first.</p>` : ""}
        ${job.hasText === false ? `<p class="hint">The job text is missing, so the letter can only use the title. Paste the text on the job page first.</p>` : ""}
      ${current ? "</div></details>" : "</div>"}
      <div id="l-editor"></div>
    </div>`);

  const editor = () => {
    const box = $("#l-editor");
    if (!current) { box.innerHTML = ""; return; }
    box.innerHTML = `
      <div class="setting-row no-print" style="margin-bottom:8px">
        ${list.length > 1 ? `<select class="field" id="l-version" style="width:auto;min-height:40px" aria-label="Version">${list.map((x, i) =>
          `<option value="${x.id}" ${x.id === current.id ? "selected" : ""}>Version ${list.length - i} · ${esc(x.language)} · ${fmt(x.updatedAt)}</option>`).join("")}</select>` : "<span></span>"}
        <span class="small muted" id="l-state" role="status"></span>
      </div>
      <textarea class="field letter-text" id="l-text" aria-label="Letter">${esc(current.text)}</textarea>
      <div class="revise no-print" style="margin-top:10px" role="group" aria-label="Revise">
        ${[["Shorter", "Make it about 30 percent shorter. Keep the strongest points."], ["More formal", "Make the tone more formal and professional."],
           ["More personal", "Make it more personal and specific to this company, using details from the posting."], ["Fix grammar", "Fix grammar, spelling and awkward phrasing only. Change nothing else."]]
          .map(([l, ins]) => `<button class="btn btn-secondary btn-sm" type="button" data-revise="${esc(ins)}">${l}</button>`).join("")}
      </div>
      <input class="field no-print" id="l-custom" placeholder="Or say what to change, then press Enter" style="margin-top:10px">
      <div class="row-actions no-print" style="margin-top:14px">
        <button class="btn btn-secondary" type="button" id="l-copy">${icon("copy")}Copy</button>
        <a class="btn btn-secondary" href="/api/letters/${current.id}/download?format=docx">Word</a>
        <button class="btn btn-primary" type="button" id="l-save">Save</button>
      </div>
      <p class="hint" style="margin-top:12px">Read every sentence before you send it. Models still get details wrong now and then.</p>`;
    $("#l-lang").value = current.language;
    const say = m => { $("#l-state").textContent = m; };
    $("#l-text").addEventListener("input", () => { dirty = true; say("Not saved"); });
    $("#l-version")?.addEventListener("change", e => { current = list.find(x => String(x.id) === e.target.value); dirty = false; editor(); });
    $("#l-save").addEventListener("click", async () => {
      const l = await api(`/api/letters/${current.id}`, { method: "PUT", json: { text: $("#l-text").value } });
      list = list.map(x => x.id === l.id ? l : x); current = l; dirty = false; say("Saved");
    });
    $("#l-copy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("#l-text").value); toast("Copied. Paste it into your email."); } catch { $("#l-text").select(); }
    });
    const revise = async ins => {
      if (!ins.trim()) return;
      $$(".revise button").forEach(b => (b.disabled = true)); say("Rewriting");
      try {
        const l = await api(`/api/letters/${current.id}/revise`, { method: "POST", json: { instruction: ins, text: $("#l-text").value } });
        list = [l, ...list]; current = l; dirty = false; editor(); $("#l-state").textContent = "Saved as a new version";
      } catch (ex) { say(""); toast(ex.message); $$(".revise button").forEach(b => (b.disabled = false)); }
    };
    $$("[data-revise]").forEach(b => b.addEventListener("click", () => revise(b.dataset.revise)));
    $("#l-custom").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); revise(e.target.value); } });
  };
  editor();
  $("#l-write").addEventListener("click", async e => {
    if (dirty && !confirm("Write a new draft? Your unsaved changes stay in the old version only if you save first.")) return;
    const b = e.currentTarget; b.disabled = true; b.textContent = "Writing your letter";
    $("#l-text")?.classList.add("writing");
    try {
      const l = await api(`/api/jobs/${encodeURIComponent(id)}/letters`, { method: "POST", json: { language: $("#l-lang").value, notes: $("#l-notes").value } });
      list = [l, ...list]; current = l; dirty = false; editor();
      b.closest("details")?.removeAttribute("open");
    } catch (ex) { toast(ex.message, { ms: 6000 }); $("#l-text")?.classList.remove("writing"); }
    b.disabled = false; b.textContent = "Write a new draft";
  });
}

// You: CV, profile, family, notifications, mail, writing, data

const fold = (id, title, note, body, open = false) => `<details class="fold" id="${id}" ${open ? "open" : ""}>
  <summary><span class="s-title">${title}</span><span class="s-note">${note}</span>${icon("chev")}</summary><div class="fold-body">${body}</div></details>`;

function settingsParts(me, people, st) {
  const pushOn = me.push && window.Notification?.permission === "granted";
  const push = ["push", "Notifications", pushOn ? "On" : "Off", () => pushBody(pushOn, me)];
  return isOwner() ? [
    ["profile", "What you are looking for", st.profile?.roles?.length ? esc(st.profile.roles.join(", ")) : "Tell Sift", () => profileBody(st)],
    ["family", "Family", people.length > 1 ? plural(people.length - 1, "person", "people") : "Invite someone", () => familyBody(people)],
    ["mail", "Email", st.mail?.ready ? (st.mail.last?.ok === false ? "Problem" : "Connected") : "Not connected", () => mailBody(st)],
    push,
    ["ai", "Letters", esc(st.llm?.provider === "claude" ? "Claude" : "On this computer"), () => aiBody(st)],
    ["account", "Account", esc(me.name || ""), () => accountBody(me, true)],
  ] : [push, ["account", "Account", esc(me.name || ""), () => accountBody(me, false)]];
}

// Settings: a list of parts and one part open. Side by side on a wide screen; on a phone the list is the screen and a
// part opens as the next screen.
async function renderYou(open = "", reload = true) {
  const owner = isOwner();
  if (state.screen !== "you") frame("you", `<div class="screen-head"><h1 class="title-xl">Settings</h1></div>${'<div class="skeleton" style="height:60px;margin-top:10px"></div>'.repeat(5)}`);
  if (reload || !state.you) {
    let me = state.you?.me || {}, people = state.you?.people || [];
    try { [me, people] = await Promise.all([api("/api/me"), owner ? api("/api/people") : []]); if (owner) await loadStatus(); } catch (ex) { toast(ex.message); }
    state.you = { me, people };
    if (!["you", "settings"].includes(parseRoute().name)) return; // you moved on while it loaded
  }
  const parts = settingsParts(state.you.me, state.you.people, state.status || {});
  const cur = parts.find(x => x[0] === open) || parts[0];
  frame("you", `<div class="screen-head">${isOwner() ? `<a class="back" href="#/me">${icon("back")}Profile</a>` : ""}<h1 class="title-xl">Settings</h1>
    <p class="muted">${owner ? `Signed in as ${esc(state.user.name)}.` : `You help ${esc(ownerName())} find a job. Thank you.`}</p></div>
    ${installHint()}
    <div class="set" ${open === cur[0] ? "data-open" : ""}>
      <nav class="set-nav" aria-label="Settings">${parts.map(([id, title, note]) => `<a class="set-link" href="#/settings/${id}" ${id === cur[0] ? 'aria-current="true"' : ""}>
        <span class="s-title">${title}</span><span class="s-note">${note}</span>${icon("chev")}</a>`).join("")}</nav>
      <section class="set-pane" id="f-${cur[0]}" aria-labelledby="set-title">
        <a class="back set-back" href="#/settings">${icon("back")}Settings</a>
        <h2 class="title-md" id="set-title">${cur[1]}</h2>${cur[3]()}
      </section>
    </div>`);
  $("[data-hide-hint]")?.addEventListener("click", e => { store.set("hint-install", "1"); e.target.closest(".callout").remove(); });
  bindYou();
}

// Profile: everything about you, one part per screenful: an overview with what to do next, then CV, skills, GitHub,
// LinkedIn and letters. Scrolling settles on a part, and the rail on the right says where you are and where you can go.

const ME_PARTS = { cv: "CV", skills: "Skills", market: "Market", proof: "Proof" };
const ME_BLOCKS = { ...ME_PARTS, github: "GitHub", linkedin: "LinkedIn", letters: "Letters" };  // the last three are blocks inside Proof

function skillNote(r, p) {
  const n = r.repos.length;
  return [r.cv ? "On your CV." : "Not on your CV.",
    n ? `In ${plural(n, "project")} on GitHub: ${r.repos.slice(0, 6).map(esc).join(", ")}${n > 6 ? " and more" : ""}.` : "In no project on GitHub.",
    r.linkedin === null ? "" : r.linkedin ? "On LinkedIn." : "Not on LinkedIn.",
    r.asked ? `Asked for in ${r.asked} of ${plural(p.postings, "job")} you saved or found.` : "No job you saved or found asks for it."].filter(Boolean).join(" ");
}

async function renderMe(fresh = null) {
  const head = (text, more = "") => `<header class="screen-head"><div class="head-row"><h1 class="title-xl">Profile</h1><a class="btn btn-sm btn-quiet" href="#/settings">${icon("gear")}Settings</a></div>${text ? `<p class="muted">${text}</p>` : ""}${more}</header>`;
  const first = state.screen !== "me" && !reduced(), wasMe = state.screen === "me";
  if (state.screen !== "me") frame("me", `${head("")}${'<div class="skeleton" style="height:58px;margin-top:6px"></div>'.repeat(6)}`);
  let p = fresh, letters = [], market = null, trend = null;
  try {
    [p, letters, market, trend] = await Promise.all([p || api("/api/portfolio"), api("/api/letters"), api("/api/market").catch(() => null),
      api("/api/market/trend").catch(() => null), loadStatus()]);
    // GitHub is read again by itself when what the app knows is more than a day old.
    if (!fresh && p.github.user && Date.now() - new Date(p.github.at) > 864e5) p = await api("/api/portfolio/refresh", { method: "POST" }).catch(() => p);
  } catch (ex) { toast(ex.message); return; }
  if (parseRoute().name !== "me") return;
  const st = state.status || {}, want = parseRoute().id;
  const li = p.linkedin.has, lr = p.linkedin.review;
  const has = r => Boolean(r.cv || r.repos.length);
  const mine = p.skills.filter(has), wanted = p.skills.filter(r => r.asked);
  const gaps = wanted.filter(r => !has(r)).sort((a, b) => b.asked - a.asked);
  const mark = on => `<i class="mk ${on ? "on" : ""}" role="img" aria-label="${on ? "yes" : "no"}"></i>`;
  const share = r => p.postings ? Math.round(100 * r.asked / p.postings) : 0;
  // One line per skill: how many of the jobs ask for it, and where you show it. A hatched bar is a skill you do not show yet.
  const row = r => `<details class="sk-row ${r.asked && !has(r) ? "gap" : ""}"><summary>
      <span class="sk-name">${esc(r.name)}</span>
      <span class="sk-ask">${r.asked ? `<span class="bar-track"><i class="${has(r) ? "" : "open"}" style="width:${share(r)}%"></i></span><b class="num">${share(r)}%</b>` : ""}</span>
      <span class="sk-c">${mark(r.cv)}</span>
      <span class="sk-c num">${r.repos.length || mark(false)}</span>
      ${li ? `<span class="sk-c">${mark(r.linkedin)}</span>` : ""}</summary>
    <p class="sk-more small">${skillNote(r, p)}</p></details>`;
  // Skills that under one job in twenty asks for say little: they wait under one line with the ones nobody asked for.
  const ranked = wanted.sort((x, y) => y.asked - x.asked), asked = ranked.filter(r => share(r) >= 5), extra = [...ranked.filter(r => share(r) < 5), ...p.skills.filter(r => !r.asked && has(r))];
  const repos = p.github.repos;
  const jobs = state.jobs.filter(j => !["Rejected", "Withdrawn"].includes(j.status));

  const skills = p.skills.length ? `${gaps.length ? `<p class="sk-gaps">Asked for, not shown yet: ${gaps.slice(0, 8).map(r => `<b>${esc(r.name)}</b>`).join(", ")}.</p>` : ""}
      <div class="sk ${li ? "" : "no-li"}">
        <div class="sk-head" aria-hidden="true"><span></span><span class="sk-ask-h">Jobs that ask for it</span><span>CV</span><span>GitHub</span>${li ? "<span>LinkedIn</span>" : ""}</div>
        ${asked.map(row).join("") || `<p class="muted" style="padding:14px 0">No job read yet. Search on Find and the skills they ask for are listed here.</p>`}
        ${extra.length ? `<details class="weaker"><summary><span>${plural(extra.length, "more skill")} that few or no jobs ask for</span>${icon("chev")}</summary>${extra.map(row).join("")}</details>` : ""}
      </div>${askedHtml(market)}` : `<p class="muted">Upload your CV or add GitHub, and every skill they show is listed here.</p>`;
  const github = `${repos.length ? `<div class="list">${repos.map(r => `<a class="repo-row" href="${esc(r.url)}" target="_blank" rel="noopener">
          <span class="who"><span class="company">${esc(r.name)}</span></span>${icon("open")}</a>`).join("")}</div>` : ""}
      <details class="weaker" ${p.github.user ? "" : "open"}><summary><span>${p.github.user ? `GitHub account: ${esc(p.github.user)}` : "Add your GitHub"}</span>${icon("chev")}</summary>${githubBody(p.github)}</details>`;
  const linkedin = `${lr ? `<p>${lr.done ? `On your profile: ${esc(lr.checks.filter(c => c.ok).map(c => c.label.toLowerCase()).join(", "))}.` : "Your profile is added."}</p>
        <div class="row-actions pf-again" style="margin-top:14px"><label class="btn btn-secondary" style="cursor:pointer">Upload a new LinkedIn PDF<input type="file" accept=".pdf" class="sr" data-linkedin-file></label>
          <span class="small muted">On LinkedIn: More, Save to PDF.</span></div>
`
        : `<p class="muted" style="max-width:60ch">Paste your profile or upload its PDF.</p>`}
      <details class="weaker" ${lr ? "" : "open"}><summary><span>${lr ? "Update your profile text" : "Add your profile"}</span>${icon("chev")}</summary>
        <form class="form" id="linkedin-form" style="padding-top:14px">
          <label class="field-label">Link to your profile<input class="field" name="link" value="${esc(p.linkedin.link || "")}" placeholder="linkedin.com/in/yourname" autocapitalize="off" spellcheck="false"></label>
          <label class="field-label">Your profile as text<textarea class="field" name="text" rows="6" placeholder="Open your profile, select everything from your name down to your skills, copy, and paste it here."></textarea>
            <span class="hint">Or upload the PDF: More, Save to PDF. Set LinkedIn to English first.</span></label>
          <div class="row-actions"><label class="btn btn-secondary" style="cursor:pointer">Upload the PDF<input type="file" accept=".pdf" class="sr" data-linkedin-file></label>
            <button class="btn btn-primary" type="submit">Check my profile</button></div>
        </form></details>`;
  const letterList = `${letters.length ? `<div class="list">${letters.map(l => `<a class="doc-row" href="#/job/${encodeURIComponent(l.jobId)}/letter">
          <span class="who"><span class="company">${esc(l.role || "Letter")}</span><span class="role">${esc(l.company || "Company unknown")}</span>
            <span class="small muted clamp2">${esc(l.start)}</span></span>
          <span class="meta num">${esc(l.language)} · ${l.words} words · ${fmt(l.updatedAt)}</span></a>`).join("")}</div>`
        : `<p class="muted">No letters yet.</p>`}
      ${jobs.length ? `<form class="doc-new" id="letter-new"><select class="field" name="job" aria-label="Job">${jobs.map(j => `<option value="${esc(j.id)}">${esc(j.company || "Company unknown")}${j.role ? ` · ${esc(j.role)}` : ""}</option>`).join("")}</select>
        <button class="btn btn-secondary" type="submit">${icon("letter")}Write a letter</button></form>` : ""}`;
  const parts = {
    cv: [st.cv ? (st.review ? `${st.review.score} / 100` : esc(st.cv.filename)) : "Not uploaded", cvBody(st)],
    skills: [p.skills.length ? `${mine.length} shown${gaps.length ? ` · ${gaps.length} missing` : ""}${p.postings ? ` · ${plural(p.postings, "job")} read` : ""}` : "None yet", skills],
    market: [trend?.n ? `${plural(trend.n, "posting")} · last 12 weeks` : "Nothing yet", trendHtml(trend)],
    proof: [[p.github.user && plural(repos.length, "project"), lr && "LinkedIn", letters.length && plural(letters.length, "letter")].filter(Boolean).join(" · ") || "Nothing yet",
      [["github", p.github.user ? plural(repos.length, "project") : "Not added", github], ["linkedin", lr ? `From ${fmt(p.linkedin.at)}` : "Not added", linkedin],
        ["letters", letters.length ? plural(letters.length, "letter") : "None yet", letterList]].map(([k, note, body]) =>
        `<section class="me-block" id="me-${k}"><header class="me-block-head"><h3 class="title-md">${ME_BLOCKS[k]}</h3><span class="s-note">${note}</span></header>${body}</section>`).join("")],
  };
  const lower = f => /^[A-Z][a-z]/.test(f) ? f[0].toLowerCase() + f.slice(1) : f;
  const covered = asked.filter(has);
  const stat = (n, label, size, part) => `<button class="sec stat ${size}" type="button" data-me-jump="${part}"><b class="num">${n}</b><span>${label}</span></button>`;
  const section = (k, note, body) => `<section class="me-sec" id="me-${k}" data-part="${k}" aria-labelledby="me-h-${k}">
      <header class="me-sec-head"><h2 class="title-lg" id="me-h-${k}">${ME_PARTS[k]}</h2><span class="s-note">${note}</span></header>${body}</section>`;
  const to = want in ME_BLOCKS && !fresh ? want : wasMe ? state.mePart : "";  // after a save you stay on the part you were on
  frame("me", `<section class="me-sec me-top" id="me-top" data-part="top">${head(p.hasCv || repos.length
      ? `${plural(mine.length, "skill")} shown${p.fields.length ? `, strongest in ${esc(p.fields.map(lower).join(", ").replace(/, ([^,]*)$/, " and $1"))}` : ""}.`
      : `Start with your CV.`,
      `<div class="row-actions pf-again"><button class="btn btn-secondary btn-sm" type="button" data-portfolio-refresh>Check everything again</button>
        <span class="small muted">${p.github.at ? `GitHub read ${fmt(p.github.at)}` : "GitHub not added"}${p.linkedin.at ? ` · LinkedIn from ${fmt(p.linkedin.at)}` : ""}</span></div>`)}
      <div class="bento ${first ? "stagger" : ""}">
        ${st.review ? stat(st.review.score, "CV score out of 100", "b-2", "cv") : ""}
        ${stat(mine.length, mine.length === 1 ? "skill shown" : "skills shown", "b-2", "skills")}
        ${asked.length ? stat(`${covered.length}<small> of ${asked.length}</small>`, "skills jobs ask for that you show", "b-2", "skills") : ""}
        ${repos.length ? stat(repos.length, repos.length === 1 ? "project on GitHub" : "projects on GitHub", "b-3", "github") : ""}
        ${letters.length ? stat(letters.length, letters.length === 1 ? "letter written" : "letters written", "b-3", "letters") : ""}
        ${covered.length ? `<section class="sec b-6"><h2 class="label">Asked most, and you show it</h2>
          <ul class="bars">${covered.slice(0, 6).map(r => `<li><span class="bar-k">${esc(r.name)}</span><span class="bar-track"><i style="width:${share(r)}%"></i></span><b class="num">${share(r)}%</b></li>`).join("")}</ul></section>` : ""}
      </div></section>
    ${Object.entries(parts).map(([k, [note, body]]) => section(k, note, body)).join("")}
    <nav class="me-rail" aria-label="Parts of your profile"><span class="me-rail-mark" aria-hidden="true"></span>
      ${[["top", "Overview"], ...Object.entries(ME_PARTS)].map(([k, l]) => `<button type="button" data-me-jump="${k}" aria-label="${l}"><span>${l}</span></button>`).join("")}</nav>`);

  // The rail follows the scroll: the part that crosses the upper half of the screen is the one you are on.
  const rail = $(".me-rail"), calm = reduced();
  const here = k => {
    state.mePart = k;
    $$("button", rail).forEach(b => b.dataset.meJump === k ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"));
    const b = $(`[data-me-jump="${k}"]`, rail), m = $(".me-rail-mark", rail);
    m.style.transform = `translateY(${b.offsetTop}px)`;
    m.style.height = `${b.offsetHeight}px`;
  };
  const io = new IntersectionObserver(seen => { const e = seen.filter(x => x.isIntersecting).pop(); if (e) here(e.target.dataset.part); }, { rootMargin: "-35% 0px -60% 0px" });
  $$(".me-sec").forEach(sec => io.observe(sec));
  state.ctl.signal.addEventListener("abort", () => io.disconnect());
  here("top");
  // One turn of the wheel at the end of a part goes to the next one, and at its start to the one before. Inside a part
  // that is longer than the screen the wheel scrolls as usual. Touch needs none of this: the snap does it.
  let busy = 0;
  addEventListener("wheel", e => {
    if (e.ctrlKey || sheet.open) return;
    if (Date.now() < busy) { e.preventDefault(); return; }
    if (Math.abs(e.deltaY) < 20) return;
    const secs = $$(".me-sec"), i = secs.findIndex(x => x.dataset.part === state.mePart), r = secs[i]?.getBoundingClientRect();
    const next = !r ? null : e.deltaY > 0 && r.bottom <= innerHeight + 4 ? secs[i + 1] : e.deltaY < 0 && r.top >= 0 ? secs[i - 1] : null;
    if (!next) return;
    e.preventDefault();
    busy = Date.now() + 800;
    next.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, { passive: false, signal: state.ctl.signal });
  $$("[data-me-jump]").forEach(b => b.addEventListener("click", () => $(`#me-${b.dataset.meJump}`).scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" })));
  $("#letter-new")?.addEventListener("submit", e => { e.preventDefault(); go(`#/job/${encodeURIComponent(e.target.job.value)}/letter`); });
  $("[data-open-cv]")?.addEventListener("click", openCv);
  if (to && to !== "top") $(`#me-${to}`).scrollIntoView({ block: "start" });
  bindYou();
}

async function saveLinkedin(body, button) {
  if (button) { button.disabled = true; button.classList.add("busy"); }
  try {
    const r = body instanceof FormData ? await api("/api/linkedin/file", { method: "POST", body }) : await api("/api/linkedin", { method: "PUT", json: body });
    toast(r.review ? `Checked: ${r.review.done} of ${r.review.total} fine.` : "Saved");
    await renderMe();
  } catch (ex) { toast(ex.message, { ms: 6000 }); if (button) { button.disabled = false; button.classList.remove("busy"); } }
}

function cvBody(st) {
  const r = st.review;
  const reviewHtml = r ? `
    <div style="display:flex;gap:16px;align-items:center;margin:4px 0 14px">
      <div class="ring" style="--p:${r.score};--c:${r.score >= 80 ? "var(--top)" : r.score >= 55 ? "var(--accent)" : "var(--low)"}"><span>${r.score}</span></div>
      <div><p style="font-weight:650">${esc(r.verdict)}</p><p class="tiny muted">${esc(st.cv.filename)} · ${fmt(st.cv.uploadedAt)}</p></div>
    </div>` : "";
  return `${st.cv ? "" : `<p class="small muted" style="margin-bottom:10px">PDF, Word, LaTeX or a zip from Overleaf.</p>`}
    ${reviewHtml}
    <div class="row-actions">
      ${st.cv ? `<button class="btn btn-primary" type="button" data-open-cv>${icon("open")}Open CV</button>` : ""}
      <label class="btn ${st.cv ? "btn-secondary" : "btn-primary"}" style="cursor:pointer">${st.cv ? "Upload a new CV" : "Upload CV"}<input type="file" accept=".pdf,.docx,.tex,.zip,.txt,.md" class="sr" data-cv></label>
      ${st.cv && st.llm?.online && st.llm.provider === "claude" ? `<button class="btn btn-secondary" type="button" data-deep-review>Deep review</button>` : ""}
    </div>`;
}

// Your CV as you uploaded it. A file that is not a PDF is shown as the text read from it.
async function openCv() {
  const st = state.status || {}, pdf = /\.pdf$/i.test(st.cv?.filename || "");
  let text = "";
  if (!pdf) { try { text = await (await fetch("/api/cv/file")).text(); } catch { return toast("The CV could not be opened."); } }
  openSheet(`<div class="head-row"><h2 id="sheet-title" class="title-lg">Your CV</h2>
      <a class="btn btn-sm btn-quiet" href="/api/cv/file" target="_blank" rel="noopener">${icon("open")}${pdf ? "Open in a new tab" : "Open as text"}</a></div>
    <p class="small muted">${esc(st.cv.filename)} · ${fmt(st.cv.uploadedAt)}${pdf ? "" : " · shown as the text Sift read from it"}</p>
    <div class="cv-view">${pdf ? `<iframe class="cv-file" src="/api/cv/file#view=FitH" title="Your CV"></iframe>` : `<pre class="cv-file cv-text">${esc(text)}</pre>`}</div>`);
  sheet.classList.add("wide");
}

function githubBody(g = {}) {
  return `<form class="form" id="github-form" style="padding-top:14px">
    <label class="field-label">GitHub name<input class="field" name="user" value="${esc(g.user || "")}" placeholder="github.com/yourname" autocapitalize="off" spellcheck="false"></label>
    <div class="row-actions">${g.user ? `<button class="btn btn-secondary" type="button" data-github-refresh>Read again${g.at ? `, last ${fmt(g.at)}` : ""}</button>` : ""}<button class="btn btn-primary" type="submit">Save</button></div></form>`;
}

async function saveGithub(user, b) {
  if (b) { b.disabled = true; b.classList.add("busy"); }
  try {
    const r = user === null ? await api("/api/github/refresh", { method: "POST" }) : await api("/api/github", { method: "PUT", json: { user } });
    toast(r.user ? `Read ${plural(r.projects.length, "project")}. Updated the fit of ${plural(r.rescored, "job")}.` : "GitHub removed");
    loadJobs();
    await renderYouKeep("f-github");
  } catch (ex) { toast(ex.message, { ms: 6000 }); if (b) { b.disabled = false; b.classList.remove("busy"); } }
}

const LEVEL_NAMES = [["intern", "Internship or student job"], ["junior", "Junior or graduate"], ["mid", "Mid level"], ["senior", "Senior"]];

function profileBody(st) {
  const p = st.profile || {};
  return `<form class="form" id="profile-form">
    <label class="field-label">Job titles you want<input class="field" name="roles" value="${esc((p.roles || []).join(", "))}" placeholder="Data Scientist, Data Analyst" autocapitalize="words"></label>
    <fieldset class="checks-row"><legend>Level</legend>${LEVEL_NAMES.map(([k, l]) =>
      `<label class="check"><input type="checkbox" name="levels" value="${k}" ${p.levels?.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</fieldset>
    <div class="grid-2">
      <label class="field-label">Where to look<input class="field" name="where" value="${esc(p.where?.[0] || "")}" placeholder="Luxembourg"></label>
      <label class="field-label">Second place, if you like<input class="field" name="where" value="${esc(p.where?.[1] || "")}" placeholder="Utrecht"></label>
    </div>
    <div class="grid-2">
      <label class="field-label">Work setup<select class="field" name="setup">${[["", "No preference"], ["Hybrid", "Hybrid"], ["Remote", "Remote"], ["On site", "On site"]].map(([v, l]) =>
        `<option value="${v}" ${(p.setup || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    </div>
    <label class="check"><input type="checkbox" name="border" ${p.border ? "checked" : ""}><span>Also just across the border: Trier, Saarbrücken, Metz, Arlon</span></label>
    <div class="grid-2">
      <label class="field-label">Years of work experience<input class="field num" name="years" type="number" min="0" max="40" inputmode="numeric" value="${p.years || 0}"></label>
      <label class="field-label">Languages you speak<input class="field" name="languages" value="${esc(st.languages || "")}" placeholder="English, French, German"></label>
    </div>
    <label class="field-label">Company career pages to watch<textarea class="field field-short" name="companies" rows="2" placeholder="One link per line" spellcheck="false">${esc((p.companies || []).join("\n"))}</textarea>
      <span class="hint small muted">Read on every search. Works for pages on Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Personio and Workday.</span></label>
    <label class="field-label">Home address<input class="field" name="home" value="${esc(st.home || "")}" placeholder="Street, town" autocomplete="street-address"></label>
    ${p.degrees?.length ? `<p class="small muted">Your degrees, read from your CV: ${esc(p.degrees.join(", "))}.</p>` : ""}
    <button class="btn btn-primary" type="submit">Save</button></form>`;
}

const joinLink = token => `${state.status?.publicUrl || location.origin}/#/join/${token}`;
const localOnly = () => !state.status?.publicUrl && /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);

function familyBody(people) {
  const others = people.filter(p => p.id !== state.user.id);
  return `<p class="small muted" style="margin-bottom:12px">They see your jobs and can send you some. Your mails only if you switch that on.</p>
    ${localOnly() ? `<p class="callout small" style="margin-bottom:12px">Sift runs only on this computer for now, so their link works only here. Put it online first (see the README).</p>` : ""}
    ${others.length ? `<ul class="stack" style="margin-bottom:14px">${others.map(p => `<li class="setting-row" data-uid="${p.id}">
      <span><b>${esc(p.name)}</b><span class="tiny muted" style="display:block">${p.lastSeen ? `Last here ${fmt(p.lastSeen)}` : "Not joined yet"}</span></span>
      <span style="display:flex;gap:4px;align-items:center"><label class="check"><input type="checkbox" data-sees-mail ${p.seesMail ? "checked" : ""}><span>Reads mails</span></label>
      <button class="btn btn-sm btn-secondary" type="button" data-relink>New link</button>
      <button class="icon-btn" type="button" data-remove-person aria-label="Remove ${esc(p.name)}">${icon("trash")}</button></span></li>`).join("")}</ul>` : ""}
    <form class="form" id="invite-form">
      <label class="field-label">Invite someone<input class="field" name="name" placeholder="Their name, for example Mama" required></label>
      <button class="btn btn-primary" type="submit">Create invite link</button>
    </form>`;
}

function shareLinkSheet(name, token, existing) {
  const link = joinLink(token);
  openSheet(`<h2 id="sheet-title" class="title-lg">${existing ? `New sign in link for ${esc(name)}` : `Invite ${esc(name)}`}</h2>
    <p class="muted" style="margin-top:-8px">Send this link to ${esc(name)}, for example on WhatsApp. Opening it signs them in. It works once, for 14 days.</p>
    <div class="copybox"><code>${esc(link)}</code><button class="btn btn-sm btn-secondary" type="button" data-copy>${icon("copy")}Copy</button></div>
    <div class="row-actions">${navigator.share ? `<button class="btn btn-primary btn-lg" type="button" data-share>${icon("share")}Send link</button>` : ""}
      <button class="btn btn-secondary btn-lg" type="button" data-close>Done</button></div>`, s => {
    $("[data-copy]", s).addEventListener("click", async () => { try { await navigator.clipboard.writeText(link); toast("Link copied"); } catch { toast("Select the link and copy it."); } });
    $("[data-share]", s)?.addEventListener("click", () => navigator.share({ title: "Sift", text: `Hi ${name}, with this link you can send me jobs you find:`, url: link }).catch(() => {}));
  });
}

const PUSH_KINDS = { owner: [["reply", "A company answers"], ["find", "The search finds a job that fits"], ["job", "Someone sends you a job"],
  ["daily", "Morning summary: interviews, follow ups, deadlines"]], helper: [["status", "An application, an interview or an answer"]] };
function pushBody(on, me = {}) {
  const supported = "serviceWorker" in navigator && "PushManager" in window;
  const off = me.pushOff || [];
  const kinds = on ? `<p class="label" style="margin:14px 0 2px">Tell me when</p>${PUSH_KINDS[isOwner() ? "owner" : "helper"].map(([k, label]) =>
    `<label class="setting-row"><span>${label}</span><input type="checkbox" class="switch" data-push-kind="${k}" ${off.includes(k) ? "" : "checked"}></label>`).join("")}
    <button class="btn btn-sm btn-quiet" type="button" data-push-test style="margin-left:-12px">Send a test</button>` : "";
  return `<div class="setting-row"><span>Notifications on this device.</span>
      <input type="checkbox" class="switch" data-push ${on ? "checked" : ""} ${supported ? "" : "disabled"} aria-label="Notifications"></div>
    ${!supported && isIOS() && !standalone() ? `<p class="callout small" style="margin-top:10px">On an iPhone: tap Share, then Add to Home Screen. Open Sift from there and turn this on.</p>`
      : !supported ? `<p class="hint">This browser cannot show notifications.</p>` : ""}${kinds}`;
}

function mailBody(st) {
  const m = st.mail || {}, last = m.last || {};
  const state_ = !m.ready ? "" : last.ok === false ? last.message : m.lastCheck ? `Connected, checked ${new Date(m.lastCheck).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Connected";
  return `<form class="form" id="mail-form">
    <p class="small muted">Sift only reads your mail. It never sends or deletes.</p>
    ${m.ready ? `<p class="w-done">${icon("check")}<span>${esc(m.address)}</span></p><details class="fix"><summary class="small muted">Connect again or change the address</summary>` : ""}
    <div class="stack" data-mail-fields>${mailFields(m.address || "")}</div><p class="error" data-error role="alert"></p>
    <button class="btn btn-primary" type="submit">Paste and connect</button>${m.ready ? "</details>" : ""}
    ${state_ ? `<p class="small ${last.ok === false ? "error" : "muted"}" id="mail-state" role="status">${esc(state_)}</p>` : `<p id="mail-state" hidden></p>`}
    <div class="row-actions">${m.ready ? `<button class="btn btn-secondary" type="button" data-check-mail>Check now</button>` : ""}</div></form>`;
}

function aiBody(st) {
  const l = st.llm || {};
  return `<form class="form" id="ai-form">
    <p class="small ${l.online ? "muted" : "error"}">${l.online ? `Letters are written by ${esc(l.label)}.` : l.provider === "claude" ? "The Claude key does not work. Check it below." : "Ollama is not running on this computer, so letters cannot be written."}</p>
    <label class="field-label">Claude key, for better letters<input class="field" type="password" name="anthropic_key" autocomplete="off" placeholder="${l.claudeKey ? "Saved" : "sk-ant-…"}"></label>
    <p class="hint">Optional, a few cents per letter. Make one at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener" style="color:var(--accent)">console.anthropic.com</a>.</p>
    <button class="btn btn-primary" type="submit">Save</button></form>`;
}

function accountBody(me, owner) {
  return `<form class="form" id="account-form">
    <label class="field-label">Name<input class="field" name="name" value="${esc(me.name || "")}" autocomplete="name"></label>
    <label class="field-label">${me.hasPassword ? "New password" : "Password, for your phone"}<input class="field" type="password" name="password" autocomplete="new-password" placeholder="At least 8 characters"></label>
    <div class="row-actions"><button class="btn btn-secondary" type="button" data-logout>Sign out</button><button class="btn btn-primary" type="submit">Save</button></div>
    ${owner ? `<p class="hint">Everything is saved in shortlist.db, with a copy every day. <a href="/api/export" download style="color:var(--accent)">Download a copy</a></p>` : ""}</form>`;
}

async function uploadCv(e) {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  toast("Reading your CV");
  const fd = new FormData(); fd.append("file", f);
  try {
    const r = await api("/api/cv", { method: "POST", body: fd });
    await loadStatus();
    toast(`CV saved. Score ${r.review.score}. Updated the fit of ${plural(r.rescored, "job")}.`);
    loadJobs();
    if (state.screen === "me" || state.screen === "you") await renderYouKeep("f-cv"); else renderJobs();
  } catch (ex) { toast(ex.message); }
}

function bindYou() {
  const root = $("#root"), on = { signal: state.ctl.signal };
  if ($("#mail-form")) bindMailFields($("#mail-form"));
  $("[data-cv]", root)?.addEventListener("change", uploadCv);
  $("[data-deep-review]", root)?.addEventListener("click", async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Reading your CV";
    try { await api("/api/cv/review", { method: "POST", json: { deep: true } }); await renderYouKeep("f-cv"); }
    catch (ex) { toast(ex.message, { ms: 6000 }); b.disabled = false; b.textContent = "Try again"; }
  }, on);
  const saveSettings = async (form, msg) => {
    const data = Object.fromEntries(new FormData(form));
    for (const k of ["mail_password", "anthropic_key"]) if (k in data && !data[k]) delete data[k];
    const b = $("[type=submit]", form); b.disabled = true;
    try { state.status = await api("/api/settings", { method: "PUT", json: data }); toast(msg); loadJobs(); }
    catch (ex) { toast(ex.message); }
    b.disabled = false;
  };
  root.addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    if (f.id === "profile-form") {
      const fd = new FormData(f), b = $("[type=submit]", f);
      b.disabled = true;
      try {
        state.status = await api("/api/settings", { method: "PUT", json: { home: fd.get("home"), languages: fd.get("languages"),
          profile: { roles: fd.get("roles"), levels: fd.getAll("levels"), where: fd.getAll("where").map(w => w.replace(/,.*/, "").trim()).filter(Boolean), border: fd.has("border"), setup: fd.get("setup"), years: fd.get("years"), companies: fd.get("companies") } } });
        const typed = String(fd.get("companies") || "").split(/[\s,]+/).filter(Boolean).length, left = typed - (state.status.profile?.companies?.length || 0);
        toast(left > 0 ? `Saved. ${plural(left, "career page")} could not be read and ${left === 1 ? "was" : "were"} left out.` : "Saved. Every score is updated.", { action: "Find jobs", onAction: () => go("#/find") });
        loadJobs();
      } catch (ex) { toast(ex.message); }
      b.disabled = false;
    }
    if (f.id === "github-form") saveGithub(f.user.value.trim(), $("[type=submit]", f));
    if (f.id === "ai-form") { await saveSettings(f, "Saved"); renderYouKeep("f-ai"); }
    if (f.id === "linkedin-form") {
      const text = f.text.value.trim();
      saveLinkedin(text ? { link: f.link.value.trim(), text } : { link: f.link.value.trim() }, $("[type=submit]", f));
    }
    if (f.id === "mail-form") {
      const b = $("[type=submit]", f), err = $("[data-error]", f);
      b.disabled = true; err.textContent = "";
      try { await connectMail(f); await renderYouKeep("f-mail"); checkMail(); } catch (ex) { err.textContent = ex.message; b.disabled = false; }
    }
    if (f.id === "invite-form") {
      const name = f.name.value.trim();
      try { const { token } = await api("/api/people/invite", { method: "POST", json: { name } }); f.reset(); shareLinkSheet(name, token, false); renderYouKeep("f-family"); }
      catch (ex) { toast(ex.message); }
    }
    if (f.id === "account-form") {
      const data = Object.fromEntries(new FormData(f));
      try { const u = await api("/api/me", { method: "PUT", json: data }); state.user = { ...state.user, ...u }; f.password.value = ""; toast("Saved"); }
      catch (ex) { toast(ex.message); }
    }
  }, on);
  root.addEventListener("change", async e => {
    const box = e.target.closest("[data-sees-mail]"), li = box?.closest("[data-uid]");
    if (!box) return;
    try { await api(`/api/people/${li.dataset.uid}/mail`, { method: "POST", json: { allow: box.checked } }); toast(`${$("b", li).textContent} ${box.checked ? "can now read your mails" : "no longer sees your mails"}`); }
    catch (ex) { box.checked = !box.checked; toast(ex.message); }
  }, on);
  root.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.matches("[data-logout]")) {
      await offline.send();
      if (offline.waiting.length) return toast("Some changes still wait for your laptop. Sign out after they are synced.", { ms: 5000 });
      await api("/api/auth/logout", { method: "POST" }).catch(() => {}); await offline.forget(); state.user = null; state.jobs = []; state.loaded = false; go("#/"); }
    if (b.matches("[data-relink]")) {
      const li = b.closest("[data-uid]"), name = $("b", li).textContent;
      try { const { token } = await api(`/api/people/${li.dataset.uid}/link`, { method: "POST" }); shareLinkSheet(name, token, true); } catch (ex) { toast(ex.message); }
    }
    if (b.matches("[data-remove-person]")) {
      const li = b.closest("[data-uid]"), name = $("b", li).textContent;
      if (!confirm(`Remove ${name}? They are signed out and cannot send jobs any more. The jobs they sent stay.`)) return;
      try { await api(`/api/people/${li.dataset.uid}`, { method: "DELETE" }); li.remove(); toast(`${name} removed`); } catch (ex) { toast(ex.message); }
    }
    if (b.matches("[data-push-test]")) api("/api/push/test", { method: "POST" }).then(() => toast("Sent. It should arrive in a few seconds.")).catch(ex => toast(ex.message));
    if (b.matches("[data-check-mail]")) checkMail();
    if (b.matches("[data-github-refresh]")) saveGithub(null, b);
    if (b.matches("[data-portfolio-refresh]")) {
      b.disabled = true; b.classList.add("busy"); setLive("Reading GitHub");
      try {
        const p = await api("/api/portfolio/refresh", { method: "POST" });
        loadJobs();
        await renderMe(p);
        toast(`Read ${plural(p.github.repos.length, "GitHub project")} again.`);
      } catch (ex) { toast(ex.message, { ms: 6000 }); b.disabled = false; b.classList.remove("busy"); }
      setLive("");
    }
    if (b.matches("[data-copy-share]")) { try { await navigator.clipboard.writeText(b.dataset.copyShare); toast("Address copied"); } catch { toast("Select the address and copy it."); } }
  }, on);
  root.addEventListener("change", async e => {
    if (e.target.matches("[data-push]")) {
      const on = e.target.checked;
      try { on ? await enablePush() : await disablePush(); renderYouKeep("f-push"); }
      catch (ex) { e.target.checked = !on; toast(ex.message, { ms: 6000 }); }
    }
    if (e.target.matches("[data-push-kind]")) {
      const off = $$("[data-push-kind]").filter(x => !x.checked).map(x => x.dataset.pushKind);
      try { await api("/api/me", { method: "PUT", json: { pushOff: off } }); toast("Saved"); } catch (ex) { e.target.checked = !e.target.checked; toast(ex.message); }
    }
    if (e.target.matches("[data-linkedin-file]") && e.target.files[0]) {
      const fd = new FormData(); fd.append("file", e.target.files[0]); e.target.value = "";
      saveLinkedin(fd);
    }
    if (e.target.matches("[data-import]")) {
      const fd = new FormData(); fd.append("file", e.target.files[0]); e.target.value = "";
      try { const r = await api("/api/import/json", { method: "POST", body: fd }); toast(`Added ${r.added}, updated ${r.updated}`); loadJobs(); } catch (ex) { toast(ex.message); }
    }
  }, on);
}

// Paint the screen you are on again after a save, with the same part open.
async function renderYouKeep(openId) {
  if (state.screen === "me") return renderMe();
  await renderYou(parseRoute().id ? openId.replace(/^f-/, "") : "", true);
}

async function checkMail() {
  const done = () => loadInbox().catch(() => {});
  const s = $("#mail-state");
  if (s) s.textContent = "Checking your mail";
  try {
    const r = await api("/api/mail/check", { method: "POST" });
    toast(r.ok ? (r.added || r.applied || r.replies ? `Mail: ${plural(r.added, "new job")}, ${plural(r.applied, "application")}, ${plural(r.replies, "reply", "replies")}` : "Mail checked. Nothing new.") : r.message, { ms: 5000 });
    loadJobs();
  } catch (ex) { toast(ex.message); }
  await done();
  if (state.screen === "you") renderYouKeep("f-mail");
}

// Notifications

const b64ToBytes = s => Uint8Array.from(atob((s + "=".repeat((4 - s.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

async function enablePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("Add Sift to your Home Screen first, then turn this on there.");
  if (!state.status?.vapidKey) throw new Error("The server cannot send notifications yet.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Notifications are blocked. Allow them for Sift in your phone's settings.");
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(state.status.vapidKey) });
  await api("/api/push/subscribe", { method: "POST", json: sub.toJSON() });
  toast("Notifications are on");
}

async function disablePush() {
  const reg = await navigator.serviceWorker?.ready;
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api("/api/push/subscribe", { method: "DELETE", json: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
  toast("Notifications are off");
}

// Sign in, first start, invitations

function gate(html) {
  state.ctl.abort(); state.ctl = new AbortController();
  $("#root").innerHTML = `<main class="gate"><div class="gate-card">${html}</div></main>`;
}
const brandBig = `<span class="brand" style="font-size:22px">${BRAND_MARK}Sift</span>`;

function renderSetup() {
  gate(`${brandBig}
    <div><h1 class="title-xl">Your job search, in one place</h1>
      <p class="muted" style="margin-top:8px">Save jobs from any link, see how well each one fits, write letters, and let your family send you jobs they find.</p></div>
    <form class="form" id="setup-form">
      <label class="field-label">Your name<input class="field" name="name" autocomplete="name" required></label>
      <label class="field-label">Password<input class="field" type="password" name="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters"></label>
      <p class="error" data-error role="alert"></p>
      <button class="btn btn-primary btn-lg" type="submit">Start</button></form>`);
  authForm("#setup-form", "/api/auth/setup");
}

// Connecting a mailbox: the address says who runs it, one button opens the page where the app password is made, and the
// last one takes the password you copied and tries it at once. The normal password is never asked for.

const MAIL_HOW = [
  [/@(gmail|googlemail)\./i, "Google", "https://myaccount.google.com/apppasswords",
    "Google asks you to sign in. Type <b>Sift</b> as the name, tap <b>Create</b> and copy the 16 letters.",
    "If Google says the setting is not available, first turn on <a class=\"link\" href=\"https://myaccount.google.com/signinoptions/twosv\" target=\"_blank\" rel=\"noopener\">2-Step Verification</a>, then come back here."],
  [/@(icloud|me|mac)\.com$/i, "Apple", "https://account.apple.com/account/manage",
    "Sign in, open <b>App-Specific Passwords</b>, tap the plus, type <b>Sift</b> as the name and copy the password.", ""],
];
function mailFields(address) {
  const how = MAIL_HOW.find(h => h[0].test(address)), ms = /@(outlook|hotmail|live|msn)\./i.test(address);
  const other = !how && !ms && /@[^@\s]+\.\w{2,}$/.test(address);
  return `<label class="field-label">Your email address<input class="field" type="email" name="address" value="${esc(address)}" autocomplete="email" inputmode="email" autocapitalize="off" placeholder="you@gmail.com" required></label>
    ${ms ? `<p class="callout small">Microsoft does not let Sift read Outlook and Hotmail. Use a Gmail or iCloud address if you apply with one, or go on without: you can still mark answers by hand.</p>` : ""}
    ${how ? `<ol class="w-how"><li><a class="btn btn-secondary btn-sm" href="${how[2]}" target="_blank" rel="noopener">${icon("open")}Open ${how[1]}</a><p>${how[3]}</p></li>
      <li>Come back to Sift and tap <b>Paste and connect</b>.</li></ol>${how[4] ? `<p class="hint">${how[4]}</p>` : ""}` : ""}
    ${other ? `<label class="field-label">IMAP server of your provider<input class="field" name="host" placeholder="imap.example.com" autocapitalize="off" spellcheck="false"></label>` : ""}
    ${how || other ? `<label class="field-label" data-mail-pw hidden>App password<input class="field" type="password" name="password" autocomplete="off" placeholder="Press and hold, then Paste"></label>` : ""}`;
}
function bindMailFields(f) {
  const box = $("[data-mail-fields]", f);
  if (!box) return;
  const kind = a => MAIL_HOW.findIndex(h => h[0].test(a)) + (/@(outlook|hotmail|live|msn)\./i.test(a) ? 10 : 0) + (/@[^@\s]+\.\w{2,}$/.test(a) ? 100 : 0);
  let was = kind(f.address.value.trim());
  // The steps appear as soon as the address says whose they are, without taking the keyboard away.
  box.addEventListener("input", e => {
    if (e.target.name !== "address" || kind(e.target.value.trim()) === was) return;
    was = kind(e.target.value.trim());
    const t = document.createElement("div");
    t.innerHTML = mailFields(e.target.value.trim());
    while (box.children.length > 1) box.lastElementChild.remove();
    box.append(...[...t.children].slice(1));
  });
}
async function connectMail(f) {
  const pw = f.password;
  if (!pw) throw new Error(/@(outlook|hotmail|live|msn)\./i.test(f.address.value) ? "Outlook and Hotmail cannot be connected." : "Enter your whole email address first.");
  if (!pw.value) {
    let t = "";
    try { t = (await navigator.clipboard.readText()).trim(); } catch { /* not allowed: paste it by hand */ }
    if (/^[a-z]{4}([ -]?[a-z]{4}){3}$/i.test(t)) pw.value = t;
    else {
      $("[data-mail-pw]", f).hidden = false;
      throw new Error("There is no app password in what you copied last. Copy it again, or paste it into the field.");
    }
  }
  try { await api("/api/mail/connect", { method: "POST", json: { address: f.address.value.trim(), password: pw.value, host: f.host?.value || "" } }); }
  catch (ex) { pw.value = ""; $("[data-mail-pw]", f).hidden = false; throw ex; }
  toast("Your email is connected");
  await loadStatus();
}

// The guided setup of a new account: one question per screen, with the way there on top. Each step is saved at once, so
// it goes on where you left, also after moving from the browser to the icon on the Home Screen.

const WELCOME = [["password", "Password"], ["app", "App"], ["jobs", "Job"], ["places", "Place"], ["cv", "CV"], ["mail", "Email"], ["alerts", "Alerts"]];
// On a computer there is no app to add, and in the app that step is done.
const welcomeSteps = () => WELCOME.filter(([k]) => k !== "app" || (isPhone() && !standalone()));

function renderWelcome(step = state.status.welcome) {
  const steps = welcomeSteps(), all = WELCOME.map(s => s[0]);
  if (step === "password" && state.user.hasPassword && state.status.welcome === "password") step = "app";
  if (!steps.some(s => s[0] === step)) step = all.slice(all.indexOf(step) + 1).find(k => steps.some(s => s[0] === k));
  const at = steps.findIndex(s => s[0] === step), reached = Math.max(at, steps.findIndex(s => s[0] === state.status.welcome));
  const p = state.status.profile || {}, cv = state.status.cv, name = esc((state.user.name || "").split(" ")[0]);
  const next = steps[at + 1]?.[0] || "done", last = next === "done";
  const buttons = (label, skip = "") => `<p class="error" data-error role="alert"></p><button class="btn btn-primary btn-lg" type="submit">${label}</button>
    ${skip ? `<button class="btn btn-quiet" type="button" data-w-skip>${skip}</button>` : ""}`;
  const body = {
    password: () => `<div><h1 class="title-xl">Hello ${name}</h1><p class="muted">Sift looks for jobs, tells you how well each one fits and keeps track of where you applied. Setting it up takes about three minutes.</p></div>
      <input type="text" name="name" value="${esc(state.user.name)}" autocomplete="username" hidden>
      <label class="field-label">Choose a password<input class="field" type="password" name="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters"></label>
      <label class="check"><input type="checkbox" data-w-show><span>Show password</span></label>
      <p class="hint">Your name for signing in is <b>${esc(state.user.name)}</b>. Longer is safer: three words that do not belong together are easy to remember and hard to guess.</p>${buttons("Next")}`,
    app: () => `<div><h1 class="title-xl">Put Sift on your phone</h1><p class="muted">It then opens like any other app and can tell you about new jobs.</p></div>
      <ol class="w-how">${isIOS() ? `<li>Tap <b>Share</b> ${icon("share")} in Safari. On newer iPhones it is behind the three dots.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>`
        : `<li>Open the menu of your browser, the three dots.</li><li>Tap <b>Add to Home screen</b> or <b>Install app</b>.</li>`}
        <li>Open Sift from the <b>new icon</b> and sign in as <b>${esc(state.user.name)}</b> with your password. You go on from here.</li></ol>${buttons("Go on in the browser instead")}`,
    jobs: () => `<div><h1 class="title-xl">What job are you looking for?</h1><p class="muted">Up to four job titles, separated by commas. Use the words an employer would write.</p></div>
      <label class="field-label">Job titles<input class="field" name="roles" value="${esc((p.roles || []).join(", "))}" placeholder="Marketing Manager, Event Manager" autocapitalize="words" required></label>
      <fieldset class="checks-row"><legend>Level, one or more</legend>${LEVEL_NAMES.map(([k, l]) => `<label class="check"><input type="checkbox" name="levels" value="${k}" ${p.levels?.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</fieldset>
      <label class="field-label">Years of work experience<input class="field num" name="years" type="number" min="0" max="40" inputmode="numeric" value="${p.years || 0}"></label>${buttons("Next")}`,
    places: () => `<div><h1 class="title-xl">Where?</h1><p class="muted">Jobs close to home, in a language you speak, come first.</p></div>
      <div class="grid-2"><label class="field-label">Where to look<input class="field" name="where" value="${esc(p.where?.[0] || "")}" placeholder="Luxembourg" required></label>
        <label class="field-label">Second place, if you like<input class="field" name="where" value="${esc(p.where?.[1] || "")}" placeholder="Trier"></label></div>
      <label class="field-label">Where you live<input class="field" name="home" value="${esc(state.status.home || "")}" placeholder="Town, or street and town" autocomplete="street-address"></label>
      <label class="field-label">Languages you speak<input class="field" name="languages" value="${esc(state.status.languages || "")}"></label>
      <label class="field-label">Home office<select class="field" name="setup">${[["", "No preference"], ["Hybrid", "Hybrid"], ["Remote", "Remote"], ["On site", "On site"]].map(([v, l]) => `<option value="${v}" ${(p.setup || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>${buttons("Next")}`,
    cv: () => `<div><h1 class="title-xl">Your CV</h1><p class="muted">With it, Sift compares every job with what you can do, and letters use your real experience.</p></div>
      ${cv ? `<p class="w-done">${icon("check")}<span>${esc(cv.filename)}</span></p>` : ""}
      <label class="btn btn-secondary btn-lg w-file">${cv ? "Choose another file" : "Choose a file"}<input type="file" accept=".pdf,.docx,.tex,.zip,.txt,.md" class="sr" data-w-cv></label>
      <p class="hint">PDF or Word. It is stored on the computer that Sift runs on, not at a job site.</p>
      ${cv ? buttons(last ? "Start looking" : "Next") : `<p class="error" data-error role="alert"></p><button class="btn btn-quiet" type="button" data-w-skip>Later</button>`}`,
    mail: () => state.status.mail?.ready
      ? `<div><h1 class="title-xl">Your email</h1></div><p class="w-done">${icon("check")}<span>${esc(state.status.mail.address)} is connected</span></p>${buttons("Next")}`
      : `<div><h1 class="title-xl">Connect your email</h1><p class="muted">When a company answers, Sift shows it on the job and tells you. It only reads: it never sends, changes or deletes a mail.</p></div>
      <div class="stack" data-mail-fields>${mailFields("")}</div>${buttons("Paste and connect", "Later")}`,
    alerts: () => `<div><h1 class="title-xl">Hear about new jobs</h1><p class="muted">One message when a new job fits you or a company answers. You can switch each kind off in Settings.</p></div>
      ${"PushManager" in window ? buttons("Turn on and start looking", "Not now, start looking")
        : `<p class="callout small">${isIOS() ? "This works once Sift is on your Home Screen. You can turn it on there later, under Settings." : "This browser cannot show notifications."}</p>${buttons("Start looking")}`}`,
  }[step];
  gate(`<nav aria-label="Setup"><ol class="crumbs">${steps.map(([k, l], i) => `<li>${i <= reached && i !== at
      ? `<button type="button" data-w-to="${k}">${i < reached ? icon("check") : ""}${l}</button>` : `<span ${i === at ? 'aria-current="step"' : ""}>${l}</span>`}</li>`).join("")}</ol></nav>
    <form class="form w-form" id="welcome" data-step="${step}">${body()}</form>`);
  const f = $("#welcome"), err = $("[data-error]", f);
  // A step you went back to does not send you back when you leave: what was reached stays reached.
  const move = async json => {
    const to = steps.findIndex(s => s[0] === next), keep = !last && to < reached ? steps[reached][0] : next;
    state.status = await api("/api/settings", { method: "PUT", json: { ...json, welcome: keep } });
    if (!last) return renderWelcome(next);
    celebrate($(".btn-primary", f));
    history.replaceState(null, "", "#/find");
    await route();
  };
  const run = async work => {
    const b = $$("button", f); b.forEach(x => { x.disabled = true; });
    try { await work(); } catch (ex) { err.textContent = ex.message; b.forEach(x => { x.disabled = false; }); }
  };
  $$("[data-w-to]").forEach(b => b.addEventListener("click", () => renderWelcome(b.dataset.wTo)));
  $("[data-w-skip]", f)?.addEventListener("click", () => run(() => move({})));
  bindMailFields(f);
  $("[data-w-show]", f)?.addEventListener("change", e => { f.password.type = e.target.checked ? "text" : "password"; });
  $("[data-w-cv]", f)?.addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    run(async () => {
      err.textContent = ""; $(".w-file", f).firstChild.textContent = "Reading your CV";
      const fd = new FormData(); fd.append("file", file);
      try { await api("/api/cv", { method: "POST", body: fd }); } catch (ex) { $(".w-file", f).firstChild.textContent = "Choose a file"; throw ex; }
      await loadStatus();
      renderWelcome("cv");
    });
  });
  f.addEventListener("submit", e => {
    e.preventDefault();
    const d = new FormData(f);
    err.textContent = "";
    run(async () => {
      if (step === "password") {
        state.user = { ...state.user, ...await api("/api/me", { method: "PUT", json: { password: d.get("password") } }) };
        return move({});
      }
      if (step === "jobs") {
        if (!d.getAll("levels").length) throw new Error("Choose at least one level.");
        return move({ profile: { ...p, roles: d.get("roles"), levels: d.getAll("levels"), years: d.get("years") } });
      }
      if (step === "places") return move({ home: d.get("home"), languages: d.get("languages"),
        profile: { ...p, where: d.getAll("where").map(w => w.replace(/,.*/, "").trim()).filter(Boolean), setup: d.get("setup") } });
      if (step === "mail" && !state.status.mail?.ready) await connectMail(f);
      if (step === "alerts" && "PushManager" in window) await enablePush();
      return move({});
    });
  });
}

function renderLogin() {
  gate(`${brandBig}<div><h1 class="title-xl">Welcome back</h1></div>
    <form class="form" id="login-form">
      <label class="field-label">Name<input class="field" name="name" autocomplete="username" required></label>
      <label class="field-label">Password<input class="field" type="password" name="password" autocomplete="current-password" required></label>
      <p class="error" data-error role="alert"></p>
      <button class="btn btn-primary btn-lg" type="submit">Sign in</button></form>
    <p class="hint">Forgot your password? On your computer, open Sift from its icon: it signs you in, and you can set a new password under Settings. Family members: ask for a new sign in link.</p>`);
  authForm("#login-form", "/api/auth/login");
}

function authForm(sel, path) {
  $(sel).addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target, b = $("[type=submit]", f);
    b.disabled = true;
    try { const { user } = await api(path, { method: "POST", json: Object.fromEntries(new FormData(f)) }); await signedIn(user); }
    catch (ex) {
      if (ex.status === 409 && path.endsWith("/setup")) {  // the account exists already: sign in instead
        state.needsSetup = false; renderLogin();
        $("#login-form [data-error]").textContent = "Your account exists already. Sign in with it.";
        return;
      }
      $("[data-error]", f).textContent = ex.message; b.disabled = false;
    }
  });
}

async function renderJoin(token, auto = false) {
  gate(`<div class="skeleton" style="height:240px"></div>`);
  let info;
  try { info = await api(`/api/auth/invite/${encodeURIComponent(token)}`); }
  catch (ex) {
    if (auto) { history.replaceState(null, "", "#/"); return route(); }
    gate(`${brandBig}<h1 class="title-lg">This link no longer works</h1><p class="muted">${esc(ex.message)}</p><a class="btn btn-secondary" href="#/">Open Sift</a>`); return;
  }
  if (auto && info.existing) {
    try { const { user } = await api("/api/auth/join", { method: "POST", json: { token } }); history.replaceState(null, "", "#/"); return signedIn(user); }
    catch { history.replaceState(null, "", "#/"); return route(); }
  }
  gate(`${brandBig}
    <div><h1 class="title-xl">Hello ${esc(info.name)}</h1>
      <p class="muted" style="margin-top:8px">${info.existing ? "Tap below to sign in on this device." : `${esc(info.for)} invited you to help with the job search. When you find a job, send it here. You see right away how well it fits.`}</p></div>
    <form class="form" id="join-form">
      ${info.existing ? "" : `<label class="field-label">Your name<input class="field" name="name" value="${esc(info.name)}" required></label>`}
      <p class="error" data-error role="alert"></p>
      <button class="btn btn-primary btn-lg" type="submit">${info.existing ? "Sign in" : "Join"}</button></form>`);
  $("#join-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const { user } = await api("/api/auth/join", { method: "POST", json: { token, name: e.target.name?.value } });
      history.replaceState(null, "", "#/");
      await signedIn(user);
      if (isIOS() && !standalone() && !state.status?.welcome) toast("Tip: tap Share, then Add to Home Screen", { ms: 6000 });
    } catch (ex) { $("[data-error]", e.target).textContent = ex.message; }
  });
}

async function signedIn(user) {
  if (store.get("sift-user") !== String(user.id)) await offline.forget();
  store.set("sift-user", String(user.id));
  state.user = user; state.loaded = false; state.painted = false;
  offline.send();
  api("/api/auth/state").catch(() => {});  // kept, so Sift knows you when it opens without the laptop
  await loadStatus().catch(() => {});
  if (location.hash.startsWith("#/join")) history.replaceState(null, "", "#/");
  route();
  loadJobs().catch(ex => toast(ex.message));
  loadInbox().then(() => { if (parseRoute().name === "jobs") renderList(); }).catch(() => {});
}

// Start

async function start() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  // Shared from another app (Android share target) or opened as /?text=...: start adding right away.
  const q = new URLSearchParams(location.search);
  const shared = [q.get("title"), q.get("text"), q.get("url")].filter(Boolean).join("\n");
  if (shared) history.replaceState(null, "", "/#/add");
  try {
    const s = await api("/api/auth/state");
    state.user = s.user; state.needsSetup = s.needsSetup;
  } catch { gate(`${brandBig}<p class="muted">Sift is not reachable. Check your connection and reload.</p>`); return; }
  if (!state.user) return route();
  store.set("sift-user", String(state.user.id));
  paintSync();
  offline.send();
  const status = loadStatus().catch(() => {});
  await route();
  loadJobs().catch(ex => toast(ex.message));
  loadInbox().then(() => { if (parseRoute().name === "jobs") renderList(); }).catch(() => {});
  status.then(() => {
    if (isOwner() && state.status?.welcome) return route();
    if (parseRoute().name !== "jobs") return;
    if (isOwner() && !state.status?.cv) return renderJobs();
    const line = $("#summary");
    if (line && state.loaded) line.innerHTML = summaryLine();
  });
  if (shared) openAdd(shared);
}

// Jobs that arrive by mail or from helpers show up when you come back to the app.
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !state.user) return;
  offline.send();
  loadJobs().catch(() => {});
  loadInbox().then(() => { if (parseRoute().name === "jobs") renderList(); }).catch(() => {});
  if (parseRoute().name === "job" && !parseRoute().sub && state.job) reloadJob().catch(() => {});
});

start();
