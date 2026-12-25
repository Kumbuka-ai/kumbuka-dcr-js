// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Reads a case file of the format `kumbuka.process-case/2` (build concept 7,
// schema case-2.schema.json of the corpus) into a typed case of the layer `A`.
// The file is foreign input: every check stands here in code, no JSON Schema
// library; every key of the document is looked up as an own property; every
// mistake of the input it checks is a typed result, and it throws only on a
// defect of its own. Facts: docs/facts/cases.md.

import { firstInvalidUtf8 } from "./safeRead";
import type { RefusalCode, MarkingEntry } from "./runTypes";
import type { CaseExpect, CaseReadResult, CaseRule, CaseStep, KumbukaCase, ProcessTrace, ProcessTraceEntry } from "./caseTypes";
import { CASE_FORMAT, MAX_CASE_BYTES, TRACE_FORMAT } from "./caseTypes";

// the patterns of the schema, `$defs` of the same names
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MODEL = /^(?!\/)(?!.*(^|\/)\.\.?(\/|$))[a-z0-9_./-]+\.xml$/;
const VALUE_NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const INSTANCE_ADDRESS = /^[a-z]([a-z0-9]|_[a-z0-9])*(\[[1-9][0-9]*\])?(\/(([a-z]([a-z0-9]|_[a-z0-9])*)|[0-9]+)(\[[1-9][0-9]*\])?)*$/;
const SYSTEM_VARIABLE = /^(sys\.)?[a-z]([a-z0-9]|_[a-z0-9])*(\/([a-z]([a-z0-9]|_[a-z0-9])*|[0-9]+))*\.[a-z]([a-z0-9]|_[a-z0-9])*$/;
const ACTOR = /^(engine|clock|agent:[a-z][a-z0-9_-]*|person:[a-z][a-z0-9_.-]*|channel:[a-z][a-z0-9_-]*)$/;

const LAYERS = ["A", "A+B", "A+B+C"];
// the refusal codes of M 6.2, of which the layer `A` takes two
const REFUSAL_CODES = [
  "not_executable",
  "paused",
  "not_permitted",
  "separation_violated",
  "not_eligible",
  "signature_missing",
  "late_act",
  "run_ended",
  "not_correlated",
  "held",
  "autonomy",
];
const LAYER_A_CODES = ["not_executable", "run_ended"];
// the kinds of step of build concept 7 other than `act`, none of them in layer `A`
const OTHER_STEPS = ["tick", "ask", "fault", "resolve", "pause", "resume"];
const MARKING_FIELDS = ["executed", "included", "pending"] as const;

class Invalid {
  constructor(readonly rule: CaseRule, readonly path: string, readonly message: string) {}
}

type Json = { [key: string]: unknown };

const fail = (rule: CaseRule, path: string, message: string): never => {
  throw new Invalid(rule, path, `${rule}: ${path}: ${message}`);
};

const has = (o: Json, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const own = (o: Json, key: string): unknown => (has(o, key) ? o[key] : undefined);
const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);
const join = (path: string, key: string) => `${path}/${key}`;

function object(v: unknown, path: string): Json {
  if (!isObject(v)) fail("case-field", path, "is no object");
  return v as Json;
}

// every key of `o` is one of `allowed`; `special` names the rule of a key that
// a case may carry outside the layer `A`
function onlyKeys(o: Json, path: string, allowed: readonly string[], special: { [key: string]: CaseRule } = {}) {
  for (const key of Object.keys(o)) {
    if (allowed.includes(key)) continue;
    const rule = Object.prototype.hasOwnProperty.call(special, key) ? special[key] : "case-unknown-field";
    fail(rule, join(path, key), rule === "case-unknown-field" ? "is no field of a case of the layer A" : "is not allowed in the layer A");
  }
}

function required(o: Json, path: string, key: string): unknown {
  if (!has(o, key)) fail("case-field", join(path, key), "is missing");
  return o[key];
}

function string(v: unknown, path: string, pattern?: RegExp): string {
  if (typeof v !== "string") fail("case-field", path, "is no string");
  if (pattern && !pattern.test(v as string)) fail("case-field", path, `${JSON.stringify(v)} does not match ${pattern.source}`);
  return v as string;
}

function boolean(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") fail("case-field", path, "is no boolean");
  return v as boolean;
}

function array(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail("case-field", path, "is no array");
  return v as unknown[];
}

