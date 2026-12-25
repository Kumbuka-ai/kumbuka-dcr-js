// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A distribution in the search (M 11.3 "Distributions"; reading w of the order
// of stage V4): explored with zero, one and two instances and never a third,
// although k:max is 3 and sys.v.length goes up to 3; the counters read outside
// the next-element guard as a free choice within their domain, so that two
// deadlocks that each need a different value read from the distribution are
// both reported, with the readings as assumptions in their traces. Fixture:
// search-distribution.xml.

import { describe, expect, it } from "vitest";
import { searchKumbukaModel, viewKumbukaRun } from "../../index";
import type { KumbukaRun, RunValue, RunValues } from "../../index";
import { fixture } from "./helpers";
import { graphOf, play, started } from "./run-helpers";
import { replaysAll, searched, variants } from "./search-helpers";

const DISTRIBUTION = fixture("search-distribution.xml");

const instances = (run: KumbukaRun) => Object.keys(viewKumbukaRun(run).instances).filter((key) => key.startsWith("v/body[")).length;

describe("search: a distribution with zero, one and two instances (M 11.3)", () => {
  it("reaches the end with zero, one and two instances, never holds a third, and gives sys.v.length 0, 1 and 2 only", async () => {
    const graph = await graphOf(DISTRIBUTION);
    const ended = new Set<number>();
    const counts = new Set<number>();
    const lengths = new Set<RunValue | null>();
    const result = searchKumbukaModel(graph, {
      onState: (run) => {
        const view = viewKumbukaRun(run);
        counts.add(instances(run));
        lengths.add(view.variables[""]["sys.v.length"]);
        // the end after the collector, with the instances it ran over
        if (view.ended && view.events["v/collect"].executed) ended.add(instances(run));
      },
    });
    expect(result).toMatchObject({ searched: true, complete: true });
    expect([...ended].sort()).toEqual([0, 1, 2]);
    expect([...counts].sort()).toEqual([0, 1, 2]);
    expect([...lengths].sort()).toEqual([0, 1, 2, null]);
  });

  it("reaches v/body/s in an instance and replays every trace without assumptions", async () => {
    const { graph, result } = await searched(DISTRIBUTION);
    const s = result.events.find((e) => e.id === "v/body/s")!;
    expect(s.reachable).toBe(true);
    // v/spawn and v/more are platform events: they happen only when pending, so
    // the first instance needs the opening and the next element first
    expect(s.witness).toEqual({
      start: {},
      acts: [{ event: "v", values: { "sys.v.length": 1 } }, { event: "v/more" }, { event: "v/spawn" }, { event: "v/body[1]/v/body/s" }],
      assumptions: [],
      replayable: true,
    });
    expect(replaysAll(graph, result)).toBeGreaterThan(0);
  });
});

