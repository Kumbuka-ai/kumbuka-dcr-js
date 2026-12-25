// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The loop with test after and maximum 3 (C 6) row by row as the worked
// example of M 4.4 counts it (its b is the loop l here), its forced exit, `started` at the bound, the end
// of the run, and a nested loop whose counters start at 0 in every instance of
// the outer loop (M 4.3). Fixtures: run-loop.xml, run-nested-loop.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import type { KumbukaRun } from "../../index";
import { accepted, executable, marking, play, refused, started, subMarking, values, view } from "./run-helpers";

const LOOP = fixture("run-loop.xml");

const counters = (run: KumbukaRun) => [values(run)["sys.l.started"], values(run)["sys.l.completed"]];
const pass = (run: KumbukaRun, n: number) => play(run, [`l/body[${n}]/l/body/s`, `l/body[${n}]/l/body/end`]);

describe("run: loop with test after, maximum 3 (M 4.4 worked example, C 6)", () => {
  it("counts started and completed row by row as the table of M 4.4", async () => {
    let run = await started(LOOP);
    // l/start requests the first pass (no guard): 0, 0, l/spawn pending
    run = accepted(run, "l/start");
    expect(counters(run)).toEqual([0, 0]);
    expect(marking(run, "l/spawn").pending).toBe(true);
    // the check waits while a requested pass has not started
    refused(run, "l", "not_executable");
    // l/spawn: 1, 0, instance l/body[1]
    run = accepted(run, "l/spawn");
    expect(counters(run)).toEqual([1, 0]);
    expect(marking(run, "l/body[1]/l/body/s")).toEqual({ executed: false, included: true, pending: true });
    // ... and while it runs
    refused(run, "l", "not_executable");
    // l/body[1] ... l/body/end: 1, 1, the instance accepting, the check may run
    run = pass(run, 1);
    expect(counters(run)).toEqual([1, 1]);
    expect(view(run).instances["l/body[1]"]).toEqual({ excluded: false, accepting: true });
    expect(executable(run)).toContain("l");
    // check, condition true, 1 < 3: l/spawn pending
    run = accepted(run, "l", { cond: true });
    expect(counters(run)).toEqual([1, 1]);
    expect(marking(run, "l/spawn").pending).toBe(true);
    expect(marking(run, "l").pending).toBe(true);
    // l/spawn, l/body[2] ... l/body/end: 2, 2
    run = pass(accepted(run, "l/spawn"), 2);
    expect(counters(run)).toEqual([2, 2]);
    // check, condition true, 2 < 3
    run = accepted(run, "l", { cond: true });
    expect(counters(run)).toEqual([2, 2]);
    expect(marking(run, "l/spawn").pending).toBe(true);
    // l/spawn, l/body[3] ... l/body/end: 3, 3
    run = pass(accepted(run, "l/spawn"), 3);
    expect(counters(run)).toEqual([3, 3]);
    // check, condition false: the loop is left after three passes
    run = accepted(run, "l", { cond: false });
    expect(counters(run)).toEqual([3, 3]);
    expect(marking(run, "l/spawn").pending).toBe(false);
    expect(marking(run, "l/forced/done").included).toBe(false);
    expect(executable(run)).toContain("l/done");
  });

  it("takes the forced exit when the condition holds a third time: 3 < 3 false, started = 3 true", async () => {
    let run = play(await started(LOOP), ["l/start", "l/spawn"]);
    run = pass(run, 1);
    run = pass(accepted(accepted(run, "l", { cond: true }), "l/spawn"), 2);
    run = pass(accepted(accepted(run, "l", { cond: true }), "l/spawn"), 3);
    run = accepted(run, "l", { cond: true });
    expect(counters(run)).toEqual([3, 3]);
    expect(marking(run, "l/forced/done")).toEqual({ executed: false, included: true, pending: false });
    expect(marking(run, "l/spawn").pending).toBe(false);
    expect(marking(run, "l").pending).toBe(false);
    // l/done waits for the forced exit
    refused(run, "l/done", "not_executable");
    expect(executable(accepted(run, "l/forced/done"))).toContain("l/done");
  });

  it("is at its bound after three passes: l/spawn, which would raise started to 4 and spawn a fourth instance, is not executable", async () => {
    let run = play(await started(LOOP), ["l/start", "l/spawn"]);
    run = pass(run, 1);
    run = pass(accepted(accepted(run, "l", { cond: true }), "l/spawn"), 2);
    run = pass(accepted(accepted(run, "l", { cond: true }), "l/spawn"), 3);
    expect(values(run)["sys.l.started"]).toBe(3);
    expect(executable(run)).not.toContain("l/spawn");
    refused(run, "l/spawn", "not_executable");
  });

  it("ends with the end node: an act on an event refused with run_ended, also on one not included, nothing executable (M 5.6)", async () => {
    let run = pass(play(await started(LOOP), ["l/start", "l/spawn"]), 1);
    run = play(run, [["l", { cond: false }], "l/done"]);
    expect(view(run).ended).toBe(false);
    run = accepted(run, "ende");
    expect(view(run)).toMatchObject({ ended: true, accepting: true, executable: [] });
    expect(subMarking(run, "l/body")).toEqual({ executed: true, included: true, pending: false });
    refused(run, "ende", "run_ended");
    // also on an event that is not included
    expect(marking(run, "l/start").included).toBe(false);
    refused(run, "l/start", "run_ended");
  });
});

const NESTED = fixture("run-nested-loop.xml");

describe("run: a loop nested in a loop (M 4.3)", () => {
  it("starts the counters of the inner loop at 0 in every instance of the outer loop; completed of the outer loop counts over all passes", async () => {
    let run = play(await started(NESTED), ["l/spawn"]);
    run = play(run, ["l/body[1]/k/spawn", "l/body[1]/k/body[1]/k/body/end", "l/body[1]/k/spawn", "l/body[1]/k/body[2]/k/body/end"]);
    expect(values(run, "l/body[1]")).toEqual({ "sys.k.started": 2, "sys.k.completed": 2 });
    run = play(run, ["l/body[1]/l/body/end", "l/spawn"]);
    expect(values(run)).toEqual({ "sys.l.started": 2, "sys.l.completed": 1 });
    expect(values(run, "l/body[2]")).toEqual({ "sys.k.started": 0, "sys.k.completed": 0 });
    run = play(run, ["l/body[2]/k/spawn", "l/body[2]/k/body[1]/k/body/end", "l/body[2]/l/body/end"]);
    expect(values(run, "l/body[2]")).toEqual({ "sys.k.started": 1, "sys.k.completed": 1 });
    expect(values(run, "l/body[1]")).toEqual({ "sys.k.started": 2, "sys.k.completed": 2 });
    expect(values(run)).toEqual({ "sys.l.started": 2, "sys.l.completed": 2 });
    // the instances of the inner loop hold no counter of their own
    expect(values(run, "l/body[2]/k/body[1]")).toEqual({});
  });
});
