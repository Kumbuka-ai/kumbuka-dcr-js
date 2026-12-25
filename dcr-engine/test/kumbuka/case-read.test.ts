// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The reader of the case format `kumbuka.process-case/2` (build concept 7,
// schema case-2.schema.json, the order, point 1): the layer `A` read into a
// typed case; another layer reported, not played; every breach of the rules of
// the layer `A` a typed mistake of the input, never a thrown error.
// Fixtures: cases/instances-green.json, cases/instances-trace.json,
// cases/not-layer-a.json.

import { describe, expect, it } from "vitest";
import { readCase } from "../../index";
import { fixture } from "./helpers";
import { changed } from "./case-helpers";

const GREEN = "instances-green.json";

function invalid(text: string | Uint8Array) {
  const read = readCase(text);
  if (read.ok || read.kind !== "invalid") throw new Error(`not invalid: ${JSON.stringify(read)}`);
  return read;
}

describe("case reader: the layer A", () => {
  it("reads every field the order names into a typed case", () => {
    const read = readCase(fixture(`cases/${GREEN}`));
    if (!read.ok) throw new Error(JSON.stringify(read));
    const c = read.case;
    expect(c.id).toBe("instances-green");
    expect(c.model).toBe("case-instances.xml");
    expect([...c.startValues]).toEqual([["v.note", true]]);
    expect([...c.startExpect!.variables!]).toEqual([["v.note", true], ["sys.v.started", 0]]);
    expect(c.steps).toHaveLength(7);
    expect(c.steps[2]).toEqual({
      actor: "person:anna",
      event: "v/body[1]/v/body/s",
      values: new Map([["ok", true]]),
      expect: {
        result: "accepted",
        variables: new Map([["v/body/s.ok", true]]),
        marking: new Map([["v/body[1]/v/body/s", { executed: true, pending: false }]]),
      },
    });
    expect(c.steps[6].expect).toEqual({ result: "refused", code: "run_ended" });
    expect(c.end).toEqual({ accepting: true, label: "fertig", journalContains: ["fertig", "run_ended"] });
  });

  it("reads a trace with its entries", () => {
    const read = readCase(fixture("cases/instances-trace.json"));
    if (!read.ok) throw new Error(JSON.stringify(read));
    expect(read.case.trace!.format).toBe("kumbuka.process-trace/1");
    expect(read.case.trace!.entries).toHaveLength(9);
    expect(read.case.trace!.entries[1]).toMatchObject({ step: 1, result: "refused", code: "not_executable" });
  });

  it("takes bytes as well as text", () => {
    expect(readCase(new TextEncoder().encode(fixture(`cases/${GREEN}`))).ok).toBe(true);
  });

  it("reads the tenant data of fixtures and does not use them", () => {
    expect(readCase(changed(GREEN, (c) => (c.fixtures = { tenant: { anna: "clerk" } }))).ok).toBe(true);
  });
});

describe("case reader: another layer is not played", () => {
  it("reports layers A+B as not layer A, with its own result", () => {
    expect(readCase(fixture("cases/not-layer-a.json"))).toMatchObject({ ok: false, kind: "not-layer-a", layers: "A+B", id: "instances-layer-b" });
  });

  it("reports A+B+C as not layer A", () => {
    expect(readCase(changed(GREEN, (c) => (c.layers = "A+B+C")))).toMatchObject({ ok: false, kind: "not-layer-a", layers: "A+B+C" });
  });

  it("counts a case without the field layers as A+B+C", () => {
    expect(readCase(changed(GREEN, (c) => delete c.layers))).toMatchObject({ ok: false, kind: "not-layer-a", layers: "A+B+C" });
  });

  it("refuses a value of layers the schema does not name", () => {
    expect(invalid(changed(GREEN, (c) => (c.layers = "B")))).toMatchObject({ rule: "case-field", path: "/layers" });
  });

});