function code(v: unknown, path: string): RefusalCode {
  if (typeof v !== "string" || !REFUSAL_CODES.includes(v)) fail("case-field", path, "is no refusal code of M 6.2");
  if (!LAYER_A_CODES.includes(v as string)) fail("case-code", path, `${v} is no code of the layer A (not_executable, run_ended)`);
  return v as RefusalCode;
}

// a name-keyed object as a Map, each key checked against `pattern`
function names(v: unknown, path: string, pattern: RegExp): Map<string, unknown> {
  const o = object(v, path);
  const result = new Map<string, unknown>();
  for (const key of Object.keys(o)) {
    if (!pattern.test(key)) fail("case-field", join(path, key), `the name does not match ${pattern.source}`);
    result.set(key, o[key]);
  }
  return result;
}

function marking(v: unknown, path: string, full: boolean): Map<string, Partial<MarkingEntry>> {
  const result = new Map<string, Partial<MarkingEntry>>();
  for (const [address, entry] of names(v, path, INSTANCE_ADDRESS)) {
    const at = join(path, address);
    const o = object(entry, at);
    onlyKeys(o, at, MARKING_FIELDS);
    const fields: Partial<MarkingEntry> = {};
    for (const f of MARKING_FIELDS) if (has(o, f)) fields[f] = boolean(o[f], join(at, f));
    if (full) for (const f of MARKING_FIELDS) required(o, at, f);
    else if (Object.keys(fields).length === 0) fail("case-field", at, "names none of executed, included, pending");
    result.set(address, fields);
  }
  return result;
}

function expectation(v: unknown, path: string): CaseExpect {
  const o = object(v, path);
  onlyKeys(o, path, ["result", "code", "variables", "marking"], { tasks: "case-task" });
  const result: CaseExpect = {};
  if (has(o, "result")) {
    const r = o.result;
    if (r !== "accepted" && r !== "refused") fail("case-field", join(path, "result"), "is neither accepted nor refused");
    result.result = r as "accepted" | "refused";
  }
  if (has(o, "code")) {
    result.code = code(o.code, join(path, "code"));
    if (result.result !== "refused") fail("case-field", join(path, "code"), "is named only with the result refused");
  }
  if (has(o, "variables")) result.variables = names(o.variables, join(path, "variables"), SYSTEM_VARIABLE);
  if (has(o, "marking")) result.marking = marking(o.marking, join(path, "marking"), false);
  return result;
}

function step(v: unknown, path: string): CaseStep {
  const o = object(v, path);
  for (const kind of OTHER_STEPS) if (has(o, kind)) fail("case-step-kind", join(path, kind), `a step ${kind} is not allowed in the layer A`);
  onlyKeys(o, path, ["act", "expect"]);
  const actPath = join(path, "act");
  const act = object(required(o, path, "act"), actPath);
  onlyKeys(act, actPath, ["actor", "event", "values"], { task: "case-task", question: "case-question" });
  const result: CaseStep = {
    actor: string(required(act, actPath, "actor"), join(actPath, "actor"), ACTOR),
    event: string(required(act, actPath, "event"), join(actPath, "event"), INSTANCE_ADDRESS),
  };
  if (has(act, "values")) {
    const values = object(act.values, join(actPath, "values"));
    result.values = new Map();
    for (const key of Object.keys(values)) {
      if (!VALUE_NAME.test(key) && !SYSTEM_VARIABLE.test(key)) fail("case-field", join(join(actPath, "values"), key), "is no output name");
      result.values.set(key, values[key]);
    }
  }
  if (has(o, "expect")) result.expect = expectation(o.expect, join(path, "expect"));
  return result;
}

function trace(v: unknown, path: string): ProcessTrace {
  const o = object(v, path);
  onlyKeys(o, path, ["format", "entries"]);
  if (required(o, path, "format") !== TRACE_FORMAT) fail("case-field", join(path, "format"), `is not ${TRACE_FORMAT}`);
  const entries = array(required(o, path, "entries"), join(path, "entries")).map((e, n): ProcessTraceEntry => {
    const at = join(join(path, "entries"), String(n));
    const entry = object(e, at);
    onlyKeys(entry, at, ["step", "result", "code", "executable", "marking"]);
    const s = required(entry, at, "step");
    if (typeof s !== "number" || !Number.isSafeInteger(s) || s < 0) fail("case-field", join(at, "step"), "is no integer from 0");
    const result = required(entry, at, "result");
    if (result !== "accepted" && result !== "refused") fail("case-field", join(at, "result"), "is neither accepted nor refused");
    const t: ProcessTraceEntry = { step: s as number, result: result as "accepted" | "refused", executable: [], marking: Object.create(null) };
    if (has(entry, "code")) t.code = code(entry.code, join(at, "code"));
    if ((result === "refused") !== has(entry, "code")) fail("case-field", join(at, "code"), "is named exactly with the result refused");
    const executable = array(required(entry, at, "executable"), join(at, "executable"));
    t.executable = executable.map((a, i) => string(a, join(join(at, "executable"), String(i)), INSTANCE_ADDRESS));
    if (new Set(t.executable).size !== t.executable.length) fail("case-field", join(at, "executable"), "names an address twice");
    for (const [address, m] of marking(required(entry, at, "marking"), join(at, "marking"), true)) t.marking[address] = m as MarkingEntry;
    return t;
  });
  return { format: TRACE_FORMAT, entries };
}

