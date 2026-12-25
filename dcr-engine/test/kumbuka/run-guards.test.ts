// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Guards over gaps (M 5.5; engine concept 10.3, O7.9): the evaluation with
// three results, and what an undecided guard does to an act. Facts in
// docs/facts/guards.md (G-F13) and docs/facts/execution.md.

import { describe, expect, it } from "vitest";
import { evaluateKumbukaGuard, evaluateKumbukaGuardOverGaps, parseKumbukaGuard } from "../../index";
import type { GuardAssignment, VariableDomain } from "../../index";
import { fixture } from "./helpers";
import { accepted, act, executable, marking, play, refused, started, view } from "./run-helpers";

const DOMAINS: { [id: string]: VariableDomain } = {
  a: { type: "bool" },
  b: { type: "bool" },
  n: { type: "int", min: 0, max: 9 },
  e: { type: "enum", values: ["o1", "o2"] },
};

function decide(text: string, assignment: GuardAssignment) {
  const parsed = parseKumbukaGuard(text, DOMAINS);
  if (!parsed.ok) throw new Error(parsed.message);
  return evaluateKumbukaGuardOverGaps(parsed.guard, assignment);
}

const UNDECIDED = (...gaps: string[]) => ({ ok: true, value: "undecided", gaps });
const TRUE = { ok: true, value: true };
const FALSE = { ok: true, value: false };

// [guard, assignment, result]; a variable absent from the assignment is a gap
const CASES: Array<[string, GuardAssignment, object]> = [
  // && and ||: a part reading a gap makes the whole undecided ...
  ["a && b", { a: true }, UNDECIDED("b")],
  ["b && a", { a: true }, UNDECIDED("b")],
  ["a || b", { a: false }, UNDECIDED("b")],
  ["b || a", { a: false }, UNDECIDED("b")],
  // ... unless the result is fixed without it, in either order
  ["a && b", { a: false }, FALSE],
  ["b && a", { a: false }, FALSE],
  ["a || b", { a: true }, TRUE],
  ["b || a", { a: true }, TRUE],
  ["false && a", {}, FALSE],
  ["true || a", {}, TRUE],
  ["a || true", {}, TRUE],
  // !: undecided stays undecided
  ["!a", {}, UNDECIDED("a")],
  ["!!a", { a: false }, FALSE],
  // a comparison that reads a gap is undecided, whatever the other side
  ["n < 3", {}, UNDECIDED("n")],
  ["n - n = 0", {}, UNDECIDED("n")],
  ["e = 2", {}, UNDECIDED("e")],
  ["n + 1 > 1", { n: 1 }, TRUE],
  // the gaps of the undecided parts only
  ["(a && n > 1) || (b && e = 1)", { a: true, b: true }, UNDECIDED("n", "e")],
  ["(a && n > 1) || (b && e = 1)", { a: false, b: true }, UNDECIDED("e")],
  ["(a && n > 1) || (b && e = 1)", { a: false, b: true, e: 1 }, TRUE],
];

describe("guards over gaps: evaluateKumbukaGuardOverGaps (M 5.5, engine concept 10.3)", () => {
  for (const [text, assignment, result] of CASES)
    it(`${text} over ${JSON.stringify(assignment)}`, () => {
      expect(decide(text, assignment)).toEqual(result);
    });

  it("reports a value outside its domain and evaluates nothing", () => {
    expect(decide("n < 3 || a", { n: 10 })).toEqual({ ok: false, reason: "invalid", invalid: ["n"] });
  });

  it("leaves evaluateKumbukaGuard as it was: every missing variable reported, no short circuit (G-F9)", () => {
    const parsed = parseKumbukaGuard("b || true || a", DOMAINS);
    if (!parsed.ok) throw new Error(parsed.message);
    expect(evaluateKumbukaGuard(parsed.guard, {})).toEqual({ ok: false, reason: "missing", missing: ["b", "a"] });
  });
});

const RELATIONS = fixture("run-relations.xml");

describe("run: an undecided guard on an effect halts the event before it is executed (M 5.5)", () => {
  // y1 includes i3, y2 excludes e3, y3 responds to r3, y4 spawns sp, each guarded by s.on
  for (const [event, kind] of [
    ["y1", "include"],
    ["y2", "exclude"],
    ["y3", "response"],
    ["y4", "spawn"],
  ])
    it(`${kind}: the act is refused with not_executable naming the gap, nothing written, the event still executable`, async () => {
      const run = await started(RELATIONS);
      const result = refused(run, event, "not_executable");
      expect(result).toMatchObject({ gaps: ["s.on"] });
      expect(executable(run)).toContain(event);
      expect(marking(run, event).executed).toBe(false);
    });

  it("a guard fixed without the gap is decided: false && gap excludes nothing", async () => {
    const run = play(await started(RELATIONS), [["x", { go: false }], "y5"]);
    expect(marking(run, "e4").included).toBe(true);
  });

  it("a guard fixed without the gap is decided: true || gap includes", async () => {
    const run = play(await started(RELATIONS), [["x", { go: true }], "y6"]);
    expect(marking(run, "i4").included).toBe(true);
  });

  it("the act given the value is accepted once the gap is filled", async () => {
    const run = play(await started(RELATIONS), [["s", { on: true }], "y1"]);
    expect(marking(run, "i3").included).toBe(true);
    expect(act(run, "y2")).toMatchObject({ result: "accepted" });
    expect(view(accepted(run, "y2")).events["e3"].included).toBe(false);
  });
});
