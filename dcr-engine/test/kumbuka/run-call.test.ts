// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A call (C 8; FORMAT 10a): the section spawned with the graph of the called
// model, the return, an error that leaves the section executed with its error
// at the call in one act (M 5.2 steps 1 and 3, C 8 "Errors"), an error the
// called model handles, and two stages. Fixtures: run-call.xml,
// run-call-nested.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { accepted, executable, marking, play, refused, started, subMarking, view } from "./run-helpers";

const CALL = fixture("run-call.xml");
const S = "c/section[1]";

describe("run: a call (C 8)", () => {
  it("spawns the section in the initial marking of the called model and returns once it accepts", async () => {
    let run = accepted(await started(CALL), "c");
    expect(marking(run, `${S}/s`)).toEqual({ executed: false, included: true, pending: true });
    expect(marking(run, `${S}/fertig`)).toEqual({ executed: false, included: true, pending: true });
    expect(subMarking(run, "c/section")).toEqual({ executed: false, included: true, pending: true });
    refused(run, "c/return", "not_executable");
    run = play(run, [`${S}/s`, `${S}/fertig`]);
    expect(subMarking(run, "c/section")).toEqual({ executed: true, included: true, pending: false });
    run = play(run, ["c/return", "ende"]);
    expect(view(run).ended).toBe(true);
  });

  it("executes the error at the call in the same act when an error leaves the section", async () => {
    const run = accepted(accepted(await started(CALL), "c"), `${S}/s/err/e1`);
    expect(marking(run, `${S}/s/err/e1`).executed).toBe(true);
    expect(marking(run, "c/err/e1")).toEqual({ executed: true, included: false, pending: false });
    // the effects of c/err/e1: the section's instance, the return excluded, the tab included
    expect(view(run).instances[S]).toMatchObject({ excluded: true });
    expect(marking(run, `${S}/fertig`).included).toBe(false);
    expect(marking(run, "c/return").included).toBe(false);
    expect(marking(run, "c/tab")).toEqual({ executed: false, included: true, pending: true });
    expect(executable(run)).toEqual(["c", "c/tab", "sperre"]);
  });

  it("refuses the error in the section when its error at the call is not executable, and changes nothing", async () => {
    const run = play(await started(CALL), ["c", "sperre"]);
    expect(marking(run, "c/err/e1").included).toBe(false);
    // the error in the section is executable on its own
    expect(executable(run)).toContain(`${S}/s/err/e1`);
    refused(run, `${S}/s/err/e1`, "not_executable");
  });

  it("does not leave the section with an error the called model handles with an error tab, although the call has c/err/e2", async () => {
    const run = accepted(accepted(await started(CALL), "c"), `${S}/s/err/e2`);
    expect(marking(run, `${S}/s/tab/e2`)).toEqual({ executed: false, included: true, pending: true });
    expect(marking(run, "c/err/e2")).toEqual({ executed: false, included: true, pending: false });
    expect(view(run).instances[S]).toMatchObject({ excluded: false });
  });
});

const NESTED = fixture("run-call-nested.xml");

describe("run: an error that leaves two sections (C 8 \"Errors\", stage by stage)", () => {
  it("executes the error at each call in the same act", async () => {
    let run = play(await started(NESTED), ["c", `${S}/d`]);
    const inner = `${S}/d/section[1]`;
    expect(marking(run, `${inner}/t`)).toEqual({ executed: false, included: true, pending: true });
    run = accepted(run, `${inner}/t/err/e1`);
    expect(marking(run, `${inner}/t/err/e1`).executed).toBe(true);
    expect(marking(run, `${S}/d/err/e1`).executed).toBe(true);
    expect(marking(run, "c/err/e1").executed).toBe(true);
    expect(view(run).instances[inner]).toMatchObject({ excluded: true });
    expect(view(run).instances[S]).toMatchObject({ excluded: true });
    expect(view(run).ended).toBe(true);
  });
});