// Reads a case file, as bytes (UTF-8) or text, within MAX_CASE_BYTES.
export function readCase(input: string | Uint8Array): CaseReadResult {
  try {
    const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
    if (bytes.length > MAX_CASE_BYTES) fail("case-size", "", `the file has ${bytes.length} bytes, more than ${MAX_CASE_BYTES}`);
    const bad = firstInvalidUtf8(bytes);
    if (bad >= 0) fail("case-encoding", "", `the file is no UTF-8 at byte ${bad}`);
    let document: unknown;
    try {
      document = JSON.parse(new TextDecoder("utf-8").decode(bytes));
    } catch (e) {
      fail("case-json", "", `no JSON: ${(e as Error).message}`);
    }
    if (!isObject(document)) fail("case-json", "", "the document is no object");
    const o = document as Json;
    if (own(o, "format") !== CASE_FORMAT) fail("case-format", "/format", `is not ${CASE_FORMAT}`);
    const id = typeof own(o, "id") === "string" ? (own(o, "id") as string) : undefined;
    if (!has(o, "layers") || o.layers !== "A") {
      if (has(o, "layers") && (typeof o.layers !== "string" || !LAYERS.includes(o.layers)))
        fail("case-field", "/layers", "is none of A, A+B, A+B+C");
      const layers = has(o, "layers") ? (o.layers as string) : "A+B+C";
      return {
        ok: false,
        kind: "not-layer-a",
        layers,
        ...(id !== undefined ? { id } : {}),
        message: `not-layer-a: the case has the layers ${layers}${has(o, "layers") ? "" : " (no field layers)"}; the fork plays only the layer A`,
      };
    }

    onlyKeys(o, "", ["format", "id", "model", "source", "layers", "fixtures", "start", "steps", "end", "trace"]);
    // the tenant data of a case are read and not used: the profile `graph` checks no actor
    if (has(o, "fixtures")) {
      const fixtures = object(o.fixtures, "/fixtures");
      onlyKeys(fixtures, "/fixtures", ["tenant"]);
      object(required(fixtures, "/fixtures", "tenant"), "/fixtures/tenant");
    }
    const start = object(required(o, "", "start"), "/start");
    onlyKeys(start, "/start", ["values", "expect"]);
    const result: KumbukaCase = {
      id: string(required(o, "", "id"), "/id", ID),
      model: string(required(o, "", "model"), "/model", MODEL),
      source: string(required(o, "", "source"), "/source", /\S/),
      startValues: names(required(start, "/start", "values"), "/start/values", VALUE_NAME),
      steps: array(required(o, "", "steps"), "/steps").map((s, n) => step(s, `/steps/${n}`)),
    };
    if (result.id.length > 128) fail("case-field", "/id", "is longer than 128 characters");
    if (has(start, "expect")) result.startExpect = expectation(start.expect, "/start/expect");
    if (has(o, "end")) {
      const end = object(o.end, "/end");
      onlyKeys(end, "/end", ["accepting", "label", "journalContains"]);
      result.end = {};
      if (has(end, "accepting")) result.end.accepting = boolean(end.accepting, "/end/accepting");
      if (has(end, "label")) result.end.label = string(end.label, "/end/label", /^[\s\S]+$/);
      if (has(end, "journalContains"))
        result.end.journalContains = array(end.journalContains, "/end/journalContains").map((x, n) => {
          const s = string(x, `/end/journalContains/${n}`);
          if (!INSTANCE_ADDRESS.test(s) && !REFUSAL_CODES.includes(s)) fail("case-field", `/end/journalContains/${n}`, "is neither an instance address nor a refusal code");
          return s;
        });
    }
    if (has(o, "trace")) result.trace = trace(o.trace, "/trace");
    return { ok: true, case: result };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, kind: "invalid", rule: e.rule, path: e.path, message: e.message };
    throw e;
  }
}
