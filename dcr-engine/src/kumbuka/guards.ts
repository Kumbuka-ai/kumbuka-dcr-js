// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Guards of a Kumbuka model (FORMAT 10b, 5.3; M 4.3): the parser of the guard
// grammar with the domain rules G1 to G1e, and the evaluation of a parsed guard
// over an assignment of its variables. The parser follows the recursive descent
// of the reference checker of the format (check.py, class Guard) step for step,
// so that a guard is refused under the same rule; facts in docs/facts/guards.md.

import type { VariableDomain } from "./types";

export type GuardRule = "G1" | "G1v" | "G1b" | "G1i" | "G1e";

export type Relop = "=" | "!=" | "<" | "<=" | ">" | ">=";

// a sum: integers and int or enum variables, with + and - (left-associative)
export type SumNode =
  | { kind: "integer"; value: bigint }
  | { kind: "variable"; variable: string }
  | { kind: "add" | "subtract"; left: SumNode; right: SumNode };

export type GuardNode =
  | { kind: "constant"; value: boolean }
  // a bool variable standing alone
  | { kind: "variable"; variable: string }
  | { kind: "not"; operand: GuardNode }
  | { kind: "and" | "or"; operands: GuardNode[] }
  | { kind: "compare"; op: Relop; left: SumNode; right: SumNode };

export interface ParsedGuard {
  // the guard as written in the model document
  text: string;
  root: GuardNode;
  // every variable the guard names, in the order of first mention, with its
  // domain; an object without prototype, so that a variable may be called
  // `constructor` or `__proto__` like any other name
  variables: { [id: string]: VariableDomain };
}

// a refusal names its rule; a G1v refusal also the undeclared name
export type GuardParse =
  | { ok: true; guard: ParsedGuard }
  | { ok: false; rule: GuardRule; message: string; variable?: string };

export const MAX_GUARD_DEPTH = 32;

const COMPARE = ["=", "!=", "<", "<=", ">", ">="];
const IDENTIFIER = /^[a-z][a-z0-9_]*$/;
// a token after any number of spaces (U+0020 only: a tab or a line break is no separator)
const LEXEME = / *(\|\||&&|!=|<=|>=|[=<>!()+\-]|[0-9]+|[a-z][a-z0-9_]*)/y;

// A name is read only as an own property, so that a key from the model
// document never finds an inherited member: of the names of Object.prototype,
// `constructor` is an identifier of the grammar (FORMAT 10b) and a variable
// like any other; `toString`, `__proto__` and the others are no identifiers
// (upper-case letter, leading `_`) and never reach a lookup from a guard.
export function ownValue<T>(record: { [name: string]: T }, name: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, name) ? record[name] : undefined;
}

// a record without prototype from its entries, in their order
export function ownRecord<T>(entries: Iterable<[string, T]>): { [name: string]: T } {
  const record: { [name: string]: T } = Object.create(null);
  for (const [name, value] of entries) record[name] = value;
  return record;
}

class GuardError extends Error {
  constructor(readonly rule: GuardRule, message: string, readonly variable?: string) {
    super(message);
  }
}

// the repr() of a Python string, as check.py writes a guard into its message
export function pythonRepr(s: string): string {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (ch === "\\") out += "\\\\";
    else if (ch === quote) out += "\\" + ch;
    else if (ch === "\t") out += "\\t";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (code < 0x20 || code === 0x7f) out += "\\x" + code.toString(16).padStart(2, "0");
    else out += ch;
  }
  return quote + out + quote;
}

type Kind = VariableDomain["type"] | "int-literal" | "paren";

class Parser {
  private toks: string[] = [];
  private i = 0;
  private depth = -1;
  readonly used = new Map<string, VariableDomain>();

  constructor(text: string, private readonly domains: { [id: string]: VariableDomain }) {
    text = text.replace(/ +$/, "");
    let pos = 0;
    while (pos < text.length) {
      LEXEME.lastIndex = pos;
      const m = LEXEME.exec(text);
      if (!m || LEXEME.lastIndex === pos)
        throw new GuardError("G1", `unexpected character at ${pos}: ${pythonRepr(text.slice(pos, pos + 10))}`);
      this.toks.push(m[1]);
      pos = LEXEME.lastIndex;
    }
  }

  private peek(): string | undefined {
    return this.toks[this.i];
  }

