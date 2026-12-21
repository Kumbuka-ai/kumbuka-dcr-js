// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Parsing and evaluating guards on their own (FORMAT 10b, 5.3; M 4.3;
// docs/facts/guards.md): one guard per operator of the subset, each once true
// and once false, with a literal expectation.

import { describe, expect, it } from "vitest";
import { evaluateKumbukaGuard, parseKumbukaGuard } from "../../index";
import type { GuardAssignment, ParsedGuard, VariableDomain } from "../../index";

const VARIABLES: { [id: string]: VariableDomain } = {
  x___ok: { type: "bool" },
  x___farbe: { type: "enum", values: ["rot", "gruen", "blau"] },
  x___n: { type: "int", min: 0, max: 100 },
  x___m: { type: "int", min: 0, max: 100 },
  x___gross: { type: "int", min: 0, max: 999999999999999 },
};

function parsed(text: string): ParsedGuard {
  const result = parseKumbukaGuard(text, VARIABLES);
  if (!result.ok) throw new Error(result.message);
  return result.guard;
}

const evaluate = (text: string, assignment: GuardAssignment) => evaluateKumbukaGuard(parsed(text), assignment);

// operator, guard, assignment, expected value; one line per evaluation
const CASES: Array<[string, string, GuardAssignment, boolean]> = [
  ["=", "x___n = 3", { x___n: 3 }, true],
  ["=", "x___n = 3", { x___n: 4 }, false],
  ["!=", "x___n != 3", { x___n: 4 }, true],
  ["!=", "x___n != 3", { x___n: 3 }, false],
  ["<", "x___n < 3", { x___n: 2 }, true],
  ["<", "x___n < 3", { x___n: 3 }, false],
  ["<=", "x___n <= 3", { x___n: 3 }, true],
  ["<=", "x___n <= 3", { x___n: 4 }, false],
  [">", "x___n > 3", { x___n: 4 }, true],
  [">", "x___n > 3", { x___n: 3 }, false],
  [">=", "x___n >= 3", { x___n: 3 }, true],
  [">=", "x___n >= 3", { x___n: 2 }, false],
  ["&&", "x___ok && x___n = 1", { x___ok: true, x___n: 1 }, true],
  ["&&", "x___ok && x___n = 1", { x___ok: true, x___n: 2 }, false],
  ["||", "x___ok || x___n = 1", { x___ok: false, x___n: 1 }, true],
  ["||", "x___ok || x___n = 1", { x___ok: false, x___n: 2 }, false],
  ["!", "!x___ok", { x___ok: false }, true],
  ["!", "!x___ok", { x___ok: true }, false],
  ["!", "!!x___ok", { x___ok: true }, true],
  ["!", "!(x___n = 1)", { x___n: 1 }, false],
  ["+", "x___n + 2 = 5", { x___n: 3 }, true],
  ["+", "x___n + 2 = 5", { x___n: 4 }, false],
  ["-", "x___n - 2 = 1", { x___n: 3 }, true],
  ["-", "x___n - 2 = 1", { x___n: 4 }, false],
  ["-", "x___n - 1 - 1 = 1", { x___n: 3 }, true],
  ["( ) around a sum", "x___n - (2 - 1) = 2", { x___n: 3 }, true],
  ["( ) around a sum", "x___n - (2 - 1) = 2", { x___n: 1 }, false],
  ["( ) around a guard", "(x___ok || x___n = 1) && x___m = 0", { x___ok: false, x___n: 1, x___m: 0 }, true],
  ["( ) around a guard", "(x___ok || x___n = 1) && x___m = 0", { x___ok: true, x___n: 0, x___m: 1 }, false],
  ["( ) precedence", "x___ok || x___n = 1 && x___m = 0", { x___ok: true, x___n: 0, x___m: 1 }, true],
  ["true", "true", {}, true],
  ["true", "true && x___ok", { x___ok: false }, false],
  ["false", "false || x___ok", { x___ok: true }, true],
  ["false", "false", {}, false],
  ["bool variable alone", "x___ok", { x___ok: true }, true],
  ["bool variable alone", "x___ok", { x___ok: false }, false],
  ["enum against ordinal", "x___farbe = 2", { x___farbe: 2 }, true],
  ["enum against ordinal", "x___farbe = 2", { x___farbe: 3 }, false],
  ["enum against ordinal", "(x___farbe) = 1 + 1", { x___farbe: 2 }, true],
  ["int against int", "x___n < x___m", { x___n: 1, x___m: 2 }, true],
  ["int against int", "x___n < x___m", { x___n: 2, x___m: 2 }, false],
  ["int against int", "x___n + x___m = x___m + 1", { x___n: 1, x___m: 7 }, true],
];

describe("evaluating guards: every operator of the subset, once true and once false", () => {
  for (const [operator, text, assignment, expected] of CASES)
    it(`${operator}: ${text} over ${JSON.stringify(assignment)} is ${expected}`, () => {
      expect(evaluate(text, assignment)).toEqual({ ok: true, value: expected });
    });

  it("covers every operator with a true and a false evaluation", () => {
    const covered = (value: boolean) => new Set(CASES.filter((c) => c[3] === value).map((c) => c[0]));
    const operators = [
      "=", "!=", "<", "<=", ">", ">=", "&&", "||", "!", "+", "-", "( ) around a sum", "( ) around a guard",
      "true", "false", "bool variable alone", "enum against ordinal", "int against int",
    ];
    for (const op of operators) {
      expect(covered(true).has(op), `${op} true`).toBe(true);
      expect(covered(false).has(op), `${op} false`).toBe(true);
    }
  });
});

