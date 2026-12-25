// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The command line of the validator as a function, with two commands:
// - `kumbuka-dcr run <model.xml> <case.json>`: the trace of the case on
//   stdout, deviations, fields not measured and notes on stderr, and the exit
//   status: 0 the case ran without a deviation, 1 a deviation, 2 a mistake of
//   the input (a file not readable, the model refused, the start refused, the
//   case invalid or not of the layer `A`). Facts: docs/facts/cases.md.
// - `kumbuka-dcr validate <model.xml> [--state-limit <n>] [--instance-limit <n>]`:
//   the verdict (verdict.ts) on stdout, one line per defect and per point not
//   proven on stderr, and the exit status: 1 for `defect`, 0 for `valid` and
//   `unproven`, 2 for a mistake of the input without a verdict on stdout.
//   Facts: docs/facts/verdict.md.
// The script dcr-engine/scripts/kumbuka-dcr.ts calls it.

import { describeDeviation, playCaseFiles, traceJson } from "./caseFile";
import { validateKumbukaModel, verdictJson, verdictLines, type VerdictOptions } from "./verdict";

export interface CliResult {
  exit: 0 | 1 | 2;
  stdout: string;
  stderr: string;
}

export const USAGE =
  "usage: kumbuka-dcr run <model.xml> <case.json>\n" + "       kumbuka-dcr validate <model.xml> [--state-limit <n>] [--instance-limit <n>]";

const baseName = (p: string) => p.slice(Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")) + 1);

export async function kumbukaDcr(args: string[], readFile: (path: string) => Uint8Array): Promise<CliResult> {
  if (args[0] === "validate") return validate(args.slice(1), readFile);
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

const OPTIONS: { [option: string]: keyof VerdictOptions } = { "--state-limit": "stateLimit", "--instance-limit": "instanceLimit" };

// `validate <model.xml>` with each option at most once, before or after the
// model, its value a positive integer in decimal digits
async function validate(args: string[], readFile: (path: string) => Uint8Array): Promise<CliResult> {
  const mistake = (message: string): CliResult => ({ exit: 2, stdout: "", stderr: `input: ${message}\n${USAGE}\n` });
  const options: VerdictOptions = {};
  const paths: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("--")) {
      paths.push(a);
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(OPTIONS, a)) return mistake(`unknown option ${a}`);
    const key = OPTIONS[a];
    if (options[key] !== undefined) return mistake(`the option ${a} is given twice`);
    const value = args[++i];
    if (value === undefined || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value)))
      return mistake(`the option ${a} takes a positive integer, not ${value === undefined ? "nothing" : JSON.stringify(value)}`);
    options[key] = Number(value);
  }
  if (paths.length !== 1) return mistake(`validate takes one model file, not ${paths.length}`);
  let bytes: Uint8Array;
  try {
    bytes = readFile(paths[0]);
  } catch (e) {
    return { exit: 2, stdout: "", stderr: `input: ${paths[0]} is not readable: ${(e as Error).message}\n` };
  }
  const result = await validateKumbukaModel(bytes, options);
  if (!result.ok) return { exit: 2, stdout: "", stderr: `input: ${paths[0]}: ${result.message}\n` };
  return {
    exit: result.verdict.verdict === "defect" ? 1 : 0,
    stdout: verdictJson(result.verdict),
    stderr: verdictLines(result.verdict).map((l) => l + "\n").join(""),
  };
}
