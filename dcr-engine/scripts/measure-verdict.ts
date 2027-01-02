// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Judges the model documents of the process corpus of a checkout of the
// specification repository with the command line `kumbuka-dcr validate` and
// the default limits, or the state limit given with --state-limit, which is
// handed to the command line as it stands (src/kumbuka/caseCli.ts
// `kumbukaDcr`, called as a function, not as a process) and prints one line
// per file: the verdict the
// command prints on stdout, the exit it gives, the identifiers of the defects,
// the reasons of the points not proven, complete yes/no, the number of states,
// the dead events, the number of witness traces, of those with assumptions,
// and of those that failed to replay, and the comparison with the field
// `search` of the .expected.json beside the file; then every entry not equal
// and not decided, and the sums per folder. Every witness trace without
// assumptions is replayed with replayWitness, and counted replayed only where
// the replay succeeds; where the second import, for the replay, refuses a
// file that has traces without assumptions, none is replayed and the row is
// not as expected, with that error named. The corpus is read where it
// lies; nothing of it is copied. Not part of CI and not a test
// (docs/facts/verdict.md V12).
//
// Measured: every *.xml that is no *.canonical.xml of
// design/process-corpus/v2/models/ and design/process-corpus/v2/measurement/.
// A file that cannot be read, or that is no Kumbuka model, is a row with its
// reason.
//
// The comparison with `search` (compare below): each entry of the list is
// equal, not equal or not decided against the answers of the verdict.
// - deadlock reachable: equal where at least one deadlock is found (each
//   comes with its witness trace);
// - deadlock none: equal where none is found and the search is complete;
// - accepting reachable: equal where an accepting marking (an ended run) is
//   reachable, with its witness trace;
// - accepting none: equal where it is not reachable and the search is complete;
// - event reachable: equal where the event is reachable, with its witness
//   trace, under an instance address that reads, without its ordinals, as the
//   address of the entry;
// - event dead: equal where no such event is reachable and the search is
//   complete.
// A deadlock, accepting marking or event found against `none` or `dead`
// (with or without a witness trace), one found without a witness trace
// against `reachable`, and none against `reachable` in a complete search, is
// not equal. Where the search is not complete and has not reached the answer
// at all, it is undetermined: not decided, with the limits reached as the
// reason, against any expectation.
// An entry of a file that is not searched, or whose event names no event of
// the model, is not equal. No expectation is translated or read otherwise.
//
// As expected: in models/, exit 0 without a defect; in every folder, a row
// with a verdict, no witness trace that failed to replay, no import for the
// replay refused and no entry of `search` not equal.
//
// Exit: 2 when the arguments are not <spec checkout> [--state-limit <n>]
// (no checkout given, or other options than exactly --state-limit <n>), or
// when a folder is missing or holds no file to measure; else 1 when a row is
// not as expected (an entry of `search` not equal included) or is an input
// error; else 3 when an entry of `search` is not decided; else 0.
//
// Usage, from dcr-engine/: yarn measure-verdict <spec checkout> [--state-limit <n>]

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { kumbukaDcr } from "../src/kumbuka/caseCli";
import { importProcessModel } from "../src/kumbuka/importProcessModel";
import { buildIndex, kumbukaId, type RunIndex } from "../src/kumbuka/runIndex";
import { replayWitness } from "../src/kumbuka/searchWitness";
import type { WitnessClaim } from "../src/kumbuka/searchTypes";
import type { KumbukaGraph } from "../src/kumbuka/types";
import type { Verdict } from "../src/kumbuka/verdict";

const V2 = "design/process-corpus/v2";
const FOLDERS = [
  { folder: "models", noDefect: true },
  { folder: "measurement", noDefect: false },
];

type Outcome = "equal" | "not equal" | "not decided";

interface Entry {
  property: string;
  answer: string;
  event?: string;
  source?: string;
}

interface Compared {
  entry: Entry;
  outcome: Outcome;
  observed: string;
}

interface Row {
  folder: string;
  file: string;
  error?: string;
  verdict?: Verdict;
  exit?: number;
  witnesses: number;
  assumed: number;
  // the traces whose replay succeeded, and those whose replay failed
  replayed: number;
  failed: string[];
  // the second import, for the replay, refused the file
  replayError?: string;
  // null where the .expected.json carries no field `search`
  search: Compared[] | null;
  searchError?: string;
  expected: boolean;
}

type Answers = NonNullable<Verdict["answers"]>;

