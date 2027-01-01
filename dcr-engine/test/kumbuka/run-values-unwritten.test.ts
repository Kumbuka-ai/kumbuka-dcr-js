// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A name of the values of an act for which the event writes no variable. Data
// written by an event includes the outputs of an activity (M 5.4), which stand
// in k:admission; the fork does not read k:admission (fork specification 1),
// so it can neither confirm nor refuse such a name. A name without a dot is
// therefore passed over: nothing is written and the act is no mistake of the
// caller. A name with a dot stays the caller's mistake. Fixture:
// run-relations.xml, whose event x writes the variable x.go.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { act, accepted, started, values, view } from "./run-helpers";

const RELATIONS = fixture("run-relations.xml");

describe("run: a name the event writes no variable for (M 5.4, fork specification 1)", () => {
  it("passes over a name without a dot: accepted, nothing of it written, the named variable written", async () => {
    const before = values(await started(RELATIONS));
    const run = accepted(await started(RELATIONS), "x", { go: true, skonto: 3 });
    expect(values(run)).toEqual({ ...before, "x.go": true });
    expect(view(run).events["x"].executed).toBe(true);
  });

  it("passes over a name without a dot as the only value of an event that writes nothing", async () => {
    const before = values(await started(RELATIONS));
    const run = accepted(await started(RELATIONS), "z", { ergebnis: "ok" });
    expect(values(run)).toEqual(before);
    expect(view(run).events["z"].executed).toBe(true);
  });

  it("keeps a name with a dot for a variable the event does not write as value-not-written", async () => {
    const run = await started(RELATIONS);
    expect(act(run, "x", { "x.weit": true })).toMatchObject({ result: "error", error: "value-not-written", run });
  });

  it("keeps value-domain for a written variable beside a name passed over", async () => {
    const run = await started(RELATIONS);
    expect(act(run, "x", { skonto: 3, go: 1 } as never)).toMatchObject({ result: "error", error: "value-domain", run });
  });
});
