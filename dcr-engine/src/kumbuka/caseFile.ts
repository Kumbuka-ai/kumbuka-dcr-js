// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A case played from its files: the model file read by the import, the case
// file by the case reader, the case played by the case runner. What the
// command line `kumbuka-dcr run` and the measurement over the corpus cases
// share; the trace as JSON whose keys are sorted by code point, so that two
// runs print the same bytes. Facts: docs/facts/cases.md.

import { importProcessModel } from "./importProcessModel";
import { readCase } from "./caseRead";
import { runCase } from "./caseRun";
import type { CaseRule, Deviation, KumbukaCase, NotMeasured, ProcessTrace } from "./caseTypes";
import type { StartFinding } from "./runTypes";
import type { Finding } from "./types";

export type CaseOutcome =
  | { kind: "played"; case: KumbukaCase; green: boolean; deviations: Deviation[]; notMeasured: NotMeasured[]; trace: ProcessTrace }
  | { kind: "not-layer-a"; layers: string; id?: string; message: string }
  | { kind: "case-invalid"; rule: CaseRule; message: string }
  | { kind: "model-refused"; case: KumbukaCase; findings: Finding[]; message: string }
  | { kind: "start-refused"; case: KumbukaCase; findings: StartFinding[]; message: string };

export async function playCaseFiles(model: Uint8Array, caseFile: Uint8Array): Promise<CaseOutcome> {
  const read = readCase(caseFile);
  if (!read.ok)
    return read.kind === "not-layer-a"
      ? { kind: "not-layer-a", layers: read.layers, ...(read.id !== undefined ? { id: read.id } : {}), message: read.message }
      : { kind: "case-invalid", rule: read.rule, message: read.message };
  const kase = read.case;
  const imported = await importProcessModel(model);
  if (!imported.ok) return { kind: "model-refused", case: kase, findings: imported.findings, message: imported.findings.map((f) => f.message).join("; ") };
  if (imported.mode !== "kumbuka")
    return { kind: "model-refused", case: kase, findings: [], message: "the model file carries no Kumbuka root; a case runs only on a Kumbuka model" };
  const result = runCase(imported.graph, kase);
  if (!result.ok) return { kind: "start-refused", case: kase, findings: result.findings, message: result.findings.map((f) => f.message).join("; ") };
  return { kind: "played", case: kase, green: result.green, deviations: result.deviations, notMeasured: result.notMeasured, trace: result.trace };
}

// compares two strings by code point, not by UTF-16 unit
export function byCodePoint(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

// JSON with the keys of every object sorted by code point, indented by two
// spaces, ending in a newline; arrays keep their order, a member whose value
// is undefined is left out. Written out here rather than by JSON.stringify,
// which puts keys that look like array indices first whatever the order.
export function sortedJson(value: unknown): string {
  const write = (v: unknown, indent: string): string => {
    const inner = indent + "  ";
    if (Array.isArray(v)) return v.length === 0 ? "[]" : `[\n${v.map((x) => inner + write(x, inner)).join(",\n")}\n${indent}]`;
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    const o = v as { [key: string]: unknown };
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort(byCodePoint);
    return keys.length === 0 ? "{}" : `{\n${keys.map((k) => `${inner}${JSON.stringify(k)}: ${write(o[k], inner)}`).join(",\n")}\n${indent}}`;
  };
  return write(value, "") + "\n";
}

export const traceJson = (trace: ProcessTrace) => sortedJson({ format: trace.format, entries: trace.entries });

export const describeDeviation = (d: Deviation) =>
  `deviation: ${typeof d.step === "number" ? `step ${d.step}` : d.step} ${d.field}: expected ${d.expected}, observed ${d.observed}`;
