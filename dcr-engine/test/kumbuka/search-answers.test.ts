// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The answers of the search (M 11.1; reading y of the order of stage V4):
// deadlock, dead events, reachability of an event and of an accepting marking,
// each with a witness trace that replays; a graph the start refuses; a called
// model searched with its caller; the same model searched twice; identifiers
// that are names of members of Object.prototype. Fixtures: search-base.xml,
// run-call.xml, rules-hostile-ids.xml.

import { describe, expect, it } from "vitest";
import { replayWitness, searchKumbukaModel, viewKumbukaRun } from "../../index";
import { fixture, variant } from "./helpers";
import { graphOf } from "./run-helpers";
import { reachable, replaysAll, searched, variants } from "./search-helpers";

const BASE = fixture("search-base.xml");
// the one relation the deadlock graph adds: b waits for a, and a for b
const DEADLOCK = variant("search-base.xml", "<conditions>\n", '<conditions>\n        <condition sourceId="b" targetId="a"/>\n');

describe("search: deadlock, dead events, reachability (M 11.1, reading y)", () => {
  it("finds no deadlock in a, b with pre(a, b): a and b reachable, z dead, an accepting marking reachable", async () => {
    const { graph, result } = await searched(BASE);
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([]);
    expect(result.deadlockFree).toBe(true);
    expect(reachable(result, "a")).toBe(true);
    expect(reachable(result, "b")).toBe(true);
    expect(reachable(result, "z")).toBe(false);
    expect(result.deadEvents).toEqual(["z"]);
    expect(result.events.find((e) => e.event === "b")!.witness!.acts).toEqual([{ event: "a" }, { event: "b" }]);
    expect(result.accepting).toEqual({
      reachable: true,
      witness: { start: {}, acts: [{ event: "a" }, { event: "b" }], assumptions: [], replayable: true },
    });
    expect(replaysAll(graph, result)).toBe(3);
  });

  it("finds the deadlock the condition b -> a adds, in the initial state: a and b dead, no accepting marking", async () => {
    const { graph, result } = await searched(DEADLOCK);
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([{ start: {}, acts: [], assumptions: [], replayable: true }]);
    expect(result.deadlockFree).toBe(false);
    expect(reachable(result, "a")).toBe(false);
    expect(result.deadEvents).toEqual(["a", "b", "z"]);
    expect(result.accepting).toEqual({ reachable: false });
    expect(replaysAll(graph, result)).toBe(1);
  });
});

describe("search: a state where every act is refused", () => {
  it("is no deadlock where an address is executable, and is reported as stuck", async () => {
    // a response of a guarded by z.x, which only z writes, and z is never included
    const xml = variants("search-base.xml", [
      ["<expressions>\n", '<expressions>\n        <expression id="g1" value="z___x"/>\n'],
      ["<variables>\n", '<variables>\n        <variable id="z___x" k:name="z.x" k:domain="bool"/>\n'],
      ["<writeAccesses>\n", '<writeAccesses>\n          <writeAccess variableId="z___x" eventId="z"/>\n'],
      ["<responses>\n", '<responses>\n        <response sourceId="a" targetId="b" expressionId="g1"/>\n'],
    ]);
    const { graph, result } = await searched(xml);
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([]);
    expect(result.stuck).toEqual([{ start: {}, acts: [], assumptions: [], replayable: true }]);
    expect(result.events.find((e) => e.event === "a")).toMatchObject({ reachable: true, acted: false });
    expect(reachable(result, "b")).toBe(false);
    expect(result.accepting).toEqual({ reachable: false });
    expect(replaysAll(graph, result)).toBe(2);
  });
});

