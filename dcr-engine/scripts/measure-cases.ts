// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Plays every case of the process corpus of a checkout of the specification
// repository and prints one line per case: the file, its id, the outcome
// (green; a deviation with its first place; not layer A; an input error with
// its rule or reason) and the number of fields not measured; then the sums,
// with the cases played that carry a field `trace` and the fields not measured
// per field.
// A case file or model file that cannot be read (rights, a directory instead
// of a file) is a row `input error` with the reason, and the other cases run
// on. Exit 1 when a case deviates or a case file is no valid input or cannot
// be read, 0 otherwise.
// The corpus is read where it lies; nothing of it is copied. Not part of CI and
// not a test. Run from dcr-engine/:
//
//   yarn vite-node scripts/measure-cases.ts <spec checkout>
//
// Each case of the layer `A` runs on its model, the path `model` relative to
// design/process-corpus/v2/ (docs/facts/cases.md).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describeDeviation, playCaseFiles, type CaseOutcome } from "../src/kumbuka/caseFile";
import { readCase } from "../src/kumbuka/caseRead";

const V2 = "design/process-corpus/v2";

type Row = {
  file: string;
  id: string;
  outcome: "green" | "deviation" | "not layer A" | "input error";
  detail: string;
  notMeasured: number;
  // played and carrying a field `trace`
  trace?: boolean;
  notMeasuredFields?: string[];
};

function row(file: string, outcome: CaseOutcome): Row {
  switch (outcome.kind) {
    case "played":
      return {
        file,
        id: outcome.case.id,
        outcome: outcome.green ? "green" : "deviation",
        detail: outcome.green ? "" : `${describeDeviation(outcome.deviations[0])} (${outcome.deviations.length} in all)`,
        notMeasured: outcome.notMeasured.length,
        trace: outcome.case.trace !== undefined,
        notMeasuredFields: outcome.notMeasured.map((n) => n.field),
      };
    case "not-layer-a":
      return { file, id: outcome.id ?? "", outcome: "not layer A", detail: outcome.message, notMeasured: 0 };
    case "case-invalid":
      return { file, id: "", outcome: "input error", detail: outcome.message, notMeasured: 0 };
    default:
      return { file, id: outcome.case.id, outcome: "input error", detail: `${outcome.kind}: ${outcome.message}`, notMeasured: 0 };
  }
}

function readBytes(file: string): { ok: true; bytes: Uint8Array } | { ok: false; reason: string } {
  try {
    return { ok: true, bytes: new Uint8Array(readFileSync(file)) };
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}

async function main(): Promise<number> {
  const [spec] = process.argv.slice(2);
  if (!spec) {
    console.error("usage: measure-cases <spec checkout>");
    return 2;
  }
  const v2 = path.join(spec, V2);
  const dir = path.join(v2, "cases");
  const rows: Row[] = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    const file = `cases/${name}`;
    // a file that cannot be read (rights, a directory) is a row of its own,
    // and the other cases run on
    const bytes = readBytes(path.join(dir, name));
    if (!bytes.ok) {
      rows.push({ file, id: "", outcome: "input error", detail: `the case file cannot be read: ${bytes.reason}`, notMeasured: 0 });
      continue;
    }
    // the model is the case's own field, read first by the reader
    const read = readCase(bytes.bytes);
    const model = read.ok ? path.join(v2, read.case.model) : undefined;
    if (model !== undefined && !existsSync(model)) {
      rows.push({ file, id: read.ok ? read.case.id : "", outcome: "input error", detail: `the model ${read.ok ? read.case.model : ""} does not exist`, notMeasured: 0 });
      continue;
    }
    const modelBytes = model ? readBytes(model) : { ok: true as const, bytes: new Uint8Array() };
    if (!modelBytes.ok) {
      rows.push({ file, id: read.ok ? read.case.id : "", outcome: "input error", detail: `the model ${read.ok ? read.case.model : ""} cannot be read: ${modelBytes.reason}`, notMeasured: 0 });
      continue;
    }
    rows.push(row(file, await playCaseFiles(modelBytes.bytes, bytes.bytes)));
  }

  console.log("| file | id | outcome | fields not measured | first place |");
  console.log("|---|---|---|---|---|");
  for (const r of rows) console.log(`| ${r.file} | ${r.id} | ${r.outcome} | ${r.notMeasured} | ${r.detail} |`);
  const count = (o: Row["outcome"]) => rows.filter((r) => r.outcome === o).length;
  // read as layer A: played, or refused at the model or the start
  const layerA = rows.filter((r) => r.outcome === "green" || r.outcome === "deviation" || (r.outcome === "input error" && r.id !== "")).length;
  console.log(`\ncases: ${rows.length}`);
  console.log(`read as layer A: ${layerA}`);
  console.log(`green: ${count("green")}`);
  console.log(`deviation: ${count("deviation")}`);
  console.log(`not layer A: ${count("not layer A")}`);
  console.log(`input error: ${count("input error")}`);
  console.log(`played with a field trace: ${rows.filter((r) => r.trace).length}`);
  console.log(`fields not measured: ${rows.reduce((n, r) => n + r.notMeasured, 0)}`);
  const fields = rows.flatMap((r) => r.notMeasuredFields ?? []);
  for (const f of [...new Set(fields)].sort()) console.log(`- ${f}: ${fields.filter((x) => x === f).length}`);
  return count("deviation") || count("input error") ? 1 : 0;
}

// awaited at the top level, as in measure-corpus.ts (TS1378 there)
// @ts-expect-error TS1378
process.exitCode = await main();
