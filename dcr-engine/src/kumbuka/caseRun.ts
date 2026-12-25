// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Plays a case of the layer `A` against an imported graph in the profile
// `graph` (build concept 5, 7): the start with its values, then act by act.
// An `expect` checks only what it names (M 12, open test); the trace is the
// complete observation after each step, taken from the view and never
// recomputed, and an expected trace is compared whole. Facts:
// docs/facts/cases.md.

import { ownValue } from "./guards";
import { parseAddress } from "./runInstances";
import { actKumbukaRun, startKumbukaRun, viewKumbukaRun } from "./run";
import type { ActResult, KumbukaRun, MarkingEntry, RunValues, RunView } from "./runTypes";
import type { KumbukaGraph } from "./types";
import type { CaseExpect, CaseRunResult, Deviation, KumbukaCase, NotMeasured, ProcessTrace, ProcessTraceEntry } from "./caseTypes";
import { TRACE_FORMAT } from "./caseTypes";

const FIELDS = ["executed", "included", "pending"] as const;

const show = (v: unknown) => (v === undefined ? "none" : JSON.stringify(v));

// the values of a case as the run takes them: a record without prototype
function values(map: Map<string, unknown>): RunValues {
  const record: RunValues = Object.create(null);
  for (const [name, value] of map) record[name] = value as RunValues[string];
  return record;
}

// The marking of every declared event and sub-process at its instance
// address, in every instance the run holds, as the view gives it (reading k).
export function traceMarking(view: RunView): { [address: string]: MarkingEntry } {
  const marking: { [address: string]: MarkingEntry } = Object.create(null);
  for (const part of [view.events, view.subProcesses])
    for (const address of Object.keys(part)) {
      const m = part[address];
      marking[address] = { executed: m.executed, included: m.included, pending: m.pending };
    }
  return marking;
}

export function traceEntry(step: number, result: ActResult): ProcessTraceEntry {
  const view = viewKumbukaRun(result.run);
  const entry: ProcessTraceEntry = { step, result: result.result, executable: [...view.executable], marking: traceMarking(view) };
  if (result.result === "refused") entry.code = result.code;
  if (result.result === "error") entry.error = result.error;
  return entry;
}

// where an address of `expect.marking` is not in the view: the typed result
// of the address along the structure (part 1), or an instance that does not exist
function absent(run: KumbukaRun, address: string): string {
  const parsed = parseAddress(run.index, address);
  if (!parsed.ok && parsed.error === "event-unknown") return `absent (${parsed.message})`;
  // a sub-process is addressed without an ordinal and refused as an act
  // address; any other address that resolves names an instance not held
  return parsed.ok || /is a sub-process/.test(parsed.message) ? "absent (no such instance in the run)" : `absent (${parsed.message})`;
}

// The checks of one `expect` against the result and the view after it.
function check(
  step: number | "start",
  expect: CaseExpect,
  observed: { result: string; code?: string; detail?: string },
  run: KumbukaRun,
  view: RunView,
  out: Deviation[]
) {
  const deviate = (field: string, expected: string, seen: string) => out.push({ step, field, expected, observed: seen });
  if (observed.result === "error")
    deviate("result", expect.result ?? "accepted or refused", `error (${observed.detail})`);
  else if (expect.result !== undefined && expect.result !== observed.result) deviate("result", expect.result, observed.result);
  if (expect.code !== undefined && expect.code !== observed.code) deviate("code", expect.code, observed.code ?? "none");

  for (const [name, value] of expect.variables ?? []) {
    const holders = Object.keys(view.variables).filter((i) => ownValue(view.variables[i], name) !== undefined);
    const at = holders.includes("") ? "" : holders.length === 1 ? holders[0] : undefined;
    if (at === undefined) {
      deviate(`variables.${name}`, show(value), holders.length ? `held by ${holders.length} instances` : "held by no instance");
      continue;
    }
    const seen = ownValue(view.variables[at], name);
    // a gap is unequal to every value a case names
    if (seen === null) deviate(`variables.${name}`, show(value), "gap");
    else if (seen !== value) deviate(`variables.${name}`, show(value), show(seen));
  }

  for (const [address, fields] of expect.marking ?? []) {
    const m = ownValue(view.events, address) ?? ownValue(view.subProcesses, address);
    if (m === undefined) {
      deviate(`marking.${address}`, show(fields), absent(run, address));
      continue;
    }
    for (const f of FIELDS) if (fields[f] !== undefined && fields[f] !== m[f]) deviate(`marking.${address}.${f}`, show(fields[f]), show(m[f]));
  }
}