  private take(want?: string): string {
    const t = this.peek();
    if (t === undefined || (want !== undefined && t !== want))
      throw new GuardError("G1", `expected ${want ?? "a term"}, found ${t ?? "the end"}`);
    this.i++;
    return t;
  }

  parse(): GuardNode {
    const root = this.disjunction();
    if (this.peek() !== undefined) throw new GuardError("G1", `unexpected ${pythonRepr(this.peek()!)}`);
    return root;
  }

  private deeper() {
    this.depth++;
    if (this.depth > MAX_GUARD_DEPTH) throw new GuardError("G1", `nested deeper than ${MAX_GUARD_DEPTH} parentheses`);
  }

  private disjunction(): GuardNode {
    this.deeper();
    const operands = [this.conjunction()];
    while (this.peek() === "||") {
      this.take();
      operands.push(this.conjunction());
    }
    this.depth--;
    return operands.length === 1 ? operands[0] : { kind: "or", operands };
  }

  private conjunction(): GuardNode {
    const operands = [this.unary()];
    while (this.peek() === "&&") {
      this.take();
      operands.push(this.unary());
    }
    return operands.length === 1 ? operands[0] : { kind: "and", operands };
  }

  private variable(t: string): VariableDomain {
    const domain = ownValue(this.domains, t);
    if (domain === undefined) throw new GuardError("G1v", `variable ${t} not declared in its graph or a graph enclosing it`, t);
    if (!this.used.has(t)) this.used.set(t, domain);
    return domain;
  }

  // negations are counted, not recursed into, as check.py counts them
  private unary(): GuardNode {
    let negations = 0;
    while (this.peek() === "!") {
      this.take();
      negations++;
    }
    let node = this.positive();
    for (let n = 0; n < negations; n++) node = { kind: "not", operand: node };
    return node;
  }

  private positive(): GuardNode {
    const t = this.peek();
    if (t === "true" || t === "false") {
      this.take();
      return { kind: "constant", value: t === "true" };
    }
    if (t === "(") {
      // a parenthesised guard, or the start of a comparison over a parenthesised sum
      const save = this.i;
      const depth = this.depth;
      const used = new Set(this.used.keys());
      try {
        this.take("(");
        const inner = this.disjunction();
        this.take(")");
        const next = this.peek();
        if (next === undefined || !(COMPARE.includes(next) || next === "+" || next === "-")) return inner;
      } catch (e) {
        if (!(e instanceof GuardError) || e.message.includes("nested deeper")) throw e;
      }
      this.i = save;
      this.depth = depth;
      for (const k of [...this.used.keys()]) if (!used.has(k)) this.used.delete(k);
      return this.comparison();
    }
    if (t !== undefined && IDENTIFIER.test(t)) {
      const next = this.toks[this.i + 1];
      if (next === undefined || !(COMPARE.includes(next) || next === "+" || next === "-")) {
        this.take();
        const domain = this.variable(t);
        if (domain.type === "int")
          throw new GuardError("G1i", `variable ${t} of domain int stands alone; an int stands only in a comparison`);
        if (domain.type === "enum")
          throw new GuardError("G1e", `variable ${t} of domain enum stands alone; an enum stands only in a comparison`);
        return { kind: "variable", variable: t };
      }
    }
    return this.comparison();
  }

  private comparison(): GuardNode {
    const [leftKinds, left] = this.sum();
    const op = this.peek();
    if (op === undefined || !COMPARE.includes(op)) throw new GuardError("G1", `expected a comparison, found ${op ?? "the end"}`);
    this.take();
    const [rightKinds, right] = this.sum();
    // an enum is compared only as itself (parentheses allowed) with an
    // expression of integer literals (FORMAT 5.3, 10b)
    for (const [a, b] of [
      [leftKinds, rightKinds],
      [rightKinds, leftKinds],
    ]) {
      const a_ = a.filter((k) => k !== "paren");
      const b_ = b.filter((k) => k !== "paren");
      if (a_.includes("enum") && !(a_.length === 1 && b_.length > 0 && b_.every((k) => k === "int-literal")))
        throw new GuardError("G1e", "an enum variable is compared only, alone, with integer literals");
    }
    return { kind: "compare", op: op as Relop, left, right };
  }

  private sum(): [Kind[], SumNode] {
    let [kinds, node] = this.term();
    while (this.peek() === "+" || this.peek() === "-") {
      const op = this.take();
      const [k, right] = this.term();
      kinds = kinds.concat(k);
      node = { kind: op === "+" ? "add" : "subtract", left: node, right };
    }
    return [kinds, node];
  }

