// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The types of a case of the process corpus in the format
// `kumbuka.process-case/2` (build concept 7), of the layer `A` only, of the
// trace `kumbuka.process-trace/1` and of the result of playing a case. Facts:
// docs/facts/cases.md.

import type { CallerError, MarkingEntry, RefusalCode, StartFinding } from "./runTypes";

export const CASE_FORMAT = "kumbuka.process-case/2";
export const TRACE_FORMAT = "kumbuka.process-trace/1";

// The largest case file the reader takes, in bytes (docs/facts/cases.md).
export const MAX_CASE_BYTES = 1024 * 1024;

// What an `expect` names; a name-keyed part is a Map, so that no key of the
// document is read through a prototype (docs/facts/import.md, I13).
export interface CaseExpect {
  result?: "accepted" | "refused";
  code?: RefusalCode;
  variables?: Map<string, unknown>;
  marking?: Map<string, Partial<MarkingEntry>>;
}

export interface CaseStep {
  // read and not checked: the profile `graph` checks no actor
  actor: string;
  event: string;
  values?: Map<string, unknown>;
  expect?: CaseExpect;
}

export interface ProcessTraceEntry {
  step: number;
  // `error`: the act was a mistake of the caller (an address that does not
  // resolve along the structure, a value it does not take); never in an
  // expected trace, so always a deviation
  result: "accepted" | "refused" | "error";
  code?: RefusalCode;
  error?: CallerError;
  executable: string[];
  marking: { [address: string]: MarkingEntry };
}

export interface ProcessTrace {
  format: typeof TRACE_FORMAT;
  entries: ProcessTraceEntry[];
}

export interface KumbukaCase {
  id: string;
  model: string;
  source: string;
  startValues: Map<string, unknown>;
  startExpect?: CaseExpect;
  steps: CaseStep[];
  end?: { accepting?: boolean; label?: string; journalContains?: string[] };
  trace?: ProcessTrace;
}

// What makes a case file no valid case of the layer `A`, each with its own
// identifier (docs/facts/cases.md).
export type CaseRule =
  | "case-size"
  | "case-encoding"
  | "case-json"
  | "case-format"
  | "case-field"
  | "case-unknown-field"
  | "case-step-kind"
  | "case-task"
  | "case-question"
  | "case-code";

export type CaseReadResult =
  | { ok: true; case: KumbukaCase }
  // `layers` other than `A`, or absent (which counts as `A+B+C`): not played
  | { ok: false; kind: "not-layer-a"; layers: string; id?: string; message: string }
  | { ok: false; kind: "invalid"; rule: CaseRule; path: string; message: string };

// One difference between what a case expects and what the run shows: the step
// (its index from 0, or the start, or the end), the field, both values as text.
export interface Deviation {
  step: number | "start" | "end";
  field: string;
  expected: string;
  observed: string;
}

// A field of a case the fork does not read: neither a deviation nor met.
export interface NotMeasured {
  field: "end.label" | "end.journalContains";
  reason: string;
}

export type CaseRunResult =
  | { ok: true; green: boolean; deviations: Deviation[]; notMeasured: NotMeasured[]; trace: ProcessTrace }
  | { ok: false; kind: "start-refused"; findings: StartFinding[] };
