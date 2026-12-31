// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A forced exit thrown as error leaves the section of a call like any other
// error (C 12 "Reserved codes": "Otherwise both are error events like any
// other ...: the handling below applies to them unchanged"; C 8 "Errors"): the
// act on `s/forced` in the called model executes `c/err/forced_exit` at the
// call in the same act. Fixture: run-call-forced.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { accepted, executable, marking, play, refused, started, view } from "./run-helpers";

const FORCED = fixture("run-call-forced.xml");
const S = "c/section[1]";

describe("run: a forced exit as error that leaves a section (C 12, C 8)", () => {
  it("executes c/err/forced_exit at the call in the same act as s/forced", async () => {
    const run = accepted(accepted(await started(FORCED), "c"), `${S}/s/forced`);
    expect(marking(run, `${S}/s/forced`).executed).toBe(true);
    expect(marking(run, "c/err/forced_exit")).toEqual({ executed: true, included: false, pending: false });
    // the effects of c/err/forced_exit: the section's instance, the return excluded, the tab included
    expect(view(run).instances[S]).toMatchObject({ excluded: true });
    expect(marking(run, "c/return").included).toBe(false);
    expect(marking(run, "c/tab")).toEqual({ executed: false, included: true, pending: true });
    expect(executable(run)).toEqual(["c", "c/tab", "sperre"]);
  });

  it("refuses s/forced when c/err/forced_exit is not executable, and changes nothing", async () => {
    const run = play(await started(FORCED), ["c", "sperre"]);
    expect(executable(run)).toContain(`${S}/s/forced`);
    refused(run, `${S}/s/forced`, "not_executable");
  });
});
