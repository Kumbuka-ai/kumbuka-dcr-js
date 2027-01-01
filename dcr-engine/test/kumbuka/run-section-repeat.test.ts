// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A section has no bound of its own (FORMAT 5.1, row subProcess: k:max
// optional, k:multiplicity="section" without a bound): a call stays executable
// after it is executed (M 2: an executed event stays executable while it is
// included and nothing holds it), and its second execution spawns a second
// instance of the section, since every retry of a section is a new instance
// of a sub-process (M 4.4; C 8 `b =>> b/section`). Fixture: run-call.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { accepted, executable, marking, started, subMarking, view } from "./run-helpers";

const CALL = fixture("run-call.xml");

describe("run: a call executed twice (M 2, M 4.4, C 8)", () => {
  it("stays executable after its execution", async () => {
    const run = accepted(await started(CALL), "c");
    expect(marking(run, "c")).toEqual({ executed: true, included: true, pending: false });
    expect(executable(run)).toContain("c");
  });

  it("spawns a second instance of the section on its second execution, the first one kept", async () => {
    const run = accepted(accepted(await started(CALL), "c"), "c");
    expect(Object.keys(view(run).instances).filter((a) => a.startsWith("c/section[")).sort()).toEqual(["c/section[1]", "c/section[2]"]);
    expect(marking(run, "c/section[1]/s")).toEqual({ executed: false, included: true, pending: true });
    expect(marking(run, "c/section[2]/s")).toEqual({ executed: false, included: true, pending: true });
    expect(subMarking(run, "c/section")).toEqual({ executed: false, included: true, pending: true });
  });
});