// Compares an observed trace with an expected one, whole: the number of
// entries, and per entry every field, `executable` as an ordered list,
// `marking` as a map whose key order does not matter.
export function compareTraces(expected: ProcessTrace, observed: ProcessTrace): Deviation[] {
  const out: Deviation[] = [];
  const n = Math.max(expected.entries.length, observed.entries.length);
  for (let i = 0; i < n; i++) {
    const e = expected.entries[i];
    const o = observed.entries[i];
    const deviate = (field: string, exp: string, seen: string) => out.push({ step: i, field: `trace.${field}`, expected: exp, observed: seen });
    if (e === undefined || o === undefined) {
      deviate("entries", e === undefined ? "no entry" : "an entry", o === undefined ? "no entry" : "an entry");
      continue;
    }
    if (e.step !== o.step) deviate("step", show(e.step), show(o.step));
    if (e.result !== o.result) deviate("result", e.result, o.result === "error" ? `error (${o.error})` : o.result);
    if (e.code !== o.code) deviate("code", e.code ?? "none", o.code ?? "none");
    if (e.executable.length !== o.executable.length || e.executable.some((a, k) => a !== o.executable[k]))
      deviate("executable", show(e.executable), show(o.executable));
    for (const address of Object.keys(e.marking)) {
      const om = ownValue(o.marking, address);
      if (om === undefined) {
        deviate(`marking.${address}`, show(e.marking[address]), "absent");
        continue;
      }
      for (const f of FIELDS) if (e.marking[address][f] !== om[f]) deviate(`marking.${address}.${f}`, show(e.marking[address][f]), show(om[f]));
    }
    for (const address of Object.keys(o.marking))
      if (ownValue(e.marking, address) === undefined) deviate(`marking.${address}`, "absent", show(o.marking[address]));
  }
  return out;
}

// Plays a case of the layer `A` against a graph; refuses only where the start
// is refused.
export function runCase(graph: KumbukaGraph, kase: KumbukaCase): CaseRunResult {
  const started = startKumbukaRun(graph, values(kase.startValues));
  if (!started.ok) return { ok: false, kind: "start-refused", findings: started.findings };
  let run = started.run;
  const deviations: Deviation[] = [];
  // the start was taken: what `start.expect` names as result is held against accepted
  if (kase.startExpect) check("start", kase.startExpect, { result: "accepted" }, run, viewKumbukaRun(run), deviations);

  const trace: ProcessTrace = { format: TRACE_FORMAT, entries: [] };
  for (const [n, step] of kase.steps.entries()) {
    // the actor is read and not checked (profile `graph`)
    const result = actKumbukaRun(run, { event: step.event, ...(step.values ? { values: values(step.values) } : {}) });
    run = result.run;
    trace.entries.push(traceEntry(n, result));
    const observed =
      result.result === "refused"
        ? { result: "refused", code: result.code }
        : result.result === "error"
        ? { result: "error", detail: result.message }
        : { result: "accepted" };
    // an error is a deviation of its step even where the step names no expect
    if (step.expect || result.result === "error") check(n, step.expect ?? {}, observed, run, viewKumbukaRun(run), deviations);
  }

  if (kase.end?.accepting !== undefined && viewKumbukaRun(run).accepting !== kase.end.accepting)
    deviations.push({ step: "end", field: "end.accepting", expected: show(kase.end.accepting), observed: show(viewKumbukaRun(run).accepting) });
  // the end label stands in k:blocks, which the fork passes over (fork
  // specification 1); a journal comes with the layer B (build concept 5)
  const notMeasured: NotMeasured[] = [];
  if (kase.end?.label !== undefined)
    notMeasured.push({ field: "end.label", reason: "the end label stands in k:blocks, which the fork does not read" });
  if (kase.end?.journalContains !== undefined)
    notMeasured.push({ field: "end.journalContains", reason: "the fork keeps no journal; a journal comes with the layer B" });
  if (kase.trace) deviations.push(...compareTraces(kase.trace, trace));
  return { ok: true, green: deviations.length === 0, deviations, notMeasured, trace };
}
