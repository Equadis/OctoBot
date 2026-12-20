import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.mjs";
import { validateTrackerState } from "../raid-state.mjs";
import { sqliteD1 } from "./sqlite-d1.mjs";

const TOKEN = "secret";
const env = db => ({ DB: db, METRICS_PUSH_TOKEN: TOKEN, NO_LEARN_CACHE: "1" });
const call = (e, method, path, body, token = TOKEN) =>
  worker.fetch(new Request(`https://m.test${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), e);
const json = async r => r.json();
const id = n => n.toString(16).padStart(16, "0");
const NOW = Date.now();
const state = (over = {}) => ({ zone: "onyxia", state: { v: 1, slots: [{ slot: 0, state: { formedAt: NOW - 600_000, number: 702, roster: [id(1), id(2)], peak: 25, belowSince: null } }], lockouts: { [id(1)]: NOW - 1000 }, ...over } });

test("numbering is refused until the counter is seeded, then continues above the seeded history", async () => {
  const e = env(sqliteD1());
  assert.equal((await call(e, "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:1000:0" })).status, 409);
  assert.equal((await call(e, "POST", "/api/raid/seed", { zone: "onyxia", floor: 701 })).status, 200);
  assert.equal((await json(await call(e, "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:1000:0" }))).n, 702);
  assert.equal((await json(await call(e, "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:2000:0" }))).n, 703);
  // zones are independent
  await call(e, "POST", "/api/raid/seed", { zone: "bwl", floor: 32 });
  assert.equal((await json(await call(e, "POST", "/api/raid/number", { zone: "bwl", requestId: "bwl:1000:0" }))).n, 33);
});

test("a retried request (lost response) gets the same number and burns none", async () => {
  const e = env(sqliteD1());
  await call(e, "POST", "/api/raid/seed", { zone: "onyxia", floor: 10 });
  const first = await json(await call(e, "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:5000:0" }));
  const again = await json(await call(e, "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:5000:0" }));
  assert.equal(first.n, 11);
  assert.equal(again.n, 11);
  assert.equal(again.replayed, true);
  assert.equal((await json(await call(e, "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:6000:0" }))).n, 12);
});

test("concurrent requests never share or skip a number", async () => {
  const e = env(sqliteD1());
  await call(e, "POST", "/api/raid/seed", { zone: "bwl", floor: 0 });
  const results = await Promise.all(Array.from({ length: 25 }, (_, i) => call(e, "POST", "/api/raid/number", { zone: "bwl", requestId: `bwl:${1000 + i}:0` }).then(json)));
  const numbers = results.map(r => r.n).sort((a, b) => a - b);
  assert.deepEqual(numbers, Array.from({ length: 25 }, (_, i) => i + 1));
});

test("the sequence survives a Worker restart and a seed can only raise it", async () => {
  const db = sqliteD1();
  await call(env(db), "POST", "/api/raid/seed", { zone: "onyxia", floor: 100 });
  await call(env(db), "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:1:0000" });
  // a "new isolate" over the same database
  const next = await json(await call(env(db), "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:2:0000" }));
  assert.equal(next.n, 102);
  const lowered = await json(await call(env(db), "POST", "/api/raid/seed", { zone: "onyxia", floor: 5 }));
  assert.equal(lowered.floor, 100);
  assert.equal((await json(await call(env(db), "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:3:0000" }))).n, 103);
  const raised = await json(await call(env(db), "POST", "/api/raid/seed", { zone: "onyxia", floor: 500 }));
  assert.equal(raised.floor, 500);
  assert.equal((await json(await call(env(db), "POST", "/api/raid/number", { zone: "onyxia", requestId: "onyxia:4:0000" }))).n, 501);
});

test("raid routes need the token and reject malformed input", async () => {
  const e = env(sqliteD1());
  assert.equal((await call(e, "POST", "/api/raid/seed", { zone: "onyxia", floor: 1 }, "wrong")).status, 401);
  assert.equal((await call(e, "POST", "/api/raid/seed", { zone: "molten", floor: 1 })).status, 400);
  assert.equal((await call(e, "POST", "/api/raid/seed", { zone: "onyxia", floor: -4 })).status, 400);
  assert.equal((await call(e, "POST", "/api/raid/number", { zone: "onyxia", requestId: "Bad Id With Spaces" })).status, 400);
  assert.equal((await call(e, "GET", "/api/raid/state?zone=molten")).status, 400);
  assert.equal((await call(e, "GET", "/api/raid/state?zone=onyxia")).status, 404);
});

test("tracker state round-trips, and a raw character name can never be stored", async () => {
  const db = sqliteD1(), e = env(db);
  assert.equal((await call(e, "PUT", "/api/raid/state", state())).status, 200);
  const loaded = await json(await call(env(db), "GET", "/api/raid/state?zone=onyxia"));
  assert.equal(loaded.state.slots[0].state.number, 702);
  assert.deepEqual(loaded.state.slots[0].state.roster, [id(1), id(2)]);
  const withName = state();
  withName.state.slots[0].state.roster = ["Nightfalltank"];
  assert.equal((await call(e, "PUT", "/api/raid/state", withName)).status, 400);
  const nameLock = state({ lockouts: { Nightfalltank: NOW } });
  assert.equal((await call(e, "PUT", "/api/raid/state", nameLock)).status, 400);
  assert.equal(validateTrackerState({ zone: "onyxia", state: { v: 1, slots: [], lockouts: {}, guilds: ["Nightfall"] } }) !== null, true);
  const stored = JSON.stringify(db.raw.prepare("SELECT * FROM raid_tracker_state").all());
  assert.ok(!stored.includes("Nightfall") && !stored.includes("Nightfalltank"));
});

test("state validation rejects impossible shapes", () => {
  assert.equal(validateTrackerState(state({ slots: [{ slot: 9, state: {} }] })), null);
  const future = state();
  future.state.slots[0].state.formedAt = NOW + 3_600_000;
  assert.equal(validateTrackerState(future), null);
  const bigRoster = state();
  bigRoster.state.slots[0].state.roster = Array.from({ length: 300 }, (_, i) => id(i));
  assert.equal(validateTrackerState(bigRoster), null);
});

test("public summary never exposes tracker state or numbering tables", async () => {
  const db = sqliteD1(), e = env(db);
  await call(e, "POST", "/api/raid/seed", { zone: "onyxia", floor: 1 });
  await call(e, "PUT", "/api/raid/state", state());
  const summary = await (await worker.fetch(new Request("https://m.test/api/summary?realm=N'Zoth"), e)).text();
  assert.ok(!summary.includes(id(1)) && !/raid_tracker_state|raid_numbers|roster/.test(summary));
});

test("a late raid_session_ended (an hour old) is accepted, but a late snapshot is not", async () => {
  const e = env(sqliteD1());
  const when = new Date(Date.now() - 3_600_000).toISOString();
  const session = { id: 5, key: "n5", status: "ended", confidence: "high", formedAt: new Date(Date.now() - 7_200_000).toISOString(), lastConfirmedAt: when, players: 0, peak: 25, rosterSize: 25, continuity: 0, guild: { kind: "pug", label: "PUG", rosterSize: 25, known: 25, unguilded: 0, guilds: [] }, endedAt: when, endReason: "departed", clearSource: "roster_departure", trusted: true, resumed: false };
  const ended = { type: "raid_session_ended", schema: 1, realm: "N'Zoth", account: "bufftracker", role: "rt", time: when, eventId: "late-1", zone: "onyxia", durationMs: Date.parse(when) - Date.parse(session.formedAt), session };
  assert.equal((await call(e, "POST", "/api/ingest", ended)).status, 202);
  const snap = { type: "raid_sessions", schema: 1, realm: "N'Zoth", account: "bufftracker", role: "rt", time: when, eventId: "late-2", seq: 5, zone: "onyxia", thresholds: { formAt: 15, floor: 15 }, lair: { present: 0, complete: true, unassigned: 0, ambiguity: null }, sessions: [] };
  assert.equal((await call(e, "POST", "/api/ingest", snap)).status, 400);
});
