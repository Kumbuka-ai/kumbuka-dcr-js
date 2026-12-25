// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Checks the rules (src/kumbuka/rules.ts) over the model documents of the
// process corpus of a checkout of the specification repository and prints one
// line per file: folder, file, the identifiers of the rules found with the
// number of findings of each, and whether the file is as expected; then the
// sums per folder and per rule. The corpus is read where it lies; nothing of
// it is copied. Not part of CI and not a test (docs/facts/rules.md, R-F10).
//
// Measured: every *.xml that is no *.canonical.xml of
// design/process-corpus/v2/models/ and design/process-corpus/v2/measurement/.
// Expected: no finding in models/; in measurement/, whose graphs have no
// k:blocks, findings of rule-imported-platform-event alone. A file whose
// import fails, or that cannot be read, is a row `input error` with the reason.
//
// Exit: 1 when a row is not as expected or is an input error, 2 when a folder
// is missing or holds no file to measure, else 0.
//
// Usage, from dcr-engine/: yarn measure-rules <spec checkout>

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { importProcessModel } from "../src/kumbuka/importProcessModel";
import { checkRules, RULES, type RuleId } from "../src/kumbuka/rules";

const V2 = "design/process-corpus/v2";
const FOLDERS: Array<{ folder: string; allowed: RuleId[] }> = [
  { folder: "models", allowed: [] },
  { folder: "measurement", allowed: ["rule-imported-platform-event"] },
];

type Row = { folder: string; file: string; counts: Map<RuleId, number>; error?: string; expected: boolean };

async function measure(file: string, allowed: RuleId[]): Promise<Omit<Row, "folder" | "file">> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(readFileSync(file));
  } catch (e) {
    return { counts: new Map(), error: `cannot be read: ${(e as Error).message}`, expected: false };
  }
  const result = await importProcessModel(bytes);
  if (!result.ok) return { counts: new Map(), error: `refused by the import: ${result.findings[0]?.message}`, expected: false };
  if (result.mode !== "kumbuka") return { counts: new Map(), error: "imported in mode upstream", expected: false };
  const counts = new Map<RuleId, number>();
  for (const f of checkRules(result.graph)) counts.set(f.rule, (counts.get(f.rule) ?? 0) + 1);
  return { counts, expected: [...counts.keys()].every((r) => allowed.includes(r)) };
}

async function main(): Promise<number> {
  const [spec] = process.argv.slice(2);
  if (!spec) {
    console.error("usage: measure-rules <spec checkout>");
    return 2;
  }
  const rows: Row[] = [];
  for (const { folder, allowed } of FOLDERS) {
    const dir = path.join(spec, V2, folder);
    let names: string[];
    try {
      names = readdirSync(dir).filter((n) => n.endsWith(".xml") && !n.endsWith(".canonical.xml")).sort();
    } catch (e) {
      console.error(`error of the measurement: ${V2}/${folder} cannot be read: ${(e as Error).message}`);
      return 2;
    }
    if (names.length === 0) {
      console.error(`error of the measurement: ${V2}/${folder} holds no file to measure`);
      return 2;
    }
    for (const name of names) rows.push({ folder, file: name, ...(await measure(path.join(dir, name), allowed)) });
  }

  const listed = (counts: Map<RuleId, number>) =>
    RULES.filter((r) => counts.has(r)).map((r) => `${r} ${counts.get(r)}`).join(", ") || "-";
  console.log("| folder | file | findings | as expected |");
  console.log("|---|---|---|---|");
  for (const r of rows) console.log(`| ${r.folder} | ${r.file} | ${r.error ? `input error: ${r.error}` : listed(r.counts)} | ${r.expected ? "yes" : "no"} |`);

  console.log("\n| folder | files | without finding | with finding | as expected | not as expected | input error |");
  console.log("|---|---|---|---|---|---|---|");
  for (const { folder } of FOLDERS) {
    const of = rows.filter((r) => r.folder === folder);
    const read = of.filter((r) => !r.error);
    console.log(
      `| ${folder} | ${of.length} | ${read.filter((r) => r.counts.size === 0).length} | ${read.filter((r) => r.counts.size > 0).length} | ${of.filter((r) => r.expected).length} | ${of.filter((r) => !r.expected && !r.error).length} | ${of.length - read.length} |`
    );
  }
  console.log("\n| rule | " + FOLDERS.map((f) => `${f.folder}: files | ${f.folder}: findings`).join(" | ") + " |");
  console.log("|---|" + FOLDERS.map(() => "---|---|").join("") );
  for (const rule of RULES) {
    const cells = FOLDERS.map(({ folder }) => {
      const of = rows.filter((r) => r.folder === folder && r.counts.has(rule));
      return `${of.length} | ${of.reduce((n, r) => n + r.counts.get(rule)!, 0)}`;
    });
    console.log(`| ${rule} | ${cells.join(" | ")} |`);
  }
  return rows.every((r) => r.expected) ? 0 : 1;
}

// awaited at the top level, as in measure-corpus.ts (TS1378 there)
// @ts-expect-error TS1378
process.exitCode = await main();
