// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The values of an act and the variables of a run (order, points 1 and 5; M
// 4.3, 5.4), mistakes of the caller, and the run as a value: a refused act
// changes nothing, two runs over one graph do not disturb each other, and the
// graph is never changed. Fixture: run-relations.xml.

import { describe, expect, it } from "vitest";
import { actKumbukaRun, startKumbukaRun } from "../../index";
import type { RunValues } from "../../index";
import { fixture } from "./helpers";
import { accepted, act, graphOf, marking, play, refused, started, values, view } from "./run-helpers";

const RELATIONS = fixture("run-relations.xml");

describe("run: variables (M 4.3, order point 5)", () => {
  it("holds a variable without a value as a gap, not as a default", async () => {
    const run = await started(RELATIONS);
    expect(values(run)).toEqual({ "s.on": null, "x.go": null, "sys.w.extensions": 0, "sys.f.extensions": 0 });
  });

  it("reads a name x as <k:id of the event>.x, and takes the full k:name as well", async () => {
    const run = await started(RELATIONS);
    expect(values(accepted(run, "x", { go: true }))["x.go"]).toBe(true);
    expect(values(accepted(run, "x", { "x.go": true }))["x.go"]).toBe(true);
  });

  it("makes a variable a gap where an act of its writing event gives no value, over an earlier value", async () => {
    let run = accepted(await started(RELATIONS), "s", { on: true });
    expect(values(run)["s.on"]).toBe(true);
    run = accepted(run, "s");
    expect(values(run)["s.on"]).toBeNull();
  });
});

describe("run: mistakes of the caller (order points 5 and 10)", () => {
  const cases: Array<[string, string, RunValues, string]> = [
    ["a variable the event does not write", "x", { "s.on": true }, "value-not-written"],
    ["a name that is no variable", "x", { weit: true }, "value-not-written"],
    ["a counted counter", "w/extend", { "sys.w.extensions": 1 }, "value-counted"],
    ["a value outside the domain", "x", { go: 1 } as unknown as RunValues, "value-domain"],
    ["the same variable twice", "x", { go: true, "x.go": true }, "value-twice"],
  ];
  for (const [what, event, given, error] of cases)
    it(`${error}: ${what}; the run is unchanged`, async () => {
      const run = await started(RELATIONS);
      const before = view(run);
      expect(act(run, event, given)).toMatchObject({ result: "error", error, run });
      expect(view(run)).toEqual(before);
    });
});

describe("run: a value", () => {
  it("a refused act leaves the whole view as it was and hands back the same run", async () => {
    const run = play(await started(RELATIONS), ["z", "m1"]);
    const before = view(run);
    const result = actKumbukaRun(run, { event: "c1" });
    expect(result).toMatchObject({ result: "refused", code: "not_executable" });
    expect(result.run).toBe(run);
    expect(view(run)).toEqual(before);
  });

  it("an accepted act leaves the run it was given as it was", async () => {
    const run = await started(RELATIONS);
    const before = view(run);
    accepted(run, "x", { go: true });
    expect(view(run)).toEqual(before);
  });

  it("two runs over one graph do not disturb each other, and the graph is not changed", async () => {
    const graph = await graphOf(RELATIONS);
    const snapshot = JSON.stringify({
      marking: [...graph.marking.included].sort(),
      pending: [...graph.marking.pending.keys()].sort(),
      executed: [...graph.marking.executed.keys()].sort(),
    });
    const a = startKumbukaRun(graph);
    const b = startKumbukaRun(graph);
    if (!a.ok || !b.ok) throw new Error("not started");
    const ra = play(a.run, [["x", { go: true }], "z"]);
    expect(marking(ra, "x").executed).toBe(true);
    expect(marking(b.run, "x").executed).toBe(false);
    expect(Object.keys(view(b.run).instances)).toEqual([""]);
    const rb = accepted(b.run, "z");
    expect(Object.keys(view(rb).instances)).toEqual(["", "sp[1]"]);
    expect(values(rb)["x.go"]).toBeNull();
    expect(
      JSON.stringify({
        marking: [...graph.marking.included].sort(),
        pending: [...graph.marking.pending.keys()].sort(),
        executed: [...graph.marking.executed.keys()].sort(),
      })
    ).toBe(snapshot);
    refused(ra, "t1", "not_executable");
  });
});