  private term(): [Kind[], SumNode] {
    const t = this.take();
    if (t === "(") {
      this.deeper();
      const [kinds, node] = this.sum();
      this.take(")");
      this.depth--;
      return [[...kinds, "paren"], node];
    }
    if (/^[0-9]+$/.test(t)) return [["int-literal"], { kind: "integer", value: BigInt(t) }];
    if (IDENTIFIER.test(t) && t !== "true" && t !== "false") {
      const domain = this.variable(t);
      if (domain.type === "bool")
        throw new GuardError("G1b", `variable ${t} of domain bool in a comparison; a bool stands alone`);
      return [[domain.type], { kind: "variable", variable: t }];
    }
    throw new GuardError("G1", `unexpected ${pythonRepr(t)} in a sum`);
  }
}

// Parses a guard over the variables it may read (its own graph and the graphs
// enclosing it within the same model, keyed by portal identifier).
export function parseKumbukaGuard(text: string, variables: { [id: string]: VariableDomain }): GuardParse {
  try {
    const parser = new Parser(text, variables);
    const root = parser.parse();
    return { ok: true, guard: { text, root, variables: ownRecord(parser.used) } };
  } catch (e) {
    if (!(e instanceof GuardError)) throw e;
    return { ok: false, rule: e.rule, message: e.message, ...(e.variable !== undefined ? { variable: e.variable } : {}) };
  }
}

// The guard with every variable renamed, for a guard of a model placed at a call.
export function renameGuardVariables(guard: ParsedGuard, rename: (id: string) => string): ParsedGuard {
  const sum = (n: SumNode): SumNode =>
    n.kind === "integer" ? n : n.kind === "variable" ? { ...n, variable: rename(n.variable) } : { ...n, left: sum(n.left), right: sum(n.right) };
  const node = (n: GuardNode): GuardNode => {
    switch (n.kind) {
      case "constant":
        return n;
      case "variable":
        return { ...n, variable: rename(n.variable) };
      case "not":
        return { ...n, operand: node(n.operand) };
      case "and":
      case "or":
        return { ...n, operands: n.operands.map(node) };
      case "compare":
        return { ...n, left: sum(n.left), right: sum(n.right) };
    }
  };
  const variables = ownRecord(Object.entries(guard.variables).map(([id, domain]): [string, VariableDomain] => [rename(id), domain]));
  return { text: guard.text, root: node(guard.root), variables };
}

// ---------- evaluation ----------

// a value of the domain of a variable: bool a boolean, enum the ordinal of the
// key from 1 in the order of k:values, int an integer (number or bigint)
export type GuardValue = boolean | number | bigint;

export type GuardAssignment = { [variable: string]: GuardValue | undefined };

export type GuardEvaluation =
  | { ok: true; value: boolean }
  // a variable the guard names has no value in the assignment: not evaluated
  | { ok: false; reason: "missing"; missing: string[] }
  // a value is not of the domain of its variable: not evaluated
  | { ok: false; reason: "invalid"; invalid: string[] };

// The evaluation over gaps (M 5.5; engine concept 10.3): a variable without a
// value is a gap, and a guard that needs it is undecided; `gaps` names the
// variables read as gaps in the parts that left it undecided.
export type GuardDecision =
  | { ok: true; value: boolean }
  | { ok: true; value: "undecided"; gaps: string[] }
  | { ok: false; reason: "invalid"; invalid: string[] };

const integer = (v: GuardValue): bigint | null =>
  typeof v === "bigint" ? v : typeof v === "number" && Number.isSafeInteger(v) ? BigInt(v) : null;

function inDomain(value: GuardValue, domain: VariableDomain): boolean {
  if (domain.type === "bool") return typeof value === "boolean";
  const n = integer(value);
  if (n === null) return false;
  if (domain.type === "enum") return n >= 1n && n <= BigInt(domain.values.length);
  return n >= BigInt(domain.min) && n <= BigInt(domain.max);
}

// the result of a part: a value, or undefined with the gaps it read
interface Part<T> {
  value: T | undefined;
  gaps: string[];
}

const union = (parts: Array<Part<unknown>>) => [...new Set(parts.flatMap((p) => p.gaps))];