describe("search: replaying a witness trace (order, point 3)", () => {
  it("checks the state the trace ends in, not only that every act is accepted", async () => {
    const base = await searched(BASE);
    const deadlock = await searched(DEADLOCK);
    const accepting = base.result.accepting.witness!;
    expect(replayWitness(base.graph, accepting, { kind: "accepting" })).toEqual({ replayed: true });
    expect(replayWitness(base.graph, accepting, { kind: "deadlock" })).toMatchObject({ replayed: false, reason: "end-state" });
    expect(replayWitness(base.graph, { ...accepting, acts: accepting.acts.slice(0, 1) }, { kind: "accepting" })).toMatchObject({
      replayed: false,
      reason: "end-state",
    });
    expect(replayWitness(deadlock.graph, deadlock.result.deadlocks[0], { kind: "accepting" })).toMatchObject({ replayed: false, reason: "end-state" });
    expect(replayWitness(base.graph, { ...accepting, acts: [{ event: "b" }] }, { kind: "accepting" })).toMatchObject({
      replayed: false,
      reason: "act-not-accepted",
      at: 0,
    });
    expect(replayWitness(base.graph, { ...accepting, acts: [{ event: "a" }] }, { kind: "event", event: "b", acted: false })).toEqual({ replayed: true });
    expect(replayWitness(base.graph, { ...accepting, acts: [] }, { kind: "event", event: "b", acted: false })).toMatchObject({
      replayed: false,
      reason: "end-state",
    });
  });
});

describe("search: a graph the start refuses", () => {
  it("is not searched and gives the findings of the start", async () => {
    const xml = variant(
      "search-base.xml",
      "<variables>\n",
      '<variables>\n        <variable id="sys___z___runs" k:name="sys.z.runs" k:domain="int" k:min="0" k:max="1"/>\n'
    );
    const result = searchKumbukaModel(await graphOf(xml));
    expect(result).toEqual({
      searched: false,
      findings: [expect.objectContaining({ rule: "start-system-variable", variable: "sys.z.runs" })],
    });
  });
});

describe("search: a called model (C 8)", () => {
  it("searches the section with the graph of the called model: its events reachable, the traces replay", async () => {
    const { graph, result } = await searched(fixture("run-call.xml"));
    expect(result.complete).toBe(true);
    const called = result.events.filter((e) => e.model !== "");
    expect(called.length).toBeGreaterThan(0);
    for (const e of called) expect(e.reachable, e.event).toBe(true);
    const s = called.find((e) => e.id === "s")!;
    expect(s.witness!.acts).toEqual([{ event: "c" }, { event: "c/section[1]/s" }]);
    expect(result.accepting.reachable).toBe(true);
    expect(replaysAll(graph, result)).toBeGreaterThan(called.length);
  });
});

describe("search: a fixed order (order, point 2; facts I13)", () => {
  it("gives the same result and the same witness traces for the same model searched twice", async () => {
    const xml = fixture("search-distribution.xml");
    const first = await searched(xml);
    const second = await searched(xml);
    expect(second.result).toEqual(first.result);
    expect(first.result.deadlocks.length).toBeGreaterThan(1);
  });

  it("is not brought down by events and variables named constructor, toString or valueOf", async () => {
    const xml = variant(
      "rules-hostile-ids.xml",
      '<variable id="constructor___cond" k:name="constructor.cond" k:domain="bool"/>',
      '<variable id="constructor___cond" k:name="constructor.cond" k:domain="bool"/>\n        <variable id="toString" k:name="toString" k:domain="bool"/>'
    );
    const { graph, result } = await searched(xml, { stateLimit: 500 });
    expect(result.states).toBe(500);
    expect(result.limits).toContain("states");
    for (const id of ["toString", "valueOf", "constructor", "constructor/spawn"])
      expect(result.events.find((e) => e.id === id)!.reachable, id).toBe(true);
    // the variable toString is written by no event: it gets a start value, each of its domain
    expect(result.events.find((e) => e.id === "toString")!.witness!.start).toEqual({ toString: false });
    const starts = new Set<unknown>();
    searchKumbukaModel(graph, { stateLimit: 500, onState: (run) => starts.add(viewKumbukaRun(run).variables[""]["toString"]) });
    expect([...starts].sort()).toEqual([false, true]);
    expect((await searched(xml, { stateLimit: 500 })).result).toEqual(result);
    replaysAll(graph, result);
  });
});
