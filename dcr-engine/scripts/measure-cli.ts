// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Runs the command line `kumbuka-dcr run <model.xml> <case.json>` as a process
// for every case of the layer `A` with a field `trace` in the process corpus of
// a checkout of the specification repository, and holds the trace it prints
// on stdout against the field `trace` of the case with the comparison of the
// case runner (`compareTraces`: the same number of entries, per entry the same
// fields, `executable` as an ordered list, `marking` as a map). The command
// line is started directly through vite-node (scripts/kumbuka-dcr.ts), not
// through yarn, which writes lines of its own on stdout. Prints one line per
// case (equal, or different with the first place) and the sums; then runs the
// first two equal cases a second time and prints whether stdout is the same
// bytes. Exit 1 when a printed trace differs from the case's, stdout is no
// trace, or a second run gives other bytes; 0 otherwise. Facts:
// docs/facts/cases.md, K11.
// The corpus is read where it lies; nothing of it is copied. Not part of CI and
// not a test. Run from dcr-engine/:
//
//   yarn --silent vite-node scripts/measure-cli.ts <spec checkout>

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describeDeviation } from "../src/kumbuka/caseFile";
import { readCase } from "../src/kumbuka/caseRead";
import { compareTraces } from "../src/kumbuka/caseRun";
import { TRACE_FORMAT, type ProcessTrace } from "../src/kumbuka/caseTypes";

const V2 = "design/process-corpus/v2";

// the vite-node of the workspace, looked up from dcr-engine/ upwards
function viteNode(): string {
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    const bin = path.join(dir, "node_modules", ".bin", "vite-node");
    if (existsSync(bin)) return bin;
    if (path.dirname(dir) === dir) throw new Error("vite-node not found in node_modules/.bin");
  }
}

const BIN = viteNode();
const run = (model: string, kase: string) =>
  spawnSync(BIN, ["scripts/kumbuka-dcr.ts", "run", model, kase], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });

// the printed trace, or why stdout is none
function printed(stdout: Buffer): ProcessTrace | string {
  let v: unknown;
  try {
    v = JSON.parse(stdout.toString("utf8"));
  } catch (e) {
    return `stdout is no JSON: ${(e as Error).message}`;
  }
  const t = v as ProcessTrace;
  if (t === null || typeof t !== "object" || t.format !== TRACE_FORMAT || !Array.isArray(t.entries)) return "stdout is no trace";
  return t;
}

function main(): number {
  const [spec] = process.argv.slice(2);
  if (!spec) {
    console.error("usage: measure-cli <spec checkout>");
    return 2;
  }
  const v2 = path.join(spec, V2);
  const dir = path.join(v2, "cases");
  let cases = 0;
  let notA = 0;
  let withoutTrace = 0;
  const equal: Array<{ file: string; model: string; kase: string; stdout: Buffer }> = [];
  const different: string[] = [];
  console.log("| file | exit | printed trace | first place |");
  console.log("|---|---|---|---|");
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    cases++;
    const file = path.join(dir, name);
    const read = readCase(new Uint8Array(readFileSync(file)));
    if (!read.ok) {
      notA++;
      continue;
    }
    if (read.case.trace === undefined) {
      withoutTrace++;
      continue;
    }
    const model = path.join(v2, read.case.model);
    const result = run(model, file);
    const trace = printed(result.stdout);
    const deviations = typeof trace === "string" ? [] : compareTraces(read.case.trace, trace);
    const first = typeof trace === "string" ? trace : deviations.length ? `${describeDeviation(deviations[0])} (${deviations.length} in all)` : "";
    const same = typeof trace !== "string" && deviations.length === 0;
    console.log(`| cases/${name} | ${result.status} | ${same ? "equal" : "different"} | ${first} |`);
    if (same) equal.push({ file: `cases/${name}`, model, kase: file, stdout: result.stdout });
    else different.push(`cases/${name}`);
  }
  const twice = equal.slice(0, 2).map((e) => ({ file: e.file, same: run(e.model, e.kase).stdout.equals(e.stdout) }));
  console.log(`\ncases: ${cases}`);
  console.log(`not read as layer A with a trace: ${notA + withoutTrace} (${notA} not of the layer A or invalid, ${withoutTrace} without trace)`);
  console.log(`layer A with trace: ${equal.length + different.length}`);
  console.log(`printed trace equal: ${equal.length}`);
  console.log(`printed trace different: ${different.length}`);
  for (const t of twice) console.log(`second run, same bytes on stdout: ${t.file}: ${t.same ? "yes" : "no"}`);
  return different.length || twice.some((t) => !t.same) ? 1 : 0;
}

process.exitCode = main();