// every witness trace of the answers with the claim it makes
function claims(v: Verdict): Array<{ witness: Answers["deadlocks"][number]["witness"]; claim: WitnessClaim; name: string }> {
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

// the field `search` of the .expected.json beside a file: null where there is
// none, an error where the file or the field cannot be read as a list of entries
function readSearch(file: string): { entries: Entry[] | null; error?: string } {
  const expected = file.replace(/\.xml$/, ".expected.json");
  if (!existsSync(expected)) return { entries: null };
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(expected, "utf8"));
  } catch (e) {
    return { entries: null, error: `${path.basename(expected)} cannot be read: ${(e as Error).message}` };
  }
  if (json === null || typeof json !== "object" || !Object.prototype.hasOwnProperty.call(json, "search")) return { entries: null };
  const search = (json as { search: unknown }).search;
  const isEntry = (x: unknown): x is Entry =>
    x !== null &&
    typeof x === "object" &&
    typeof (x as Entry).property === "string" &&
    typeof (x as Entry).answer === "string" &&
    ((x as Entry).event === undefined || typeof (x as Entry).event === "string");
  if (!Array.isArray(search) || !search.every(isEntry)) return { entries: null, error: `the field search of ${path.basename(expected)} is no list of entries` };
  return { entries: search };
}

// the instance address of an atomic event without its ordinals: the k:ids of
// the sub-processes that hold it, from the outermost, and its own k:id
function addressWithoutOrdinals(index: RunIndex, event: string): string {
  const parts = [kumbukaId(index, event)];
  for (let g = index.container.get(event)!; g !== null; g = index.container.get(g)!) parts.unshift(kumbukaId(index, g));
  return parts.join("/");
}

function compare(entry: Entry, a: Answers | null, index: RunIndex | null): Compared {
  const result = (outcome: Outcome, observed: string): Compared => ({ entry, outcome, observed });
  if (a === null || index === null) return result("not equal", "not searched");
  const limits = `undetermined, search not complete (limit ${a.limits.join(", ")})`;
  // `witnessed`: reached with a witness trace; `found`: reached at all
  const reachable = (witnessed: boolean, found: boolean, what: string) =>
    witnessed
      ? result("equal", `${what} reachable with a witness trace`)
      : found
      ? result("not equal", `${what} reachable without a witness trace`)
      : a.complete
      ? result("not equal", `${what} not reachable, search complete`)
      : result("not decided", limits);
  const never = (witnessed: boolean, found: boolean, what: string) =>
    found
      ? result("not equal", `${what} reachable${witnessed ? " with a witness trace" : ""}`)
      : a.complete
      ? result("equal", `${what} not reachable, search complete`)
      : result("not decided", limits);
  const known = (answer: string, values: string[]) => values.includes(answer);
  switch (entry.property) {
    case "deadlock":
      if (entry.event !== undefined || !known(entry.answer, ["reachable", "none"])) break;
      return (entry.answer === "reachable" ? reachable : never)(
        a.deadlocks.some((d) => d.witness !== undefined),
        a.deadlocks.length > 0,
        `${a.deadlocks.length} deadlock(s)`
      );
    case "accepting":
      if (entry.event !== undefined || !known(entry.answer, ["reachable", "none"])) break;
      return (entry.answer === "reachable" ? reachable : never)(
        a.accepting.reachable === true && a.accepting.witness !== undefined,
        a.accepting.reachable === true,
        "accepting marking"
      );
    case "event": {
      if (entry.event === undefined || !known(entry.answer, ["reachable", "dead"])) break;
      const events = a.events.filter((e) => addressWithoutOrdinals(index, e.event) === entry.event);
      if (events.length === 0) return result("not equal", `no atomic event of the model has the address ${entry.event}`);
      return (entry.answer === "reachable" ? reachable : never)(
        events.some((e) => e.reachable === true && e.witness !== undefined),
        events.some((e) => e.reachable === true),
        `event ${entry.event}`
      );
    }
  }
  return result("not equal", `no entry of a known form (property ${entry.property}, answer ${entry.answer}${entry.event === undefined ? "" : `, event ${entry.event}`})`);
}

async function measure(folder: string, dir: string, file: string, noDefect: boolean, options: string[]): Promise<Row> {
  const full = path.join(dir, file);
  const expectation = readSearch(full);
  const row: Row = { folder, file, witnesses: 0, assumed: 0, replayed: 0, failed: [], search: null, searchError: expectation.error, expected: false };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(readFileSync(full));
  } catch (e) {
    return { ...row, error: `cannot be read: ${(e as Error).message}` };
  }
  const cli = await kumbukaDcr(["validate", full, ...options], () => bytes);
  if (cli.stdout === "") return { ...row, error: cli.stderr.trim() };
  const v = JSON.parse(cli.stdout) as Verdict;
  row.verdict = v;
  row.exit = cli.exit;
  const traces = claims(v);
  row.witnesses = traces.length;
  row.assumed = traces.filter((t) => t.witness.assumptions.length > 0).length;
  // the graph the verdict judged, imported again for the replay and the addresses
  const imported = await importProcessModel(bytes);
  const graph = imported.ok ? (imported as { graph: KumbukaGraph }).graph : null;
  if (graph === null && traces.length > row.assumed) row.replayError = "the import for the replay refuses the file";
  if (graph !== null)
    for (const t of traces) {
      if (t.witness.assumptions.length > 0) continue;
      const replay = replayWitness(graph, t.witness, t.claim);
      if (replay.replayed) row.replayed++;
      else row.failed.push(`${t.name}: ${replay.message}`);
    }
  if (expectation.entries !== null) {
    const index = graph !== null && v.answers !== null ? buildIndex(graph) : null;
    row.search = expectation.entries.map((e) => compare(e, v.answers, index));
  }
  row.expected =
    row.failed.length === 0 &&
    row.replayError === undefined &&
    row.searchError === undefined &&
    !(row.search ?? []).some((c) => c.outcome === "not equal") &&
    (!noDefect || (row.exit === 0 && v.defects.length === 0));
  return row;
}

