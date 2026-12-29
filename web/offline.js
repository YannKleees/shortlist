// Sift without its server: the phone keeps a copy of what it loaded, remembers what you change, and sends the changes
// when the laptop is back. One list of changes per device, sent in the order you made them.

import { addDays, todayISO } from "./logic.js";

const JOB = /^\/api\/jobs\/([^/]+)$/, JOB_LINE = /^\/api\/jobs\/([^/]+)\/(events|notes)$/, FIND = /^\/api\/finds\/([^/]+)\/(skip|save)$/;
const NO_COPY = /^\/api\/(health|export|auth\/invite|auth\/join|cv\/file|letters\/[^/]+\/download)/;
const id = m => decodeURIComponent(m[1]);

// What can wait: changes that make sense on their own. Searching, letters and mail need the server.
export const canWait = (method, path) =>
  (method === "PATCH" && JOB.test(path)) || (method === "DELETE" && JOB.test(path)) ||
  (method === "POST" && (JOB_LINE.test(path) || FIND.test(path) || path === "/api/jobs/add"));
export const canCopy = path => !NO_COPY.test(path);

// The day you applied is the day you tapped the button, not the day the laptop heard about it.
export function dated(op, job, today = todayISO()) {
  if (op.method !== "PATCH" || op.json?.status !== "Applied") return op;
  const appliedOn = op.json.appliedOn || job?.appliedOn || today;
  return { ...op, json: { ...op.json, appliedOn, followUp: op.json.followUp || job?.followUp || addDays(appliedOn, 10) } };
}

// Data from the server with the changes it does not know yet on top.
export function overlay(path, data, ops) {
  for (const op of ops) {
    const job = JOB.exec(op.path), line = JOB_LINE.exec(op.path), find = FIND.exec(op.path);
    if (path === "/api/jobs" && job) {
      data = op.method === "DELETE" ? data.filter(j => j.id !== id(job)) : data.map(j => j.id === id(job) ? { ...j, ...op.json } : j);
    } else if (job && op.method === "PATCH" && path === op.path) {
      data = { ...data, ...op.json };
    } else if (line && path === `/api/jobs/${line[1]}`) {
      const e = { id: `waiting-${op.id}`, date: op.json.date || op.day, kind: op.json.kind || "Note", text: op.json.text || "" };
      data = { ...data, events: [e, ...(data.events || [])] };
    } else if (find && path === "/api/finds" && !op.json?.undo && !ops.some(o => o.path === op.path && o.json?.undo)) {
      data = { ...data, items: data.items.filter(f => f.id !== id(find)) };
    }
  }
  return data;
}

// Undo takes back the skip that is still waiting, so neither of them has to be sent.
export function add(ops, op) {
  if (op.json?.undo && ops.some(o => o.path === op.path)) return ops.filter(o => o.path !== op.path);
  return [...ops, op];
}

// What the screen gets in place of the server's answer.
export function answer(op, job) {
  if (op.method === "DELETE") return { deleted: id(JOB.exec(op.path)), waiting: true };
  if (op.method === "PATCH") return { ...(job || {}), id: id(JOB.exec(op.path)), ...op.json, waiting: true };
  if (op.path === "/api/jobs/add") return { results: [], waiting: true };
  return { id: `waiting-${op.id}`, gone: [], waiting: true };
}

const read = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const COPY = "sift-copy";  // the service worker leaves this cache alone

export class Offline {
  constructor(onChange = () => {}) {
    this.onChange = onChange;
    this.away = false;
    this.copyAt = 0;
    this.sending = null;
  }

  get waiting() { return read("sift-waiting"); }

  setAway(away) {
    if (this.away === away) return;
    this.away = away;
    this.onChange(away ? "away" : "back");
  }