describe("evaluating guards: integers are exact", () => {
  it("compares sums above 2^53 exactly", () => {
    // 1 + 9007199254740992 = 2^53 + 1, which a double rounds to 2^53
    expect(evaluate("x___gross + 9007199254740992 > 9007199254740992", { x___gross: 1 })).toEqual({ ok: true, value: true });
    expect(1 + 9007199254740992 > 9007199254740992).toBe(false);
    expect(evaluate("x___gross + 9007199254740992 = 9007199254740992", { x___gross: 1 })).toEqual({ ok: true, value: false });
    const text = "x___gross + x___gross + 9007199254740993 = 11007199254740991";
    expect(evaluate(text, { x___gross: 999999999999999 })).toEqual({ ok: true, value: true });
    expect(evaluate(text, { x___gross: 999999999999998 })).toEqual({ ok: true, value: false });
  });

  it("compares near 10^15 with a sum above it, exactly", () => {
    const text = "x___gross + x___gross - 999999999999998 = 1000000000000000";
    expect(evaluate(text, { x___gross: 999999999999999 })).toEqual({ ok: true, value: true });
    expect(evaluate(text, { x___gross: 999999999999998 })).toEqual({ ok: true, value: false });
  });

  it("takes an int as a number or a bigint", () => {
    expect(evaluate("x___gross = 999999999999999", { x___gross: 999999999999999n })).toEqual({ ok: true, value: true });
    expect(evaluate("x___farbe = 3", { x___farbe: 3n })).toEqual({ ok: true, value: true });
  });
});

describe("evaluating guards: a missing or wrong value is reported, never evaluated", () => {
  it("reports the missing variables and does not evaluate", () => {
    expect(evaluate("x___ok && x___n = 1", { x___ok: true })).toEqual({ ok: false, reason: "missing", missing: ["x___n"] });
    expect(evaluate("x___ok || x___n = x___m", {})).toEqual({
      ok: false,
      reason: "missing",
      missing: ["x___ok", "x___n", "x___m"],
    });
    // no short circuit fills the gap: the variable the guard names is missing
    expect(evaluate("true || x___ok", {})).toEqual({ ok: false, reason: "missing", missing: ["x___ok"] });
    expect(evaluate("x___n = 1", { x___n: undefined })).toEqual({ ok: false, reason: "missing", missing: ["x___n"] });
  });

  it("reports a value outside the domain of its variable", () => {
    expect(evaluate("x___farbe = 1", { x___farbe: 4 })).toEqual({ ok: false, reason: "invalid", invalid: ["x___farbe"] });
    expect(evaluate("x___farbe = 1", { x___farbe: 0 })).toEqual({ ok: false, reason: "invalid", invalid: ["x___farbe"] });
    expect(evaluate("x___n = 1", { x___n: 1.5 })).toEqual({ ok: false, reason: "invalid", invalid: ["x___n"] });
    expect(evaluate("x___n = 1", { x___n: 101 })).toEqual({ ok: false, reason: "invalid", invalid: ["x___n"] });
    expect(evaluate("x___n = 1", { x___n: true })).toEqual({ ok: false, reason: "invalid", invalid: ["x___n"] });
    expect(evaluate("x___ok", { x___ok: 1 })).toEqual({ ok: false, reason: "invalid", invalid: ["x___ok"] });
  });
});

describe("parsing guards on their own", () => {
  it("refuses with the rule and the message check.py gives", () => {
    const refusal = (text: string) => {
      const result = parseKumbukaGuard(text, VARIABLES);
      return result.ok ? null : [result.rule, result.message];
    };
    expect(refusal("x___n")).toEqual(["G1i", "variable x___n of domain int stands alone; an int stands only in a comparison"]);
    expect(refusal("x___farbe")).toEqual(["G1e", "variable x___farbe of domain enum stands alone; an enum stands only in a comparison"]);
    expect(refusal("x___ok = 1")).toEqual(["G1b", "variable x___ok of domain bool in a comparison; a bool stands alone"]);
    expect(refusal("x___farbe + 1 = 2")).toEqual(["G1e", "an enum variable is compared only, alone, with integer literals"]);
    expect(refusal("y = 1")).toEqual(["G1v", "variable y not declared in its graph or a graph enclosing it"]);
    expect(refusal("x___n == 1")).toEqual(["G1", "unexpected '=' in a sum"]);
    expect(refusal("(" .repeat(33) + "x___ok" + ")".repeat(33))).toEqual(["G1", "nested deeper than 32 parentheses"]);
    expect(refusal("1")).toEqual(["G1", "expected a comparison, found the end"]);
  });

  it("accepts trailing spaces and spaces between tokens, and tokens without spaces", () => {
    expect(parseKumbukaGuard("x___n = 1   ", VARIABLES).ok).toBe(true);
    expect(parseKumbukaGuard("  x___n   =   1", VARIABLES).ok).toBe(true);
    expect(parseKumbukaGuard("x___n=1&&!x___ok", VARIABLES).ok).toBe(true);
  });
});
