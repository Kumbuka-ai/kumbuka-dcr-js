// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Judges (src/kumbuka/verdict.ts, the function behind `kumbuka-dcr validate`)
// the model documents of the process corpus of a checkout of the specification
// repository with the default limits and prints one line per file: the
// verdict, the exit `kumbuka-dcr validate` gives, the identifiers of the
// defects, the reasons of the points not proven, complete yes/no, the number
// of states, the dead events, the number of witness traces, of those with
// assumptions, and of those that failed to replay; then the sums per folder.
// Every witness trace without assumptions is replayed with replayWitness. The
// corpus is read where it lies; nothing of it is copied. Not part of CI and not
// a test (docs/facts/verdict.md).
//
// Measured: every *.xml that is no *.canonical.xml of
// design/process-corpus/v2/models/ and design/process-corpus/v2/measurement/.
// A file that cannot be read, or that is no Kumbuka model, is a row with its
// reason. Where the .expected.json beside a model carries a field `search`,
// the row says that the expectation was not compared.
//
// As expected: in models/, exit 0 without a defect; in every folder, a row
// with a verdict and no witness trace that failed to replay.
//
// Exit: 1 when a row is not as expected, is an input error or has a `search`
// expectation not compared, 2 when a folder is missing or holds no file to
// measure, else 0.
//
// Usage, from dcr-engine/: yarn measure-verdict <spec checkout>

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { importProcessModel } from "../src/kumbuka/importProcessModel";
import { replayWitness } from "../src/kumbuka/searchWitness";
import type { WitnessClaim } from "../src/kumbuka/searchTypes";
import type { KumbukaGraph } from "../src/kumbuka/types";
import { validateKumbukaModel, type Verdict } from "../src/kumbuka/verdict";

const V2 = "design/process-corpus/v2";
const FOLDERS = [
  { folder: "models", noDefect: true },
  { folder: "measurement", noDefect: false },
];

interface Row {
  folder: string;
  file: string;
  error?: string;
  verdict?: Verdict;
  exit?: number;
  witnesses: number;
  assumed: number;
  failed: string[];
  searchExpectation: boolean;
  expected: boolean;
}

// every witness trace of the answers with the claim it makes
function claims(v: Verdict): Array<{ witness: NonNullable<Verdict["answers"]>["deadlocks"][number]["witness"]; claim: WitnessClaim; name: string }> {
  const a = v.answers;
  if (a === null) return [];
  return [
    ...a.deadlocks.map((d, i) => ({ witness: d.witness, claim: { kind: "deadlock" } as WitnessClaim, name: `deadlock ${i}` })),
    ...a.stuck.map((d, i) => ({ witness: d.witness, claim: { kind: "stuck" } as WitnessClaim, name: `stuck ${i}` })),
    ...(a.accepting.witness ? [{ witness: a.accepting.witness, claim: { kind: "accepting" } as WitnessClaim, name: "accepting" }] : []),
    ...a.events.flatMap((e) =>
      e.witness ? [{ witness: e.witness, claim: { kind: "event", event: e.event, acted: e.acted ?? false } as WitnessClaim, name: `event ${e.id}` }] : []
    ),
  ];
}

function hasSearchExpectation(file: string): boolean {
  const expected = file.replace(/\.xml$/, ".expected.json");
  if (!existsSync(expected)) return false;
  try {
    const json = JSON.parse(readFileSync(expected, "utf8"));
    return json !== null && typeof json === "object" && Object.prototype.hasOwnProperty.call(json, "search");
  } catch {
    return false;
  }
}

