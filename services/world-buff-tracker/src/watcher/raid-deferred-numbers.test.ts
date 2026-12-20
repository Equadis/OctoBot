import { describe, expect, it } from "vitest";
import type { WhoPlayer } from "../protocol/who.js";
import { RaidTracker, type RaidTrackerOptions } from "./raid-tracker.js";

const M = 60_000;
const T0 = Date.UTC(2026, 10, 16, 12, 0, 0);
const group = (guild: string, size: number): WhoPlayer[] =>
  Array.from({ length: size }, (_, i) => ({ name: `${guild}${i}`, guild, level: 60, classId: 1, raceId: 1, areaId: 2159 }));
const OPTS: RaidTrackerOptions = { minRaidSize: 15, grouping: "auto", clearSize: 5, clearSustainedMs: 5 * M, rosterCap: 30, maxConcurrentRaids: 2 };
const feed = (t: RaidTracker, present: WhoPlayer[], from: number, to: number) => {
  for (let m = from; m <= to; m += 1) t.observe({ present, complete: true, at: T0 + m * M });
};
const live = (t: RaidTracker) => t.sessions().sessions.filter((s) => s.status !== "ended");

describe("asynchronous raid numbering", () => {
  it("a raid forms unnumbered, keeps its clock, and takes the number when granted", () => {
    const t = new RaidTracker(OPTS);
    feed(t, group("Nightfall", 25), 1, 5);
    expect(live(t)[0]).toMatchObject({ id: null, formedAt: T0 + 1 * M });
    expect(t.unnumberedRaids()).toEqual([{ formedAt: T0 + 1 * M, ended: false }]);
    expect(t.assignRaidNumber(T0 + 1 * M, 702)).toBe(true);
    expect(live(t)[0]).toMatchObject({ id: 702, key: "n702", formedAt: T0 + 1 * M });
    expect(t.raidNumber()).toBe(702);
    expect(t.unnumberedRaids()).toEqual([]);
    expect(t.assignRaidNumber(T0 + 1 * M, 999)).toBe(false); // idempotent: a number is never replaced
    expect(live(t)[0]?.id).toBe(702);
  });
  it("a number granted after the raid ended is applied to the ended record", () => {
    const t = new RaidTracker(OPTS);
    feed(t, group("Nightfall", 25), 1, 4);
    feed(t, [], 5, 12);
    expect(t.sessions().sessions.filter((s) => s.status === "ended")[0]?.id).toBeNull();
    expect(t.unnumberedRaids()).toEqual([{ formedAt: T0 + 1 * M, ended: true }]);
    t.assignRaidNumber(T0 + 1 * M, 33);
    expect(t.sessions().sessions.filter((s) => s.status === "ended")[0]).toMatchObject({ id: 33, key: "n33" });
  });
  it("a numbered-late raid that wipes past the wait resumes with its number", () => {
    const t = new RaidTracker(OPTS);
    const raid = group("Nightfall", 25);
    feed(t, raid, 1, 4);
    feed(t, [], 5, 11); // read as cleared
    t.assignRaidNumber(T0 + 1 * M, 702);
    feed(t, raid, 12, 13);
    expect(live(t)[0]).toMatchObject({ id: 702, resumed: true, formedAt: T0 + 1 * M });
  });
  it("two concurrent unnumbered raids are numbered independently by formation time", () => {
    const t = new RaidTracker(OPTS);
    const a = group("Nightfall", 25);
    const b = group("Stormguard", 20);
    feed(t, a, 1, 11);
    feed(t, [...a, ...b], 12, 14);
    expect(t.unnumberedRaids().map((r) => r.formedAt)).toEqual([T0 + 1 * M, T0 + 12 * M]);
    t.assignRaidNumber(T0 + 12 * M, 703);
    t.assignRaidNumber(T0 + 1 * M, 702);
    expect(live(t).map((s) => s.id)).toEqual([702, 703]);
  });
  it("annotateEnd can target an unnumbered ended raid by its formation time", () => {
    const t = new RaidTracker(OPTS);
    feed(t, group("Nightfall", 25), 1, 4);
    feed(t, [], 5, 12);
    t.annotateEnd(null, "disbanded", T0 + 1 * M);
    expect(t.sessions().sessions.find((s) => s.status === "ended")?.endReason).toBe("disbanded");
  });
  it("the cleared event carries the formation time of the raid that cleared", () => {
    const t = new RaidTracker(OPTS);
    feed(t, group("Nightfall", 25), 1, 4);
    const events = [];
    for (let m = 5; m <= 12; m += 1) events.push(...t.observe({ present: [], complete: true, at: T0 + m * M }).events);
    expect(events.find((e) => e.kind === "cleared")).toMatchObject({ formedAt: T0 + 1 * M });
  });
});
