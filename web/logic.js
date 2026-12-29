// Pure functions for Sift. No DOM access, so they run in the browser and in Node tests.

export const STATUSES = ["To apply", "Applied", "Waiting", "Interview", "Accepted", "Rejected", "Not interested"];
export const FITS = ["Top pick", "Good", "Maybe", "Stretch"];
export const WORK_SETUPS = ["Hybrid", "Remote", "On site", "Unknown"];
export const TYPES = ["Internship", "Working student", "Job", "Programme"];

export const GROUPS = {
  active: ["To apply"],
  progress: ["Applied", "Waiting", "Interview"],
  done: ["Accepted", "Rejected", "Not interested"],
};

const TEXT_FIELDS = ["company", "role", "location", "source", "pros", "cons", "nextStep", "notes"];
const DATE_FIELDS = ["deadline", "appliedOn", "followUp"];
const FIT_RANK = Object.fromEntries(FITS.map((f, i) => [f, i]));

// The day on your own clock: in UTC it would still be yesterday just after midnight.
export const todayISO = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

export function addDays(iso, n) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function slug(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 48) || "job";
}

const keyOf = j => `${(j.company || "").trim().toLowerCase()}|${(j.role || "").trim().toLowerCase()}`;
const str = v => (v == null ? "" : String(v).trim());
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