describe("search: values read from a distribution are a free choice (M 11.3, reading w)", () => {
  it("reports both deadlocks, w1 through sys.v.length = 3 and w2 through sys.v.length = 2, with the readings as assumptions", async () => {
    const { graph, result } = await searched(DISTRIBUTION);
    const only = (relation: string, value: number) =>
      result.deadlocks.find((d) => d.assumptions.length === 1 && d.assumptions[0].relation === relation && d.assumptions[0].value === value);
    const w1 = only("response v__collect -> w1", 3);
    const w2 = only("response v__collect -> w2", 2);
    // the shortest traces: the opening with length 0, then the collector
    for (const [w, value] of [[w1, 3], [w2, 2]] as const)
      expect(w).toEqual({
        start: {},
        acts: [{ event: "v", values: { "sys.v.length": 0 } }, { event: "v/collect" }],
        assumptions: [
          { act: 1, variable: "sys.v.length", instance: "", relation: `response v__collect -> ${value === 3 ? "w1" : "w2"}`, value, actual: 0 },
        ],
        replayable: false,
      });
    // a run with at most two instances never gives sys.v.length 3: every
    // deadlock in which w1 is pending rests on a free reading
    const pendingAtEnd = (d: (typeof result.deadlocks)[number], event: string) =>
      viewKumbukaRun(play(startedRun, d.acts.map((a): string | [string, RunValues] => (a.values ? [a.event, a.values] : a.event)))).events[event].pending;
    const startedRun = await started(DISTRIBUTION);
    const replayable = result.deadlocks.filter((d) => d.replayable);
    expect(replayable.map((d) => pendingAtEnd(d, "w1"))).toEqual([false]);
    expect(replayable.map((d) => pendingAtEnd(d, "w2"))).toEqual([true]);
    expect(result.deadlocks.filter((d) => d.assumptions.some((a) => a.value === 3)).length).toBeGreaterThan(0);
    // sys.v.length 2 is a value a run gives: w2 also through the real run with
    // two instances, a trace without assumptions
    expect(result.deadlocks.filter((d) => d.replayable)).toEqual([
      {
        start: {},
        acts: [
          { event: "v", values: { "sys.v.length": 2 } },
          { event: "v/more" },
          { event: "v/spawn" },
          { event: "v/body[1]/v/body/s" },
          { event: "v/body[1]/v/body/end" },
          { event: "v/more" },
          { event: "v/spawn" },
          { event: "v/body[2]/v/body/s" },
          { event: "v/body[2]/v/body/end" },
          { event: "v/more" },
          { event: "v/collect" },
        ],
        assumptions: [],
        replayable: true,
      },
    ]);
    replaysAll(graph, result);
  });

  it("reads a counter in a condition and a milestone freely as well, before the opening has written it", async () => {
    // pre(v, v/collect) guarded by sys.v.length = 2
    const xml = variants("search-distribution.xml", [
      ['<condition sourceId="v" targetId="v__collect"/>', '<condition sourceId="v" targetId="v__collect" expressionId="g4"/>'],
      ['<milestone sourceId="v" targetId="v__collect"/>', '<milestone sourceId="v" targetId="v__collect" expressionId="g4"/>'],
    ]);
    const { graph, result } = await searched(xml);
    expect(result.complete).toBe(true);
    const collect = result.events.find((e) => e.id === "v/collect")!;
    expect(collect.witness).toEqual({
      start: {},
      acts: [{ event: "v/collect" }],
      assumptions: [
        { act: 0, variable: "sys.v.length", instance: "", relation: "condition v -> v__collect", value: 0, actual: null },
        { act: 0, variable: "sys.v.length", instance: "", relation: "milestone v -> v__collect", value: 0, actual: null },
        // the effects of the collector read the gap freely too
        { act: 0, variable: "sys.v.length", instance: "", relation: "response v__collect -> w1", value: 0, actual: null },
        { act: 0, variable: "sys.v.length", instance: "", relation: "response v__collect -> w2", value: 0, actual: null },
      ],
      replayable: false,
    });
    replaysAll(graph, result);
  });

  it("reports the limit free-reading where a condition into the body reads a counter beside another variable", async () => {
    // v/body/end waits for v/body/s where sys.v.length = 2 and v/body/s.ok
    const xml = variants("search-distribution.xml", [
      ["<expressions>\n                </expressions>", '<expressions>\n                  <expression id="b1" value="sys___v___length = 2 &amp;&amp; v__body__s___ok"/>\n                </expressions>'],
      ["<variables>\n                  <variable", '<variables>\n                  <variable id="v__body__s___ok" k:name="v/body/s.ok" k:domain="bool"/>\n                  <variable'],
      ["<writeAccesses>\n                    <writeAccess", '<writeAccesses>\n                    <writeAccess variableId="v__body__s___ok" eventId="v__body__s"/>\n                    <writeAccess'],
      ['<condition sourceId="v__body__s" targetId="v__body__end"/>', '<condition sourceId="v__body__s" targetId="v__body__end" expressionId="b1"/>'],
    ]);
    const { result } = await searched(xml);
    expect(result.complete).toBe(false);
    expect(result.limits).toEqual(["free-reading"]);
    expect(result.deadEvents).toEqual([]);
  });
});