async function main(): Promise<number> {
  const [spec, ...options] = process.argv.slice(2);
  if (!spec || !(options.length === 0 || (options.length === 2 && options[0] === "--state-limit"))) {
    console.error("usage: measure-verdict <spec checkout> [--state-limit <n>]");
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
    for (const name of names) rows.push(await measure(folder, dir, name, noDefect, options));
  }

  const list = (xs: string[]) => [...new Set(xs)].join(", ") || "-";
  const count = (r: Row, o: Outcome) => (r.search ?? []).filter((c) => c.outcome === o).length;
  const searchCell = (r: Row) =>
    r.searchError ? `error: ${r.searchError}` : r.search === null ? "no field search" : `${r.search.length} entries: ${count(r, "equal")} equal, ${count(r, "not equal")} not equal, ${count(r, "not decided")} not decided`;
  console.log("| folder | file | verdict | exit | defects | unproven | complete | states | dead events | witnesses | with assumptions | replay failed | search | as expected |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) {
    if (r.error) {
      console.log(`| ${r.folder} | ${r.file} | input error: ${r.error} | | | | | | | | | | ${searchCell(r)} | no |`);
      continue;
    }
    const v = r.verdict!;
    const a = v.answers;
    const dead = a ? a.deadEvents.map((e) => a.events.find((x) => x.event === e)!.id) : [];
    console.log(
      `| ${r.folder} | ${r.file} | ${v.verdict} | ${r.exit} | ${list(v.defects.map((d) => d.id))} | ${v.unproven === null ? "not searched" : list(v.unproven.map((u) => u.reason))} | ${
        a ? (a.complete ? "yes" : `no (${a.limits.join(", ")})`) : "not searched"
      } | ${a ? a.states : "-"} | ${dead.join(" ") || "-"} | ${r.witnesses} | ${r.assumed} | ${r.failed.length}${r.replayError ? ` (${r.replayError})` : ""} | ${searchCell(r)} | ${r.expected ? "yes" : "no"} |`
    );
  }
  for (const r of rows) for (const f of r.failed) console.log(`replay failed: ${r.folder}/${r.file}: ${f}`);
  for (const r of rows) if (r.replayError) console.log(`replay not run: ${r.folder}/${r.file}: ${r.replayError}`);
  for (const r of rows)
    if (r.assumed > 0) console.log(`witness traces with assumptions: ${r.folder}/${r.file}: ${claims(r.verdict!).filter((t) => t.witness.assumptions.length > 0).map((t) => t.name).join(", ")}`);
  for (const r of rows)
    for (const c of r.search ?? [])
      if (c.outcome !== "equal")
        console.log(
          `search ${c.outcome}: ${r.folder}/${r.file}: ${c.entry.property}${c.entry.event === undefined ? "" : ` ${c.entry.event}`} expected ${c.entry.answer}, observed ${c.observed}`
        );

  console.log(
    "\n| folder | files | valid | unproven | defect | exit 0 | exit 1 | input error | with dead call | witnesses | with assumptions | replayed | replay failed | files with search | entries | equal | not equal | not decided | not as expected |"
  );
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const { folder } of FOLDERS) {
    const of = rows.filter((r) => r.folder === folder);
    const judged = of.filter((r) => r.verdict);
    const verdicts = (value: string) => judged.filter((r) => r.verdict!.verdict === value).length;
    const sum = (f: (r: Row) => number) => of.reduce((n, r) => n + f(r), 0);
    console.log(
      `| ${folder} | ${of.length} | ${verdicts("valid")} | ${verdicts("unproven")} | ${verdicts("defect")} | ${judged.filter((r) => r.exit === 0).length} | ${
        judged.filter((r) => r.exit === 1).length
      } | ${of.length - judged.length} | ${judged.filter((r) => r.verdict!.defects.some((d) => d.kind === "call-dead")).length} | ${sum((r) => r.witnesses)} | ${sum(
        (r) => r.assumed
      )} | ${sum((r) => r.replayed)} | ${sum((r) => r.failed.length)} | ${of.filter((r) => r.search !== null).length} | ${sum(
        (r) => (r.search ?? []).length
      )} | ${sum((r) => count(r, "equal"))} | ${sum((r) => count(r, "not equal"))} | ${sum((r) => count(r, "not decided"))} | ${
        of.filter((r) => !r.expected || r.error).length
      } |`
    );
  }
  if (rows.some((r) => !r.expected || r.error)) return 1;
  return rows.some((r) => count(r, "not decided") > 0) ? 3 : 0;
}

// awaited at the top level, as in measure-corpus.ts (TS1378 there)
// @ts-expect-error TS1378
process.exitCode = await main();
