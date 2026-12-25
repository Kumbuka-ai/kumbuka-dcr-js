// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The trace `kumbuka.process-trace/1` (build concept 7; the order, point 3):
// one entry per step with the result, the executable events as the view gives
// them, and the marking by reading k - every declared event and sub-process at
// its instance address in every instance, ended and excluded ones included.
// An expected trace is compared whole. The expected trace of
// cases/instances-trace.json is written by hand from M 4.4, 5.4, 5.6 and C 0
// R6; the literals here come from the same sections. Fixture: run-instances.xml.

import { describe, expect, it } from "vitest";
import { changed, caseJson, playedOk } from "./case-helpers";
import { fixture } from "./helpers";

const TRACE = "instances-trace.json";
const MODEL = "run-instances.xml";

const observed = async () => (await playedOk(fixture(`cases/${TRACE}`), MODEL)).trace;

describe("trace: compared whole", () => {
  it("equal: the observed trace is the expected one, entry for entry", async () => {
    const result = await playedOk(fixture(`cases/${TRACE}`), MODEL);
    expect(result.deviations).toEqual([]);
    expect(result.trace.entries).toHaveLength(9);
  });

  it("a difference in result", async () => {
    const result = await playedOk(changed(TRACE, (c) => Object.assign(c.trace.entries[0], { result: "refused", code: "not_executable" })), MODEL);
    expect(result.deviations).toEqual([
      { step: 0, field: "trace.result", expected: "refused", observed: "accepted" },
      { step: 0, field: "trace.code", expected: "not_executable", observed: "none" },
    ]);
  });

  it("a difference in code", async () => {
    const result = await playedOk(changed(TRACE, (c) => (c.trace.entries[8].code = "not_executable")), MODEL);
    expect(result.deviations).toEqual([{ step: 8, field: "trace.code", expected: "not_executable", observed: "run_ended" }]);
  });

  it("a difference in executable, compared as an ordered list", async () => {
    const result = await playedOk(changed(TRACE, (c) => c.trace.entries[6].executable.reverse()), MODEL);
    expect(result.deviations).toEqual([
      {
        step: 6,
        field: "trace.executable",
        expected: '["v/stop","v/spawn","v","fertig"]',
        observed: '["fertig","v","v/spawn","v/stop"]',
      },
    ]);
  });

  it("a difference in marking, the key order of no account", async () => {
    const result = await playedOk(
      changed(TRACE, (c) => {
        const m = c.trace.entries[6].marking;
        // reversed key order, and one field changed
        const keys = Object.keys(m).reverse();
        c.trace.entries[6].marking = Object.fromEntries(keys.map((k) => [k, m[k]]));
        c.trace.entries[6].marking["v/body[2]/v/body/sub[1]/v/body/sub/x"].included = true;
      }),
      MODEL
    );
    expect(result.deviations).toEqual([
      { step: 6, field: "trace.marking.v/body[2]/v/body/sub[1]/v/body/sub/x.included", expected: "true", observed: "false" },
    ]);
  });

  it("an address the trace lacks and one it has too many, and an entry too few", async () => {
    const result = await playedOk(
      changed(TRACE, (c) => {
        delete c.trace.entries[2].marking["v/body"];
        c.trace.entries[2].marking["v/body[2]/v/body/s"] = { executed: false, included: true, pending: true };
        c.trace.entries.pop();
      }),
      MODEL
    );
    expect(result.deviations).toEqual([
      { step: 2, field: "trace.marking.v/body[2]/v/body/s", expected: '{"executed":false,"included":true,"pending":true}', observed: "absent" },
      { step: 2, field: "trace.marking.v/body", expected: "absent", observed: '{"executed":false,"included":true,"pending":true}' },
      { step: 8, field: "trace.entries", expected: "no entry", observed: "an entry" },
    ]);
  });
});

describe("trace: reading k", () => {
  it("holds an excluded instance, an ended one and a nested one with all their events and sub-processes", async () => {
    // after v/stop (step 6): v/body[1] had ended, v/body[2] ran with a nested
    // instance of v/body/sub; all three are excluded and stay in the trace
    const m = (await observed()).entries[6].marking;
    expect(Object.keys(m).sort()).toEqual([
      "fertig",
      "v",
      "v/body",
      "v/body[1]/v/body/deep",
      "v/body[1]/v/body/end",
      "v/body[1]/v/body/s",
      "v/body[1]/v/body/sub",
      "v/body[2]/v/body/deep",
      "v/body[2]/v/body/end",
      "v/body[2]/v/body/s",
      "v/body[2]/v/body/sub",
      "v/body[2]/v/body/sub[1]/v/body/sub/x",
      "v/spawn",
      "v/stop",
    ]);
    // the ended instance: executed stays, included is gone (M 4.4, C 0 R6)
    expect(m["v/body[1]/v/body/end"]).toEqual({ executed: true, included: false, pending: false });
    // the excluded nested instance: its pending event stays pending, excluded
    expect(m["v/body[2]/v/body/sub[1]/v/body/sub/x"]).toEqual({ executed: false, included: false, pending: true });
  });

  it("gives a sub-process its marking as an event of its graph, at its address without an ordinal", async () => {
    const t = await observed();
    // pending while an instance does not accept, executed once one has accepted (M 4.4)
    expect(t.entries[0].marking["v/body"]).toEqual({ executed: false, included: true, pending: true });
    expect(t.entries[3].marking["v/body"]).toEqual({ executed: true, included: true, pending: false });
    // a sub-process in an instance: v/body/sub of v/body[2], pending while its instance runs
    expect(t.entries[5].marking["v/body[2]/v/body/sub"]).toEqual({ executed: false, included: true, pending: true });
    // excluding its enclosing instance leaves it included and not pending (M 4.4)
    expect(t.entries[6].marking["v/body[2]/v/body/sub"]).toEqual({ executed: false, included: true, pending: false });
  });

  it("takes the executable events from the view: none after the end, though events stay included", async () => {
    const t = await observed();
    expect(t.entries[7].executable).toEqual([]);
    expect(t.entries[7].marking.v).toEqual({ executed: false, included: true, pending: false });
    // the excluded instances offer nothing, the main graph does
    expect(t.entries[6].executable).toEqual(["fertig", "v", "v/spawn", "v/stop"]);
  });

  it("writes an entry per step from 0, and a code only for a refusal", async () => {
    const t = await observed();
    expect(t.entries.map((e) => e.step)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(t.entries.map((e) => e.code)).toEqual([undefined, "not_executable", undefined, undefined, undefined, undefined, undefined, undefined, "run_ended"]);
  });

  it("is the expected trace of the fixture, also read back from the case file", async () => {
    expect(JSON.parse(JSON.stringify((await observed()).entries))).toEqual(caseJson(TRACE).trace.entries);
  });
});