export function normalizeJob(raw, now = new Date().toISOString()) {
  if (!raw || typeof raw !== "object") return null;
  const company = str(raw.company);
  if (!company) return null;

  const job = { company };
  for (const f of TEXT_FIELDS) if (f !== "company") job[f] = str(raw[f]);
  for (const f of DATE_FIELDS) job[f] = isDate(str(raw[f])) ? str(raw[f]) : "";

  const link = str(raw.link ?? raw.applyLink);
  job.link = /^https?:\/\/\S+$/i.test(link) ? link : "";

  const score = raw.score === "" || raw.score == null ? NaN : Number(raw.score);
  job.score = Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : null;

  job.status = pick(str(raw.status), STATUSES, "To apply");
  job.fit = pick(str(raw.fit), FITS, "");
  job.workSetup = pick(str(raw.workSetup ?? raw.remote).replace(/^Fully remote$/, "Remote"), WORK_SETUPS, "Unknown");
  job.type = pick(str(raw.type), TYPES, "");
  job.addedBy = pick(str(raw.addedBy), ["you", "pipeline"], "you");

  job.createdAt = str(raw.createdAt) || now;
  job.updatedAt = str(raw.updatedAt) || now;
  job.id = str(raw.id) || `${slug(company + " " + job.role)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return job;
}

export function parseImport(text, now) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON. Export it again from Sift or check the format in the README.");
  }
  const rows = Array.isArray(data) ? data : Array.isArray(data?.jobs) ? data.jobs : null;
  if (!rows) throw new Error("The file should contain a list of jobs, or an object with a jobs list.");
  const jobs = rows.map(r => normalizeJob(r, now)).filter(Boolean);
  return { jobs, skipped: rows.length - jobs.length };
}

// Incoming jobs update existing ones (matched by id, then by company and role).
// Empty incoming fields never erase existing values.
export function mergeJobs(existing, incoming) {
  const jobs = existing.map(j => ({ ...j }));
  let added = 0, updated = 0;
  for (const inc of incoming) {
    const i = jobs.findIndex(j => j.id === inc.id || keyOf(j) === keyOf(inc));
    if (i === -1) { jobs.push({ ...inc }); added++; continue; }
    const merged = { ...jobs[i] };
    for (const [k, v] of Object.entries(inc)) {
      if (k === "id" || k === "createdAt") continue;
      if (v !== "" && v != null) merged[k] = v;
    }
    jobs[i] = merged;
    updated++;
  }
  return { jobs, added, updated };
}

export function setStatus(job, status, today = todayISO()) {
  const next = { ...job, status, updatedAt: new Date().toISOString() };
  if (status === "Applied") {
    next.appliedOn = job.appliedOn || today;
    next.followUp = job.followUp || addDays(next.appliedOn, 10);
  }
  return next;
}

export const RELATIONS = ["Recruiter", "Hiring manager", "Employee", "Alumni", "Friend", "Referral", "Other"];

// Due when you applied, nobody has replied yet and the follow up date has passed.
export const isFollowUpDue = (job, today = todayISO()) =>
  ["Applied", "Waiting"].includes(job.status) && !job.repliedOn && isDate(job.followUp || "") && job.followUp <= today;

export const isWaiting = job => !!job.cvSent && !job.repliedOn && GROUPS.progress.includes(job.status);

export function filterJobs(jobs, { group = "active", query = "", hybridOnly = false } = {}) {
  const statuses = GROUPS[group] || GROUPS.active;
  const q = query.trim().toLowerCase();
  return jobs.filter(j =>
    statuses.includes(j.status) &&
    (!hybridOnly || j.workSetup === "Hybrid") &&
    (!q || `${j.company} ${j.role} ${j.location} ${j.summary || ""}`.toLowerCase().includes(q)));
}

// A deadline in the next three days, on a job you have not applied to yet.
const closesSoon = (job, today) => job.status === "To apply" && isDate(job.deadline || "") && job.deadline >= today && job.deadline <= addDays(today, 3);

export function sortJobs(jobs, today = todayISO()) {
  const urgent = j => (isFollowUpDue(j, today) || closesSoon(j, today) ? 0 : 1);
  const fit = j => FIT_RANK[j.fit] ?? FITS.length;
  const score = j => (typeof j.score === "number" ? j.score : -1);
  const due = j => j.deadline || "9999-12-31";
  return [...jobs].sort((a, b) =>
    urgent(a) - urgent(b) || fit(a) - fit(b) || score(b) - score(a) || due(a).localeCompare(due(b)) || String(a.id).localeCompare(String(b.id)));
}

// Applications: the follow ups that are due first, then the newest one. Without a date they go last.
export const sortApplied = (jobs, today = todayISO()) => [...jobs].sort((a, b) =>
  isFollowUpDue(b, today) - isFollowUpDue(a, today) || (b.appliedOn || "").localeCompare(a.appliedOn || "") || String(a.id).localeCompare(String(b.id)));

const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00Z") - new Date(a + "T12:00:00Z")) / 864e5);

// One month of applications, weeks starting on Monday: { lead: empty cells before the 1st, days: [{ date, jobs }] }.
export function appliedMonth(jobs, ym) {
  const [y, m] = ym.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = Array.from({ length: n }, (_, i) => {
    const date = `${ym}-${String(i + 1).padStart(2, "0")}`;
    return { date, jobs: jobs.filter(j => j.appliedOn === date) };
  });
  return { lead, days };
}

export function summarize(jobs, today = todayISO()) {
  return {
    toApply: jobs.filter(j => j.status === "To apply").length,
    applied: jobs.filter(j => j.cvSent).length,
    waiting: jobs.filter(isWaiting).length,
    due: jobs.filter(j => isFollowUpDue(j, today)).length,
  };
}

// Jobs whose company, role or place starts a word with the query, best fit first. For the search combo box.
export function searchJobs(jobs, query, limit = 6) {
  const q = query.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!q) return [];
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const rank = j => {
    const company = norm(j.company), role = norm(j.role), place = norm(j.location);
    if (company.startsWith(q)) return 0;
    if (role.startsWith(q) || company.includes(` ${q}`)) return 1;
    if (role.includes(` ${q}`) || place.startsWith(q)) return 2;
    if (`${company} ${role} ${place}`.includes(q)) return 3;
    return 9;
  };
  return jobs.map(j => [rank(j), j]).filter(([r]) => r < 9)
    .sort((a, b) => a[0] - b[0] || (b[1].score ?? -1) - (a[1].score ?? -1))
    .slice(0, limit).map(([, j]) => j);
}

// The one thing to do next for a job, in a few words.
export function nextAction(job, today = todayISO()) {
  if (job.status === "To apply") {
    if (job.hasText === false) return { text: "Paste the job text", tone: "maybe" };
    if (job.deadline && job.deadline < today) return { text: "Deadline passed", tone: "low" };
    if (job.deadline) return { text: `Apply by ${job.deadline.slice(8, 10)}.${job.deadline.slice(5, 7)}.`, tone: closesSoon(job, today) ? "low" : "" };
    return { text: "", tone: "" };
  }
  if (isFollowUpDue(job, today)) {
    const late = daysBetween(job.followUp, today);
    return { text: late ? `Follow up ${late} ${late === 1 ? "day" : "days"} late` : "Follow up today", tone: "low" };
  }
  if (job.status === "Interview") return { text: "Interview", tone: "top" };
  if (job.repliedOn && GROUPS.progress.includes(job.status)) return { text: "They replied", tone: "top" };
  if (isWaiting(job)) {
    const n = isDate(job.appliedOn || "") ? daysBetween(job.appliedOn, today) : 0;
    return { text: n > 0 ? `Waiting ${n} ${n === 1 ? "day" : "days"}` : "Waiting", tone: "" };
  }
  return { text: job.status, tone: "" };
}

// The pay a posting states, as euros per year, or 0 when it cannot be told: "€52,000 - 58,000 per year", "€1,500 per month", "45k".
export function payPerYear(text) {
  const t = String(text || "").toLowerCase(), m = t.match(/(\d[\d.,\s]*\d|\d)\s?(k)?/);
  if (!m) return 0;
  let n = parseFloat(m[1].replace(/[.,\s](?=\d{3}(?!\d))/g, "").replace(",", ".")) * (m[2] ? 1000 : 1);
  if (!(n > 0)) return 0;
  if (/hour|heure|stunde|\/\s?h\b/.test(t)) n *= 1730;
  else if (/month|mois|monat|mensuel/.test(t) || (n < 15000 && !/year|annum|an\b|jahr|annual/.test(t))) n *= 12;
  return Math.round(n);
}

// What a sentence typed into Find means. The words Sift knows become filter choices ("remote", "internship",
// "within 25 km", "this week", "from 40k", "70+", a site, a skill); the rest is looked up in the postings.
const SEARCH_PHRASES = [
  ["setup", "Remote", / (?:fully )?remote /g], ["setup", "Hybrid", / hybrid /g], ["setup", "On site", / (?:on[- ]?site|in office) /g],
  ["type", "Working student", / (?:working students?|werkstudent) /g], ["type", "Internship", / (?:internships?|interns?|stages?|praktikum) /g],
  ["hours", "Full time", / (?:full[- ]?time|vollzeit) /g], ["hours", "Part time", / (?:part[- ]?time|teilzeit) /g],
  ["level", "Junior", / (?:junior|entry[- ]level|graduate) /g], ["level", "Mid", / mid(?:[- ]level)? /g], ["level", "Senior", / senior /g],
];
const SEARCH_FILLER = new Set("in a an the job jobs with and near me for of at to or that which is are role roles position positions only show".split(" "));
// The cards on a phone: the one you are looking at stays on top, then the best fits, then those you put off.
export function deckOrder(items, { top = null, later = [], weak = false, isWeak = () => false } = {}) {
  const rank = f => f.id === top ? -1 : later.indexOf(f.id) + 1;
  return items.filter(f => weak || f.id === top || !isWeak(f)).map((f, i) => [rank(f), i, f])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}

export function parseSearch(text, { sites = [], skills = [] } = {}) {
  let t = ` ${String(text || "").toLowerCase().replace(/[,;]/g, " ").replace(/\s+/g, " ").trim()} `;
  const filter = {};
  const add = (k, v) => { filter[k] = [...new Set([...(filter[k] || []), v])]; };
  const take = (re, fn) => { t = t.replace(re, (...m) => { fn(m); return " "; }); };
  take(/ (?:(?:under|within|max|less than) )?(\d{1,3}) ?km /g, m => { filter.km = [10, 25, 50, 100].find(s => s >= +m[1]) || 100; });
  take(/ (?:over|from|above|min|at least) €? ?(\d{2,3}) ?k /g, m => { filter.pay = [80000, 60000, 50000, 40000, 30000, 20000].find(s => s <= m[1] * 1000) || 20000; });
  take(/ (?:paid|with pay|pay stated) /g, () => { filter.pay ||= 1; });
  take(/ (?:score|fit) (?:over |above |from )?(\d{2})\+? | (\d{2})\+ /g, m => { filter.fit = [80, 70, 60, 50].find(s => s <= +(m[1] || m[2])) || 50; });
  take(/ (?:last|past) (\d{1,2}) days /g, m => { filter.age = [1, 3, 7, 14, 30].find(s => s >= +m[1]) || 30; });
  take(/ today /g, () => { filter.age = 1; });
  take(/ (?:this|last|past) week /g, () => { filter.age = 7; });
  take(/ (?:this|last|past) month /g, () => { filter.age = 30; });
  for (const [k, v, re] of SEARCH_PHRASES) take(re, () => add(k, v));
  for (const [k, names] of [["site", sites], ["skill", skills]])
    for (const name of [...names].sort((a, b) => b.length - a.length))
      if (t.includes(` ${name.toLowerCase()} `)) { add(k, name); t = t.split(` ${name.toLowerCase()} `).join(" "); }
  return { filter, words: [...new Set(t.trim().split(" ").filter(w => w && !SEARCH_FILLER.has(w)))].slice(0, 6) };
}
