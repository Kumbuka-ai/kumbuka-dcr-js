// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Runs the importer over the process corpus of a checkout of the
// specification repository and prints one line per file: the file, the
// expected verdict, the observed verdict and whether they agree. The corpus is
// read where it lies; nothing of it is copied. Not part of CI and not a test.
//
// Usage: yarn workspace dcr-engine measure-corpus <spec checkout> [<dir of make_large.py output>]

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { importProcessModel } from "../src/kumbuka/importProcessModel";
import type { Limits, LimitName } from "../src/kumbuka/limits";
import type { ImportResult } from "../src/kumbuka/types";

interface Expectation {
  verdict: "accepted" | "refused";
  rule?: string;
  limit?: LimitName;
  limits?: Partial<Limits>;
}

interface Row {
  file: string;
  expected: string;
  observed: string;
  equal: boolean;
}

const CORPUS = "design/process-corpus";

const limitsOf = (value: unknown): Partial<Limits> => {
  const out: Partial<Limits> = {};
  if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) if (k.startsWith("max-") && typeof v === "number") out[k as LimitName] = v;
  return out;
};

function hostileExpectation(json: any): Expectation {
  // a document above a limit names the limit it exceeds in acceptedWith
  const above = Object.keys(json.acceptedWith ?? {}).find((k) => k.startsWith("max-")) as LimitName | undefined;
  return { verdict: "refused", rule: json.rule, ...(above ? { limit: above } : {}) };
}

const describeExpected = (e: Expectation) =>
  e.verdict === "accepted"
    ? `accepted${e.limits && Object.keys(e.limits).length ? ` (${JSON.stringify(e.limits)})` : ""}`
    : `refused ${e.rule}${e.limit ? ` ${e.limit}` : ""}`;

function describeObserved(r: ImportResult): string {
  if (r.ok) {
    const g = r.graph;
    if (r.mode === "upstream") return `accepted (upstream, ${g.events.size} events)`;
    const k = r.graph.kumbuka;
    const calls = k.calls.length ? `, ${k.calls.length} call(s) placed: ${k.calls.map((c) => `${c.section} <- ${c.process}@${c.version}`).join("; ")}` : "";
    return `accepted (kumbuka, ${g.events.size} events, ${k.relations.length} relations, ${Object.keys(k.variables).length} variables${calls})`;
  }
  const first = r.findings
    .slice(0, 3)
    .map((f) => `${f.rule}${f.limit ? ` ${f.limit}` : ""}`)
    .join(", ");
  return `refused (${r.mode}) ${[...new Set(r.findings.map((f) => f.rule + (f.limit ? ` ${f.limit}` : "")))].join(", ")}; first: ${r.findings[0].message}${r.findings.length > 3 ? ` [+${r.findings.length - 1} more]` : ""}`.replace(first, first);
}

function agrees(e: Expectation, r: ImportResult): boolean {
  if (e.verdict === "accepted") return r.ok;
  if (r.ok) return false;
  return r.findings.some((f) => f.rule === e.rule && (e.limit === undefined || f.limit === e.limit));
}

async function measure(file: string, label: string, e: Expectation, rows: Row[]) {
  const result = await importProcessModel(new Uint8Array(readFileSync(file)), e.limits);
  rows.push({ file: label, expected: describeExpected(e), observed: describeObserved(result), equal: agrees(e, result) });
}

const xmlFiles = (dir: string, filter: (name: string) => boolean) =>
  existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".xml") && filter(n)).sort() : [];

async function main() {
  const [spec, large] = process.argv.slice(2);
  if (!spec) throw new Error("usage: measure-corpus <spec checkout> [<make_large output dir>]");
  const rows: Row[] = [];
  const hostile = path.join(spec, CORPUS, "v2/hostile");
  for (const name of xmlFiles(hostile, (n) => n.startsWith("reading-"))) {
    const json = JSON.parse(readFileSync(path.join(hostile, name.replace(/\.xml$/, ".expected.json")), "utf8"));
    await measure(path.join(hostile, name), `v2/hostile/${name}`, hostileExpectation(json), rows);
  }
  for (const name of xmlFiles(path.join(hostile, "base"), () => true))
    await measure(path.join(hostile, "base", name), `v2/hostile/base/${name}`, { verdict: "accepted" }, rows);
  const limits = path.join(spec, CORPUS, "v2/limits");
  for (const name of xmlFiles(limits, (n) => !n.endsWith(".canonical.xml"))) {
    const json = JSON.parse(readFileSync(path.join(limits, name.replace(/\.xml$/, ".expected.json")), "utf8"));
    await measure(path.join(limits, name), `v2/limits/${name}`, { verdict: "accepted", limits: limitsOf(json.limits) }, rows);
  }
  const format = path.join(spec, CORPUS, "format");
  for (const name of xmlFiles(format, (n) => n.startsWith("example-")))
    await measure(path.join(format, name), `format/${name}`, { verdict: "accepted" }, rows);
  const graphs = path.join(spec, CORPUS, "measurement/validator-2026-12/graphs");
  for (const name of xmlFiles(graphs, () => true))
    await measure(path.join(graphs, name), `measurement/validator-2026-12/graphs/${name}`, { verdict: "accepted" }, rows);
  if (large) {
    for (const name of xmlFiles(path.join(large, "hostile"), () => true)) {
      const json = JSON.parse(readFileSync(path.join(hostile, name.replace(/\.xml$/, ".expected.json")), "utf8"));
      await measure(path.join(large, "hostile", name), `make_large: hostile/${name}`, hostileExpectation(json), rows);
    }
    for (const name of xmlFiles(path.join(large, "limits"), (n) => !n.endsWith(".canonical.xml"))) {
      const json = JSON.parse(readFileSync(path.join(limits, name.replace(/\.xml$/, ".expected.json")), "utf8"));
      await measure(path.join(large, "limits", name), `make_large: limits/${name}`, { verdict: "accepted", limits: limitsOf(json.limits) }, rows);
    }
  }
  const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  console.log("| Datei | erwartet | beobachtet | gleich |");
  console.log("|---|---|---|---|");
  for (const r of rows) console.log(`| ${cell(r.file)} | ${cell(r.expected)} | ${cell(r.observed)} | ${r.equal ? "ja" : "nein"} |`);
  const unequal = rows.filter((r) => !r.equal).length;
  console.log(`\n${rows.length} files, ${rows.length - unequal} equal, ${unequal} not equal`);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