async function measure(folder: string, dir: string, file: string, noDefect: boolean): Promise<Row> {
  const full = path.join(dir, file);
  const row: Row = { folder, file, witnesses: 0, assumed: 0, failed: [], searchExpectation: hasSearchExpectation(full), expected: false };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(readFileSync(full));
  } catch (e) {
    return { ...row, error: `cannot be read: ${(e as Error).message}` };
  }
  const result = await validateKumbukaModel(bytes);
  if (!result.ok) return { ...row, error: result.message };
  const v = result.verdict;
  row.verdict = v;
  row.exit = v.verdict === "defect" ? 1 : 0;
  const traces = claims(v);
  row.witnesses = traces.length;
  row.assumed = traces.filter((t) => t.witness.assumptions.length > 0).length;
  if (traces.length > row.assumed) {
    // the graph the verdict judged, imported again for the replay
    const imported = await importProcessModel(bytes);
    const graph = (imported as { graph: KumbukaGraph }).graph;
    for (const t of traces) {
      if (t.witness.assumptions.length > 0) continue;
      const replay = replayWitness(graph, t.witness, t.claim);
      if (!replay.replayed) row.failed.push(`${t.name}: ${replay.message}`);
    }
  }
  row.expected = row.failed.length === 0 && (!noDefect || (row.exit === 0 && v.defects.length === 0));
  return row;
}

async function main(): Promise<number> {
  const [spec] = process.argv.slice(2);
  if (!spec) {
    console.error("usage: measure-verdict <spec checkout>");
    return 2;
  }
  const rows: Row[] = [];
  for (const { folder, noDefect } of FOLDERS) {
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
    for (const name of names) rows.push(await measure(folder, dir, name, noDefect));
  }

  const list = (xs: string[]) => [...new Set(xs)].join(", ") || "-";
  console.log("| folder | file | verdict | exit | defects | unproven | complete | states | dead events | witnesses | with assumptions | replay failed | search expectation | as expected |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) {
    const s = r.searchExpectation ? "not compared" : "-";
    if (r.error) {
      console.log(`| ${r.folder} | ${r.file} | input error: ${r.error} | | | | | | | | | | ${s} | no |`);
      continue;
    }
    const v = r.verdict!;
    const a = v.answers;
    const dead = a ? a.deadEvents.map((e) => a.events.find((x) => x.event === e)!.id) : [];
    console.log(
      `| ${r.folder} | ${r.file} | ${v.verdict} | ${r.exit} | ${list(v.defects.map((d) => d.id))} | ${v.unproven === null ? "not searched" : list(v.unproven.map((u) => u.reason))} | ${
        a ? (a.complete ? "yes" : `no (${a.limits.join(", ")})`) : "not searched"
      } | ${a ? a.states : "-"} | ${dead.join(" ") || "-"} | ${r.witnesses} | ${r.assumed} | ${r.failed.length} | ${s} | ${r.expected && !r.searchExpectation ? "yes" : "no"} |`
    );
  }
  for (const r of rows) for (const f of r.failed) console.log(`replay failed: ${r.folder}/${r.file}: ${f}`);

  console.log(
    "\n| folder | files | valid | unproven | defect | exit 0 | exit 1 | input error | with dead call | witnesses | with assumptions | replayed | replay failed | search expectation not compared | not as expected |"
  );
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const { folder } of FOLDERS) {
    const of = rows.filter((r) => r.folder === folder);
    const judged = of.filter((r) => r.verdict);
    const count = (value: string) => judged.filter((r) => r.verdict!.verdict === value).length;
    const sum = (f: (r: Row) => number) => of.reduce((n, r) => n + f(r), 0);
    console.log(
      `| ${folder} | ${of.length} | ${count("valid")} | ${count("unproven")} | ${count("defect")} | ${judged.filter((r) => r.exit === 0).length} | ${
        judged.filter((r) => r.exit === 1).length
      } | ${of.length - judged.length} | ${judged.filter((r) => r.verdict!.defects.some((d) => d.kind === "call-dead")).length} | ${sum((r) => r.witnesses)} | ${sum(
        (r) => r.assumed
      )} | ${sum((r) => r.witnesses - r.assumed - r.failed.length)} | ${sum((r) => r.failed.length)} | ${of.filter((r) => r.searchExpectation).length} | ${
        of.filter((r) => !r.expected || r.error || r.searchExpectation).length
      } |`
    );
  }
  return rows.every((r) => r.expected && !r.error && !r.searchExpectation) ? 0 : 1;
}

// awaited at the top level, as in measure-corpus.ts (TS1378 there)
// @ts-expect-error TS1378
process.exitCode = await main();