  // A request that fails fast when the laptop sleeps. Tailscale answers 502 when it is on but Sift is not running.
  async reach(path, init, ms) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
    try {
      const r = await fetch(path, { ...init, signal: stop.signal });
      if ([502, 503, 504].includes(r.status) && !(r.headers.get("Content-Type") || "").includes("json")) throw new Error("gateway");
      const data = await r.json().catch(() => ({}));
      if (stop.signal.aborted) throw new Error("slow");
      this.setAway(false);
      return { r, data };
    } catch {
      this.setAway(true);
      throw Object.assign(new Error("Sift is offline. This works again when your laptop is on."), { offline: true });
    } finally { clearTimeout(timer); }
  }

  async keep(path, data) {
    try { await (await caches.open(COPY)).put(path, new Response(JSON.stringify({ at: Date.now(), data }))); } catch { /* no room, or a private window */ }
  }

  async copy(path) {
    try {
      const c = await (await (await caches.open(COPY)).match(path))?.json();
      if (!c) return null;
      const later = read("sift-sent").filter(o => o.at > c.at);  // sent after this copy was made
      return { at: c.at, data: overlay(path, c.data, [...later, ...this.waiting]) };
    } catch { return null; }
  }

  async get(path, init) {
    const kept = canCopy(path) ? await this.copy(path) : null;
    try {
      const { r, data } = await this.reach(path, init, kept ? (this.away ? 3000 : 8000) : 45000);
      if (!r.ok) return { r, data };
      if (canCopy(path) && !(path === "/api/auth/state" && !data.user)) await this.keep(path, data);
      return { r, data: overlay(path, data, this.waiting) };
    } catch (ex) {
      if (!kept) throw ex;
      this.copyAt = kept.at;
      this.onChange("copy");
      return { r: { ok: true, status: 200 }, data: kept.data };
    }
  }

  async change(path, method, json) {
    const op = { id: crypto.randomUUID(), at: Date.now(), day: todayISO(), method, path, json };
    if (this.waiting.length) await this.send();  // earlier changes first
    if (!this.waiting.length) {
      try {
        const res = await this.reach(path, this.init(op), path === "/api/jobs/add" ? 60000 : 12000);
        if (res.r.ok) this.sent(op);
        return res;
      } catch { /* it waits */ }
    }
    const job = JOB.test(path) ? (await this.copy(path))?.data || (await this.copy("/api/jobs"))?.data.find(j => j.id === id(JOB.exec(path))) : null;
    const late = dated(op, job);
    write("sift-waiting", add(this.waiting, late));
    this.onChange("waiting");
    return { r: { ok: true, status: 200 }, data: answer(late, job) };
  }

  // Take back a change that is still waiting. True when there was one.
  cancel(path) {
    const left = this.waiting.filter(o => o.path !== path), had = left.length < this.waiting.length;
    if (had) { write("sift-waiting", left); this.onChange("waiting"); }
    return had;
  }

  init(op) {
    return { method: op.method, headers: { "Content-Type": "application/json", "X-Sift-Op": op.id }, ...(op.json === undefined ? {} : { body: JSON.stringify(op.json) }) };
  }

  sent(op) { write("sift-sent", [...read("sift-sent"), { ...op, at: Date.now() }].slice(-50)); }

  // Send what waits, oldest first. Returns how many arrived and what the server refused.
  send() {
    this.sending ||= this.#send().finally(() => { this.sending = null; });
    return this.sending;
  }

  async #send() {
    const out = { sent: 0, refused: [] };
    while (this.waiting.length) {
      const op = this.waiting[0];
      let res;
      try { res = await this.reach(op.path, this.init(op), op.path === "/api/jobs/add" ? 60000 : 12000); } catch { break; }
      if (res.r.status === 401) break;  // signed out: they go once you are in again
      write("sift-waiting", this.waiting.filter(o => o.id !== op.id));
      if (res.r.ok) { this.sent(op); out.sent++; } else out.refused.push(res.data.detail || `Error ${res.r.status}`);
    }
    if (out.sent || out.refused.length) this.onChange("sent", out);
    return out;
  }

  // The copy belongs to one person: somebody else on this device starts empty.
  async forget() {
    localStorage.removeItem("sift-waiting"); localStorage.removeItem("sift-sent"); localStorage.removeItem("sift-kept");
    try { await caches.delete(COPY); } catch { /* nothing kept */ }
  }

  // Every open job in full, so it opens on the phone without the laptop. Only what changed since last time.
  async keepJobs(jobs) {
    const known = Object.fromEntries(read("sift-kept"));
    for (const j of jobs) {
      if (this.away) return;
      if (known[j.id] === j.updatedAt) continue;
      const path = `/api/jobs/${encodeURIComponent(j.id)}`;
      try {
        const { r, data } = await this.reach(path, {}, 12000);
        if (!r.ok) continue;
        await this.keep(path, data);
        known[j.id] = j.updatedAt;
        write("sift-kept", Object.entries(known).slice(-400));
      } catch { return; }
    }
  }
}