// the collector without its responses onto w1 and w2: no reading outside the
// next-element guard decides anything any more
const NO_RESPONSES: Array<[string, string]> = [
  ['<response sourceId="v__collect" targetId="w1" expressionId="g3"/>\n', ""],
  ['<response sourceId="v__collect" targetId="w2" expressionId="g4"/>\n', ""],
];

describe("search: a deadlock behind executable platform events (reading y as corrected)", () => {
  it("reports the deadlock of a body that can never end, with a trace that replays", async () => {
    // v/body/end waits for v/body/s, and now v/body/s for v/body/end
    const xml = variants("search-distribution.xml", [
      ...NO_RESPONSES,
      ['<condition sourceId="v__body__s" targetId="v__body__end"/>', '<condition sourceId="v__body__s" targetId="v__body__end"/>\n                  <condition sourceId="v__body__end" targetId="v__body__s"/>'],
    ]);
    const { graph, result } = await searched(xml);
    expect(result.complete).toBe(true);
    expect(result.deadlockFree).toBe(false);
    // v/more and v/spawn stay executable, but are not pending: they prevent no deadlock
    expect(result.deadlocks[0]).toEqual({
      start: {},
      acts: [{ event: "v", values: { "sys.v.length": 1 } }, { event: "v/more" }, { event: "v/spawn" }, { event: "v/more" }],
      assumptions: [],
      replayable: true,
    });
    expect(replaysAll(graph, result)).toBeGreaterThan(0);
  });

  it("reports no deadlock for the same graph whose body can end", async () => {
    const { result } = await searched(variants("search-distribution.xml", NO_RESPONSES));
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([]);
    expect(result.deadlockFree).toBe(true);
  });
});

describe("search: the instance limit does not bound a distribution (reading x)", () => {
  it("explores a distribution without k:max with zero, one and two instances, completely, whatever the instance limit", async () => {
    const graph = await graphOf(variants("search-distribution.xml", [[' k:max="3" k:spawned-by="v/spawn"', ' k:spawned-by="v/spawn"']]));
    const run = (instanceLimit?: number) => {
      const counts = new Set<number>();
      const result = searchKumbukaModel(graph, { ...(instanceLimit !== undefined ? { instanceLimit } : {}), onState: (r) => counts.add(instances(r)) });
      expect([...counts].sort()).toEqual([0, 1, 2]);
      return result;
    };
    const standard = run();
    expect(standard).toMatchObject({ searched: true, complete: true, limits: [] });
    expect(run(0)).toEqual(standard);
    expect(run(1)).toEqual(standard);
  });
});

describe("search: a third instance of a distribution (reading w as corrected)", () => {
  it("makes the result incomplete where something other than the next element spawns it", async () => {
    // x, pending, spawns v/body as well
    const xml = variants("search-distribution.xml", [
      ['<event id="w1" k:id="w1" k:class="activity"/>', '<event id="x" k:id="x" k:class="activity"/>\n        <event id="w1" k:id="w1" k:class="activity"/>'],
      ['<spawn sourceId="v__spawn" targetId="v__body"/>', '<spawn sourceId="v__spawn" targetId="v__body"/>\n        <spawn sourceId="x" targetId="v__body"/>'],
      ['<event id="v"/>\n        <event id="v__more"/>', '<event id="v"/>\n        <event id="x"/>\n        <event id="v__more"/>'],
      ['<event id="v"/>\n        <event id="v__collect"/>', '<event id="v"/>\n        <event id="x"/>\n        <event id="v__collect"/>'],
    ]);
    const { result } = await searched(xml);
    expect(result.complete).toBe(false);
    expect(result.limits).toEqual(["instances"]);
    expect(result.deadlockFree).not.toBe(true);
    expect(result.deadEvents).toEqual([]);
  });
});