describe("case reader: the rules of the layer A (build concept 7)", () => {
  for (const kind of ["tick", "ask", "fault", "resolve", "pause", "resume"])
    it(`refuses a step ${kind}`, () => {
      const text = changed(GREEN, (c) => c.steps.splice(1, 0, { [kind]: "2027-01-04T09:00:00Z" }));
      expect(invalid(text)).toMatchObject({ rule: "case-step-kind", path: `/steps/1/${kind}` });
    });

  it("refuses an act.task", () => {
    expect(invalid(changed(GREEN, (c) => (c.steps[1].act.task = "t1")))).toMatchObject({ rule: "case-task", path: "/steps/1/act/task" });
  });

  it("refuses expect.tasks", () => {
    const text = changed(GREEN, (c) => (c.steps[1].expect.tasks = [{ id: "t1", event: "v/spawn", executor: "engine" }]));
    expect(invalid(text)).toMatchObject({ rule: "case-task", path: "/steps/1/expect/tasks" });
  });

  it("refuses an act.question: the layer A has no ask that opens one", () => {
    expect(invalid(changed(GREEN, (c) => (c.steps[1].act.question = "q1")))).toMatchObject({ rule: "case-question", path: "/steps/1/act/question" });
  });

  it("refuses a code other than not_executable and run_ended, in a step, at the start and in a trace", () => {
    expect(invalid(changed(GREEN, (c) => (c.steps[0].expect.code = "not_permitted")))).toMatchObject({ rule: "case-code", path: "/steps/0/expect/code" });
    const start = changed(GREEN, (c) => Object.assign(c.start.expect, { result: "refused", code: "late_act" }));
    expect(invalid(start)).toMatchObject({ rule: "case-code", path: "/start/expect/code" });
    const trace = changed("instances-trace.json", (c) => (c.trace.entries[1].code = "held"));
    expect(invalid(trace)).toMatchObject({ rule: "case-code", path: "/trace/entries/1/code" });
  });

  it("refuses an unknown field, at the top, in an act, in an expect, in a marking entry, in end and in a trace entry", () => {
    expect(invalid(changed(GREEN, (c) => (c.comment = "x")))).toMatchObject({ rule: "case-unknown-field", path: "/comment" });
    expect(invalid(changed(GREEN, (c) => (c.steps[0].act.when = "now")))).toMatchObject({ rule: "case-unknown-field", path: "/steps/0/act/when" });
    expect(invalid(changed(GREEN, (c) => (c.steps[0].expect.journal = [])))).toMatchObject({ rule: "case-unknown-field", path: "/steps/0/expect/journal" });
    const marking = changed(GREEN, (c) => (c.steps[1].expect.marking["v/body"].open = true));
    expect(invalid(marking)).toMatchObject({ rule: "case-unknown-field", path: "/steps/1/expect/marking/v/body/open" });
    expect(invalid(changed(GREEN, (c) => (c.end.tasks = [])))).toMatchObject({ rule: "case-unknown-field", path: "/end/tasks" });
    const trace = changed("instances-trace.json", (c) => (c.trace.entries[0].ended = false));
    expect(invalid(trace)).toMatchObject({ rule: "case-unknown-field", path: "/trace/entries/0/ended" });
  });
});

describe("case reader: the form of the fields", () => {
  it("refuses a file above the size limit of 1 MiB, before it parses it", () => {
    const text = fixture(`cases/${GREEN}`);
    const big = text.replace(/\}\s*$/, `, "pad": "${"x".repeat(1024 * 1024)}"}`);
    expect(invalid(big)).toMatchObject({ rule: "case-size" });
    // no JSON at all: a parse before the size check would give case-json
    expect(invalid("{" + " ".repeat(1024 * 1024))).toMatchObject({ rule: "case-size" });
    // at the limit the parse decides
    expect(invalid("{" + " ".repeat(1024 * 1024 - 1))).toMatchObject({ rule: "case-json" });
  });

  it("refuses a file that is no UTF-8, no JSON, or no object", () => {
    expect(invalid(new Uint8Array([0x7b, 0xff, 0x7d]))).toMatchObject({ rule: "case-encoding" });
    expect(invalid("{")).toMatchObject({ rule: "case-json" });
    expect(invalid("[]")).toMatchObject({ rule: "case-json" });
  });

  it("refuses another format", () => {
    expect(invalid(changed(GREEN, (c) => (c.format = "kumbuka.process-case/1")))).toMatchObject({ rule: "case-format" });
  });

  it("refuses a missing or mistyped field, and an address, actor or name outside its pattern", () => {
    expect(invalid(changed(GREEN, (c) => delete c.steps))).toMatchObject({ rule: "case-field", path: "/steps" });
    expect(invalid(changed(GREEN, (c) => (c.steps[0].act.event = "V/x")))).toMatchObject({ rule: "case-field", path: "/steps/0/act/event" });
    expect(invalid(changed(GREEN, (c) => (c.steps[0].act.actor = "robot")))).toMatchObject({ rule: "case-field", path: "/steps/0/act/actor" });
    expect(invalid(changed(GREEN, (c) => (c.start.expect.variables = { __proto__x: 1 })))).toMatchObject({ rule: "case-field" });
    expect(invalid(changed(GREEN, (c) => (c.steps[1].expect.marking["v/body"] = {})))).toMatchObject({ rule: "case-field" });
    expect(invalid(changed(GREEN, (c) => (c.end.accepting = "yes")))).toMatchObject({ rule: "case-field", path: "/end/accepting" });
  });

  it("refuses a code without the result refused, and a trace entry whose code does not go with its result", () => {
    expect(invalid(changed(GREEN, (c) => (c.steps[0].expect.result = "accepted")))).toMatchObject({ rule: "case-field", path: "/steps/0/expect/code" });
    const trace = changed("instances-trace.json", (c) => delete c.trace.entries[1].code);
    expect(invalid(trace)).toMatchObject({ rule: "case-field", path: "/trace/entries/1/code" });
  });

  it("refuses a trace entry without all three fields of a marking", () => {
    const trace = changed("instances-trace.json", (c) => delete c.trace.entries[0].marking.v.pending);
    expect(invalid(trace)).toMatchObject({ rule: "case-field", path: "/trace/entries/0/marking/v/pending" });
  });
});
