// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The case runner (the order, point 2): a case of the layer `A` played against
// an imported graph in the profile `graph`; an `expect` checks only what it
// names (M 12, open test); every field of point 2 green once and with exactly
// one deviation once; end.label and end.journalContains not measured.
// Expectations come from the case fixture (written by hand from M 4.3, 4.4,
// 5.4, 5.6) or are literals here. Fixtures: case-instances.xml,
// cases/instances-green.json.

import { describe, expect, it } from "vitest";
import { changed, played, playedOk } from "./case-helpers";
import { fixture } from "./helpers";

const GREEN = "instances-green.json";
const MODEL = "case-instances.xml";

const deviations = async (text: string) => (await playedOk(text, MODEL)).deviations;

describe("case runner: a green case names every field of point 2", () => {
  it("plays start values, start.expect, result, code, variables, marking and end.accepting without a deviation", async () => {
    const result = await playedOk(fixture(`cases/${GREEN}`), MODEL);
    expect(result.deviations).toEqual([]);
    expect(result.green).toBe(true);
    expect(result.trace.entries.map((e) => e.result)).toEqual(["refused", "accepted", "accepted", "accepted", "accepted", "accepted", "refused"]);
  });

  it("checks of a marking only the fields the expect names (open test, M 12)", async () => {
    // step 4 names `included` of v/body[1]/v/body/s alone, which is executed by then
    const result = await playedOk(fixture(`cases/${GREEN}`), MODEL);
    expect(result.trace.entries[4].marking["v/body[1]/v/body/s"]).toEqual({ executed: true, included: false, pending: false });
    expect(result.deviations).toEqual([]);
  });

  it("is indifferent to events and variables the case does not name", async () => {
    // the case names neither v/stop nor v/body/deep, nor sys.v.length
    expect(await deviations(changed(GREEN, (c) => delete c.steps[3].expect.variables))).toEqual([]);
  });

  it("reads the actor and does not check it (profile graph)", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.steps[1].act.actor = "channel:erp")))).toEqual([]);
  });

  it("names a variable of an instance where exactly one instance holds it", async () => {
    // v/body/s.ok is held by v/body[1] alone (M 4.3: a variable of the template, in its instance)
    expect(await deviations(changed(GREEN, (c) => (c.steps[3].expect.variables["v/body/s.ok"] = true)))).toEqual([]);
  });
});

describe("case runner: exactly one deviation per field", () => {
  it("result", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.steps[5].expect.result = "refused")))).toEqual([
      { step: 5, field: "result", expected: "refused", observed: "accepted" },
    ]);
  });

  it("code", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.steps[6].expect.code = "not_executable")))).toEqual([
      { step: 6, field: "code", expected: "not_executable", observed: "run_ended" },
    ]);
  });

  it("variables", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.steps[1].expect.variables["sys.v.started"] = 2)))).toEqual([
      { step: 1, field: "variables.sys.v.started", expected: "2", observed: "1" },
    ]);
  });

  it("variables: a gap is unequal to every value named", async () => {
    // after v/spawn, v/body/s.ok of the new instance is a gap (M 4.3, 5.4)
    expect(await deviations(changed(GREEN, (c) => (c.steps[1].expect.variables["v/body/s.ok"] = false)))).toEqual([
      { step: 1, field: "variables.v/body/s.ok", expected: "false", observed: "gap" },
    ]);
  });

  it("variables: a name no instance holds", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.steps[1].expect.variables["v.other"] = true)))).toEqual([
      { step: 1, field: "variables.v.other", expected: "true", observed: "held by no instance" },
    ]);
  });

  it("marking", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.steps[2].expect.marking["v/body[1]/v/body/s"].executed = false)))).toEqual([
      { step: 2, field: "marking.v/body[1]/v/body/s.executed", expected: "false", observed: "true" },
    ]);
  });

  it("marking: an instance address of an instance the run does not hold", async () => {
    const d = await deviations(changed(GREEN, (c) => (c.steps[1].expect.marking["v/body[2]/v/body/s"] = { included: true })));
    expect(d).toEqual([{ step: 1, field: "marking.v/body[2]/v/body/s", expected: '{"included":true}', observed: "absent (no such instance in the run)" }]);
  });

  it("start.expect", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.start.expect.variables["v.note"] = false)))).toEqual([
      { step: "start", field: "variables.v.note", expected: "false", observed: "true" },
    ]);
  });

  it("end.accepting", async () => {
    expect(await deviations(changed(GREEN, (c) => (c.end.accepting = false)))).toEqual([
      { step: "end", field: "end.accepting", expected: "false", observed: "true" },
    ]);
  });

  it("an act whose address does not resolve along the structure: a deviation with the typed result of part 1", async () => {
    // v/body/s without the ordinal of its instance (M 4.4)
    const d = await deviations(changed(GREEN, (c) => (c.steps[0].act.event = "v/body/s")));
    expect(d).toHaveLength(2);
    expect(d[0]).toMatchObject({ step: 0, field: "result", expected: "refused" });
    expect(d[0].observed).toMatch(/^error \(address-invalid: /);
    // the step names a code as well, and an error has none
    expect(d[1]).toEqual({ step: 0, field: "code", expected: "not_executable", observed: "none" });
  });

  it("an error is a deviation even where the step names no expect", async () => {
    const d = await deviations(changed(GREEN, (c) => (c.steps[0] = { act: { actor: "engine", event: "nirgends" } })));
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ step: 0, field: "result", expected: "accepted or refused" });
    expect(d[0].observed).toMatch(/^error \(event-unknown: /);
  });
});

describe("case runner: end.label and end.journalContains are not measured", () => {
  it("reports both as not measured, never as a deviation and never as met", async () => {
    const result = await playedOk(fixture(`cases/${GREEN}`), MODEL);
    expect(result.notMeasured.map((n) => n.field)).toEqual(["end.label", "end.journalContains"]);
    expect(result.deviations.filter((d) => d.field.startsWith("end."))).toEqual([]);
  });

  it("reports them so whatever they name: a label the run cannot have reached changes nothing", async () => {
    const result = await playedOk(changed(GREEN, (c) => Object.assign(c.end, { label: "nie", journalContains: ["v/body[9]/v/body/s"] })), MODEL);
    expect(result.green).toBe(true);
    expect(result.notMeasured.map((n) => n.field)).toEqual(["end.label", "end.journalContains"]);
  });

  it("reports nothing when the case names neither", async () => {
    const result = await playedOk(changed(GREEN, (c) => (c.end = { accepting: true })), MODEL);
    expect(result.notMeasured).toEqual([]);
  });
});

describe("case runner: the start", () => {
  it("gives the refused start with the findings of part 1, not a crash", async () => {
    // `constructor` is no declared variable, and is looked up as an own name only
    const result = await played(changed(GREEN, (c) => (c.start.values = { constructor: true })), MODEL);
    expect(result).toMatchObject({ ok: false, kind: "start-refused", findings: [{ rule: "start-value-unknown", variable: "constructor" }] });
  });
});
