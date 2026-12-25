// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The command line `kumbuka-dcr run <model.xml> <case.json>` as a function:
// the trace of the case on stdout, deviations, fields not measured and notes
// on stderr, and the exit status: 0 the case ran without a deviation, 1 a
// deviation, 2 a mistake of the input (a file not readable, the model
// refused, the start refused, the case invalid or not of the layer `A`).
// The script dcr-engine/scripts/kumbuka-dcr.ts calls it. Facts:
// docs/facts/cases.md.

import { describeDeviation, playCaseFiles, traceJson } from "./caseFile";

export interface CliResult {
  exit: 0 | 1 | 2;
  stdout: string;
  stderr: string;
}

export const USAGE = "usage: kumbuka-dcr run <model.xml> <case.json>";

const baseName = (p: string) => p.slice(Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")) + 1);

export async function kumbukaDcr(args: string[], readFile: (path: string) => Uint8Array): Promise<CliResult> {
  if (args.length !== 3 || args[0] !== "run") return { exit: 2, stdout: "", stderr: USAGE + "\n" };
  const [, modelPath, casePath] = args;
  const files: Uint8Array[] = [];
  for (const p of [modelPath, casePath])
    try {
      files.push(readFile(p));
    } catch (e) {
      return { exit: 2, stdout: "", stderr: `input: ${p} is not readable: ${(e as Error).message}\n` };
    }
  const outcome = await playCaseFiles(files[0], files[1]);
  if (outcome.kind === "not-layer-a" || outcome.kind === "case-invalid")
    return { exit: 2, stdout: "", stderr: `input: ${casePath}: ${outcome.message}\n` };
  const err: string[] = [];
  // the argument decides the model; the case's field is only named where its file name differs
  if (baseName(outcome.case.model) !== baseName(modelPath))
    err.push(`note: the case names the model ${outcome.case.model}; it runs on ${modelPath}`);
  if (outcome.kind === "model-refused") err.push(`input: ${modelPath}: the model is refused: ${outcome.message}`);
  if (outcome.kind === "start-refused") err.push(`input: the start is refused: ${outcome.message}`);
  if (outcome.kind !== "played") return { exit: 2, stdout: "", stderr: err.map((l) => l + "\n").join("") };
  for (const d of outcome.deviations) err.push(describeDeviation(d));
  for (const n of outcome.notMeasured) err.push(`not measured: ${n.field}: ${n.reason}`);
  return { exit: outcome.green ? 0 : 1, stdout: traceJson(outcome.trace), stderr: err.map((l) => l + "\n").join("") };
}
