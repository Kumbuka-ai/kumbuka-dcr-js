// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Searches (src/kumbuka/search.ts) the measurement graphs of the process corpus
// of a checkout of the specification repository and prints one line per file:
// not searched with the identifiers of the start findings, or complete yes/no,
// the number of states, of deadlocks, the dead events and whether an accepting
// marking is reachable; then the sums. The corpus is read where it lies;
// nothing of it is copied. Not part of CI and not a test
// (docs/facts/search.md S12).
//
// Measured: every *.xml that is no *.canonical.xml of
// design/process-corpus/v2/measurement/, with the default limits.
//
// Exit: 1 when a file cannot be read, its import fails or it is imported in
// mode upstream, 2 when the folder is
// missing or holds no file to measure, else 0; the answers decide nothing.
//
// Usage, from dcr-engine/: yarn measure-search <spec checkout>

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { importProcessModel } from "../src/kumbuka/importProcessModel";
import { searchKumbukaModel } from "../src/kumbuka/search";

const FOLDER = "design/process-corpus/v2/measurement";

type Row = { file: string; error?: string; line: string; searched: boolean; complete?: boolean; deadlocks?: number; dead?: number; accepting?: string };

async function measure(dir: string, file: string): Promise<Row> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(readFileSync(path.join(dir, file)));
  } catch (e) {
    return { file, error: `cannot be read: ${(e as Error).message}`, line: "", searched: false };
  }
  const imported = await importProcessModel(bytes);
  if (!imported.ok) return { file, error: `refused by the import: ${imported.findings[0]?.message}`, line: "", searched: false };
  if (imported.mode !== "kumbuka") return { file, error: "imported in mode upstream", line: "", searched: false };
  const result = searchKumbukaModel(imported.graph);
  if (!result.searched) {
    const rules = [...new Set(result.findings.map((f) => f.rule))].join(", ");
    return { file, line: `| ${file} | not searched: ${rules} | | | | | |`, searched: false };
  }
  const dead = result.deadEvents.map((e) => result.events.find((x) => x.event === e)!.id);
  const accepting = String(result.accepting.reachable);
  return {
    file,
    searched: true,
    complete: result.complete,
    deadlocks: result.deadlocks.length,
    dead: dead.length,
    accepting,
    line: `| ${file} | searched | ${result.complete ? "yes" : `no (${result.limits.join(", ")})`} | ${result.states} | ${result.deadlocks.length} | ${dead.join(" ") || "-"} | ${accepting} |`,
  };
}

async function main(): Promise<number> {
  const [spec] = process.argv.slice(2);
  if (!spec) {
    console.error("usage: measure-search <spec checkout>");
    return 2;
  }
  const dir = path.join(spec, FOLDER);
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".xml") && !n.endsWith(".canonical.xml")).sort();
  } catch (e) {
    console.error(`error of the measurement: ${FOLDER} cannot be read: ${(e as Error).message}`);
    return 2;
  }
  if (names.length === 0) {
    console.error(`error of the measurement: ${FOLDER} holds no file to measure`);
    return 2;
  }
  const rows: Row[] = [];
  for (const name of names) rows.push(await measure(dir, name));

  console.log("| file | search | complete | states | deadlocks | dead events | accepting reachable |");
  console.log("|---|---|---|---|---|---|---|");
  for (const r of rows) console.log(r.error ? `| ${r.file} | input error: ${r.error} | | | | | |` : r.line);

  const searched = rows.filter((r) => r.searched);
  console.log("\n| files | not searched | searched | complete | with deadlock | with dead event | accepting reachable | input error |");
  console.log("|---|---|---|---|---|---|---|---|");
  console.log(
    `| ${rows.length} | ${rows.filter((r) => !r.searched && !r.error).length} | ${searched.length} | ${searched.filter((r) => r.complete).length} | ${searched.filter((r) => r.deadlocks! > 0).length} | ${searched.filter((r) => r.dead! > 0).length} | ${searched.filter((r) => r.accepting === "true").length} | ${rows.filter((r) => r.error).length} |`
  );
  return rows.some((r) => r.error) ? 1 : 0;
}

// awaited at the top level, as in measure-corpus.ts (TS1378 there)
// @ts-expect-error TS1378
process.exitCode = await main();