// The one evaluation of the operators. `read` gives the value of a variable, or
// undefined for a gap. A comparison that reads a gap is undecided; in `&&`,
// `||` and `!` an undecided part makes the whole undecided unless the result
// is fixed without it (`false && x` is false, `true || x` true, whatever the
// order of the parts). Without gaps this is the two-valued evaluation.
function evaluateNode(root: GuardNode, read: (variable: string) => GuardValue | undefined): Part<boolean> {
  const sum = (n: SumNode): Part<bigint> => {
    switch (n.kind) {
      case "integer":
        return { value: n.value, gaps: [] };
      case "variable": {
        const v = read(n.variable);
        return v === undefined ? { value: undefined, gaps: [n.variable] } : { value: integer(v)!, gaps: [] };
      }
      case "add":
      case "subtract": {
        const l = sum(n.left);
        const r = sum(n.right);
        if (l.value === undefined || r.value === undefined) return { value: undefined, gaps: union([l, r]) };
        return { value: n.kind === "add" ? l.value + r.value : l.value - r.value, gaps: [] };
      }
    }
  };
  const node = (n: GuardNode): Part<boolean> => {
    switch (n.kind) {
      case "constant":
        return { value: n.value, gaps: [] };
      case "variable": {
        const v = read(n.variable);
        return v === undefined ? { value: undefined, gaps: [n.variable] } : { value: v as boolean, gaps: [] };
      }
      case "not": {
        const p = node(n.operand);
        return p.value === undefined ? p : { value: !p.value, gaps: [] };
      }
      case "and":
      case "or": {
        // the value that fixes the result: false for &&, true for ||
        const fixing = n.kind === "or";
        const parts = n.operands.map(node);
        if (parts.some((p) => p.value === fixing)) return { value: fixing, gaps: [] };
        const open = parts.filter((p) => p.value === undefined);
        return open.length ? { value: undefined, gaps: union(open) } : { value: !fixing, gaps: [] };
      }
      case "compare": {
        const left = sum(n.left);
        const right = sum(n.right);
        if (left.value === undefined || right.value === undefined) return { value: undefined, gaps: union([left, right]) };
        const l = left.value;
        const r = right.value;
        switch (n.op) {
          case "=":
            return { value: l === r, gaps: [] };
          case "!=":
            return { value: l !== r, gaps: [] };
          case "<":
            return { value: l < r, gaps: [] };
          case "<=":
            return { value: l <= r, gaps: [] };
          case ">":
            return { value: l > r, gaps: [] };
          case ">=":
            return { value: l >= r, gaps: [] };
        }
      }
    }
  };
  return node(root);
}

function invalidValues(guard: ParsedGuard, value: (v: string) => GuardValue | undefined): string[] {
  return Object.keys(guard.variables).filter((v) => {
    const x = value(v);
    return x !== undefined && !inDomain(x, ownValue(guard.variables, v)!);
  });
}

// Evaluates a parsed guard over an assignment in which every variable it names
// has a value of its domain (M 4.3). Integers are exact (bigint). A missing or
// invalid value is reported and nothing is evaluated; a guard over a gap is
// decided by evaluateKumbukaGuardOverGaps.
export function evaluateKumbukaGuard(guard: ParsedGuard, assignment: GuardAssignment): GuardEvaluation {
  const value = (v: string) => ownValue(assignment, v);
  const missing = Object.keys(guard.variables).filter((v) => value(v) === undefined);
  if (missing.length) return { ok: false, reason: "missing", missing };
  const invalid = invalidValues(guard, value);
  if (invalid.length) return { ok: false, reason: "invalid", invalid };
  return { ok: true, value: evaluateNode(guard.root, value).value! };
}

// Evaluates a parsed guard over an assignment in which a variable without a
// value (missing or undefined) is a gap (M 5.5): true, false, or undecided with
// the gaps read. A value outside the domain of its variable is reported and
// nothing is evaluated.
export function evaluateKumbukaGuardOverGaps(guard: ParsedGuard, assignment: GuardAssignment): GuardDecision {
  const value = (v: string) => ownValue(assignment, v);
  const invalid = invalidValues(guard, value);
  if (invalid.length) return { ok: false, reason: "invalid", invalid };
  const result = evaluateNode(guard.root, value);
  return result.value === undefined ? { ok: true, value: "undecided", gaps: result.gaps } : { ok: true, value: result.value };
}
