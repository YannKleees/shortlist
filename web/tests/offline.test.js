import { test } from "node:test";
import assert from "node:assert/strict";
import { add, answer, canCopy, canWait, dated, overlay } from "../offline.js";

const op = (method, path, json, id = "1") => ({ id, method, path, json, day: "2026-12-29", at: 1 });

test("only changes that stand on their own can wait", () => {
  assert.ok(canWait("PATCH", "/api/jobs/a") && canWait("POST", "/api/jobs/a/events") && canWait("POST", "/api/finds/f/skip") && canWait("POST", "/api/jobs/add"));
  assert.ok(!canWait("POST", "/api/finds/search") && !canWait("POST", "/api/jobs/a/letters") && !canWait("PUT", "/api/me"));
  assert.ok(canCopy("/api/jobs") && !canCopy("/api/export"));
});

test("the copy shows your changes", () => {
  const jobs = [{ id: "a", status: "To apply" }, { id: "b" }];
  const ops = [op("PATCH", "/api/jobs/a", { status: "Applied" }), op("DELETE", "/api/jobs/b")];
  assert.deepEqual(overlay("/api/jobs", jobs, ops), [{ id: "a", status: "Applied" }]);
  const one = overlay("/api/jobs/a", { id: "a", events: [{ id: 1 }] }, [...ops, op("POST", "/api/jobs/a/events", { kind: "Call", text: "HR", date: "2026-12-28" })]);
  assert.equal(one.status, "Applied");
  assert.deepEqual(one.events.map(e => e.kind), ["Call", undefined]);
  assert.deepEqual(overlay("/api/finds", { items: [{ id: "x" }, { id: "y" }] }, [op("POST", "/api/finds/x/skip", {})]).items, [{ id: "y" }]);
  assert.equal(jobs[0].status, "To apply", "the copy itself stays as it was");
});

test("the day you applied is the day you tapped it", () => {
  const o = op("PATCH", "/api/jobs/a", { status: "Applied" });
  assert.deepEqual(dated(o, {}, "2026-12-29").json, { status: "Applied", appliedOn: "2026-12-29", followUp: "2027-01-08" });
  assert.equal(dated(o, { appliedOn: "2026-12-01" }, "2026-12-29").json.appliedOn, "2026-12-01", "a date that is there stays");
});

test("undo cancels a skip that is still waiting", () => {
  const skip = op("POST", "/api/finds/x/skip", {}), undo = op("POST", "/api/finds/x/skip", { undo: true }, "2");
  assert.deepEqual(add([skip], undo), []);
  assert.deepEqual(add([], undo), [undo]);
});

test("the screen gets an answer it can show", () => {
  assert.deepEqual(answer(op("PATCH", "/api/jobs/a", { status: "Interview" }), { company: "Acme" }), { company: "Acme", id: "a", status: "Interview", waiting: true });
  assert.deepEqual(answer(op("POST", "/api/jobs/add", { text: "x" })).results, []);
});
