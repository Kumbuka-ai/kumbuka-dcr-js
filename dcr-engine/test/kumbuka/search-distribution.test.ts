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
import type { KumbukaRun, RunValue } from "../../index";
import { fixture } from "./helpers";
import { graphOf } from "./run-helpers";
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
    expect(s.witness).toEqual({ start: {}, acts: [{ event: "v/spawn" }, { event: "v/body[1]/v/body/s" }], assumptions: [], replayable: true });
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
    // a run with at most two instances never gives sys.v.length 3: every trace to a
    // deadlock rests on a free reading, and none of them is played
    expect(result.deadlocks.every((d) => !d.replayable)).toBe(true);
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
