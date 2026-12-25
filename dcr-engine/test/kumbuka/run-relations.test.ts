// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The five relations and spawn, with and without guards, executability and the
// order in which an executed event applies its relations (M 2, 4.3, 5.4, 5.5;
// facts in docs/facts/execution.md). Fixture: fixtures/run-relations.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { accepted, executable, marking, play, refused, started, subMarking, values, view } from "./run-helpers";

const RELATIONS = fixture("run-relations.xml");

describe("run: executing an event (M 5.4)", () => {
  it("sets the event executed and not pending, and writes its variable", async () => {
    const run = accepted(await started(RELATIONS), "x", { go: true });
    expect(marking(run, "x")).toEqual({ executed: true, included: true, pending: false });
    expect(values(run)["x.go"]).toBe(true);
  });

  it("applies excludes before includes: an event that excludes and includes the same target leaves it included", async () => {
    const run = accepted(await started(RELATIONS), "x", { go: false });
    expect(marking(run, "o")).toEqual({ executed: false, included: true, pending: false });
  });
});

describe("run: condition (M 2)", () => {
  it("holds its target until the included source is executed", async () => {
    const run = await started(RELATIONS);
    refused(run, "c1", "not_executable");
    expect(executable(run)).not.toContain("c1");
    expect(executable(accepted(run, "x", { go: false }))).toContain("c1");
  });

  it("with a guard: undecided over a gap it holds the target (M 5.5), false it does not count, true it holds", async () => {
    const run = await started(RELATIONS);
    // s.on is a gap: the guard of x -> c2 is undecided, x included and not executed
    refused(run, "c2", "not_executable");
    expect(executable(accepted(run, "s", { on: false }))).toContain("c2");
    const on = accepted(run, "s", { on: true });
    refused(on, "c2", "not_executable");
    expect(executable(accepted(on, "x", { go: false }))).toContain("c2");
  });
});

describe("run: milestone (M 2)", () => {
  it("holds its target while the included source is pending", async () => {
    const run = await started(RELATIONS);
    refused(run, "t1", "not_executable");
    expect(executable(accepted(run, "m1"))).toContain("t1");
  });

  it("with a guard: undecided it holds like a condition (order, point 2), false it does not count, true it holds", async () => {
    const run = await started(RELATIONS);
    refused(run, "t2", "not_executable");
    expect(executable(accepted(run, "s", { on: false }))).toContain("t2");
    const on = accepted(run, "s", { on: true });
    refused(on, "t2", "not_executable");
    expect(executable(accepted(on, "m2"))).toContain("t2");
  });
});

describe("run: response, include, exclude (M 5.4)", () => {
  it("unguarded: the target pending, included, excluded", async () => {
    const run = accepted(await started(RELATIONS), "x", { go: false });
    expect(marking(run, "r1")).toEqual({ executed: false, included: true, pending: true });
    expect(marking(run, "i1")).toEqual({ executed: false, included: true, pending: false });
    expect(marking(run, "e1")).toEqual({ executed: false, included: false, pending: false });
  });

  it("an excluded event is not executable (M 2)", async () => {
    const run = accepted(await started(RELATIONS), "x", { go: false });
    expect(executable(run)).not.toContain("e1");
    refused(run, "e1", "not_executable");
  });

  it("guarded by the value the event has just written: applied where it is true", async () => {
    // the guards of x read x.go, a gap before x; read over the old value they
    // would be undecided and the act refused
    const run = accepted(await started(RELATIONS), "x", { go: true });
    expect(marking(run, "r2")).toEqual({ executed: false, included: true, pending: true });
    expect(marking(run, "i2")).toEqual({ executed: false, included: true, pending: false });
    expect(marking(run, "e2")).toEqual({ executed: false, included: false, pending: false });
  });

  it("guarded by the value the event has just written: not applied where it is false", async () => {
    const run = accepted(await started(RELATIONS), "x", { go: false });
    expect(marking(run, "r2")).toEqual({ executed: false, included: true, pending: false });
    expect(marking(run, "i2")).toEqual({ executed: false, included: false, pending: false });
    expect(marking(run, "e2")).toEqual({ executed: false, included: true, pending: false });
  });
});

describe("run: spawn (M 4.4)", () => {
  it("unguarded: a new instance of the sub-process in its initial marking", async () => {
    const run = accepted(await started(RELATIONS), "z");
    expect(marking(run, "sp[1]/sp/w")).toEqual({ executed: false, included: true, pending: true });
    expect(subMarking(run, "sp")).toEqual({ executed: false, included: true, pending: true });
  });

  it("guarded: spawns where the guard is true and not where it is false", async () => {
    const run = await started(RELATIONS);
    const on = play(run, [["s", { on: true }], "y4"]);
    expect(Object.keys(view(on).instances)).toEqual(["", "sp[1]"]);
    const off = play(run, [["s", { on: false }], "y4"]);
    expect(Object.keys(view(off).instances)).toEqual([""]);
  });
});

describe("run: a counter bounded by its domain (M 4.3)", () => {
  it("is not executable where its execution would take a counter out of its domain", async () => {
    // sys.w.extensions is an int from 0 to 1, written by w/extend
    const run = accepted(await started(RELATIONS), "w/extend");
    expect(values(run)["sys.w.extensions"]).toBe(1);
    expect(executable(run)).not.toContain("w/extend");
    refused(run, "w/extend", "not_executable");
  });
});

describe("run: bounded executability (M 4.3, C 0 R13)", () => {
  it("excludes an event by the guard of its own relation over the count it has just written", async () => {
    // f/extend -%-> f/extend [sys.f.extensions = 1]; the domain 0 to 2 does not bound it
    const run = accepted(await started(RELATIONS), "f/extend");
    expect(values(run)["sys.f.extensions"]).toBe(1);
    expect(marking(run, "f/extend")).toEqual({ executed: true, included: false, pending: false });
    refused(run, "f/extend", "not_executable");
  });
});
