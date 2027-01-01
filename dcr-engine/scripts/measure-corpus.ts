// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Runs the importer over the whole process corpus of a checkout of the
// specification repository and prints one line per file: folder, file, class,
// expected and observed result, whether they agree (`gleich`), whether the
// rule agrees (`Regel gleich`) and the calls. The corpus is read where it
// lies; nothing of it is copied. Not part of CI and not a test.
//
// What is measured, per folder of design/process-corpus/ (docs/facts/import.md,
// I12):
// - v2/hostile/*.xml (not base/): selected by the field `class` of the
//   .expected.json. `reading`: expected refused; the verdict decides `gleich`,
//   the rule (and the limit) is compared in its own column. `content`: not
//   measured (the kernel's and check.py's), unless the expectation names a
//   guard rule the fork checks (G1, G1v, G1b, G1i, G1e): then expected refused
//   with that rule.
// - v2/models/*.xml, v2/measurement/*.xml (not .canonical.xml): expected
//   accepted, every guard parsed, every call placed.
// - v2/models/*.canonical.xml, v2/measurement/*.canonical.xml: each in a folder
//   of its own (`v2/models canonical`, `v2/measurement canonical`), expected
//   accepted, every guard parsed, every call placed, the calls counted on the
//   canonical file itself; a .canonical.xml has no .expected.json of its own.
// - with --measurement <dir>, the documents make_measurement.py --out writes
//   into <dir>/measurement/ (the versions above 256 KiB, G2): each with an
//   .expected.json in v2/measurement/ that names `generated` and no file there
//   is held against its sha256 and measured as v2/measurement/ (the calls
//   counted on its canonical file in <dir>/measurement/), and its canonical
//   file, held against canonicalSha256, as v2/measurement canonical.
// - v2/generated/<model>/*.xml: the verdict of the .expected.json next to it.
//   Accepted: as models/. Refused with a rule the fork checks (10c-*, a guard
//   rule): expected refused with it. Refused with the rule S24m (a content rule
//   of FORMAT 14 the fork leaves to the kernel and check.py): not measured.
//   Refused otherwise: expected refused, the verdict decides.
// - v2/limits/*.xml, v2/hostile/base/*.xml, format/example-*.xml: expected
//   accepted, with the limits of the .expected.json for limits/; every guard of
//   the examples parsed.
// - measurement/validator-2026-12/graphs/*.xml (the originals, FORMAT before
//   version 3): expected refused; no rule is given, the observed one is shown.
// - with the second argument, the documents make_large.py writes there, each
//   held against the sha256 of its .expected.json, where that carries one,
//   before it is measured.
// For every accepted file the calls are counted on the document itself, at its
// .canonical.xml where the .expected.json names one (count-calls.ts, nothing
// of src/kumbuka/), and every call must be placed at its placeholder with the
// events of the called model.
// An expected acceptance agrees only with an acceptance in mode kumbuka: an
// acceptance in mode upstream places no call and parses no guard, and does not
// agree. An expected refusal agrees only when the import reports a rule other
// than upstream-import: a refusal by upstream-import alone is the upstream path
// giving up, not a refusal the reader measured. The rows the import read in
// mode upstream are counted per folder and named after the summary.
//
// In v2/hostile/ (not base/), v2/limits/, v2/models/, v2/measurement/ and
// v2/generated/, a file without its .expected.json, or an .expected.json
// without its file, is a row of its own (`nicht vorhanden`), which leaves the
// exit as it is; v2/hostile/base/ and format/ have no .expected.json. A folder
// that is missing or empty is an error of the measurement, and so is a value
// of an expectation the measurement does not know: a `class` of v2/hostile/
// other than reading or content, a `verdict` of v2/generated/ other than
// accepted or refused, and a `verdict` other than refused in v2/hostile/ or
// other than accepted in v2/limits/, v2/models/, v2/measurement/, where the
// .expected.json carries one.
// Each of these folders (v2/hostile/ without base/, v2/limits/, v2/models/,
// v2/measurement/ and each folder of v2/generated/) first gets a pass over
// the files of the folder whose name ends in .expected.json, paired or
// orphaned, before its xml files are listed (and so before "no file to
// measure") and before its first row (checkExpectations): each is read, and
// one that is not JSON is an error of the measurement; one whose name ends in
// .canonical.expected.json is an error of the measurement, since a
// .canonical.xml has no expectation of its own (build concept, section 7);
// one that is JSON but not an object (null, a number, a string, an array) is
// an error of the measurement; every other is held to the values above. Each
// error of this pass names the file, and the value where there is one. The
// checks of the paired and the orphaned expectations below run as before.
//
// Exit: 1 when a row does not agree, 2 on an error of the measurement, else 0.
//
// Usage: yarn workspace dcr-engine measure-corpus <spec checkout> [<dir of make_large.py output>]
//          [--measurement <dir of make_measurement.py --out output>]

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { importProcessModel } from "../src/kumbuka/importProcessModel";
import type { Limits, LimitName } from "../src/kumbuka/limits";
import type { ImportResult, KumbukaGraph } from "../src/kumbuka/types";
import { countCalls, type CountedCall } from "./count-calls";

const CORPUS = "design/process-corpus";
const GUARD_RULES = ["G1", "G1v", "G1b", "G1i", "G1e"];
const forkChecks = (rule: string) => rule.startsWith("10c-") || GUARD_RULES.includes(rule);

type Expectation =
  | {
      verdict: "accepted";
      limits?: Partial<Limits>;
      // every guard of the model parsed
      guards?: boolean;
      // the calls counted on the document; a string when they could not be counted
      calls: CountedCall[] | string;
      // where they were counted
      countedOn: string;
      sha256?: string;
    }
  | {
      verdict: "refused";
      rule?: string;
      limit?: LimitName;
      // reading: the verdict decides; rule: verdict and rule decide
      decidedBy: "verdict" | "rule";
      sha256?: string;
    }
  | { verdict: "not measured"; reason: string; limits?: Partial<Limits> };

type Equal = "ja" | "nein" | "nicht gemessen" | "nicht vorhanden";

interface Row {
  folder: string;
  file: string;
  cls: string;
  expected: string;
  observed: string;
  equal: Equal;
  ruleEqual: "ja" | "nein" | "-";
  calls: string;
  // the mode the import observed, once it ran
  mode?: "kumbuka" | "upstream";
}

class MeasurementError extends Error {}

const rows: Row[] = [];
const callFiles: string[] = [];

// a file that is not JSON is an error of the measurement that names the file
function readJson(file: string): any {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new MeasurementError(`${file}: not JSON (${(e as Error).message})`);
  }
}
const expectedOf = (xml: string) => xml.replace(/\.xml$/, ".expected.json");

const limitsOf = (value: unknown): Partial<Limits> => {
  const out: Partial<Limits> = {};
  if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) if (k.startsWith("max-") && typeof v === "number") out[k as LimitName] = v;
  return out;
};

// the xml files of a folder, an error when the folder is missing or holds none
function xmlFiles(dir: string, filter: (name: string) => boolean): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new MeasurementError(`missing folder ${dir}`);
  const names = readdirSync(dir).filter((n) => n.endsWith(".xml") && filter(n)).sort();
  if (names.length === 0) throw new MeasurementError(`no file to measure in ${dir}`);
  return names;
}

const notCanonical = (n: string) => !n.endsWith(".canonical.xml");

// the .expected.json of a folder whose file is not in it
const orphanedExpectations = (dir: string) =>
  readdirSync(dir)
    .filter((n) => n.endsWith(".expected.json") && !existsSync(path.join(dir, n.replace(/\.expected\.json$/, ".xml"))))
    .sort();

function missingRow(folder: string, file: string, what: string) {
  rows.push({ folder, file, cls: "-", expected: what, observed: "-", equal: "nicht vorhanden", ruleEqual: "-", calls: "-" });
}

// the calls of an accepted file, counted on its canonical form where the
// .expected.json names one, else on the file itself
function countedCalls(file: string, json: any, roots: string[]): { calls: CountedCall[] | string; countedOn: string } {
  let target = file;
  if (typeof json?.canonical === "string") {
    const found = roots.map((r) => path.join(r, json.canonical)).find((p) => existsSync(p));
    if (!found) return { calls: `canonical ${json.canonical} not found`, countedOn: json.canonical };
    target = found;
  }
  try {
    return { calls: countCalls(readFileSync(target, "utf8")), countedOn: target === file ? "the file" : path.basename(target) };
  } catch (e) {
    return { calls: String((e as Error).message), countedOn: target === file ? "the file" : path.basename(target) };
  }
}

// A value of an expectation the measurement does not know is an error of the
// measurement, never a row: the class of v2/hostile/ is reading or content, the
// verdict of v2/generated/ accepted or refused, and a verdict in a folder of
// one side (refused in v2/hostile/, accepted in v2/limits/, v2/models/,
// v2/measurement/) is that side's where the .expected.json carries one.
function knownValue(json: any, field: string, allowed: string[], file: string) {
  if (!allowed.includes(json[field]))
    throw new MeasurementError(`${file}: ${field} ${JSON.stringify(json[field])}, expected ${allowed.join(" or ")}`);
}
function sideOf(json: any, side: "accepted" | "refused", file: string) {
  if ("verdict" in json) knownValue(json, "verdict", [side], file);
}
// the checks of an .expected.json of v2/hostile/ (not base/) and of
// v2/generated/, with its file or without (an orphaned expectation)
function checkHostile(json: any, file: string) {
  knownValue(json, "class", ["reading", "content"], file);
  sideOf(json, "refused", file);
}
function checkGenerated(json: any, file: string) {
  knownValue(json, "verdict", ["accepted", "refused"], file);
}

// The pass over a folder that runs before its xml files are listed and before
// its first row: every file of the folder whose name ends in .expected.json is
// read and held to the check of its folder. One whose stem ends in .canonical
// belongs to no measured document (a .canonical.xml has no expectation of its
// own) and is an error of the measurement, and so is one that is JSON but not
// an object.
function checkExpectations(dir: string, check: (json: any, file: string) => void) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new MeasurementError(`missing folder ${dir}`);
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".expected.json")).sort()) {
    const file = path.join(dir, name);
    const json = readJson(file);
    if (name.endsWith(".canonical.expected.json"))
      throw new MeasurementError(`${file}: an expectation of a .canonical.xml, which has none of its own`);
    if (json === null || typeof json !== "object" || Array.isArray(json))
      throw new MeasurementError(`${file}: ${JSON.stringify(json)}, expected a JSON object`);
    check(json, file);
  }
}
const acceptedSide = (json: any, file: string) => sideOf(json, "accepted", file);

// sha256: the hash the document is held against (the large documents only)
function hostileExpectation(json: any, file: string, sha256?: string): Expectation {
  checkHostile(json, file);
  if (json.class === "reading") {
    // a document above a limit names the limit it exceeds in acceptedWith
    const above = Object.keys(json.acceptedWith ?? {}).find((k) => k.startsWith("max-")) as LimitName | undefined;
    return { verdict: "refused", rule: json.rule, ...(above ? { limit: above } : {}), decidedBy: "verdict", sha256 };
  }
  // content: measured only when it names a guard rule the fork checks
  const guard = [json.rule, ...(json.rules ?? [])].find((r: string) => GUARD_RULES.includes(r));
  if (guard) return { verdict: "refused", rule: guard, decidedBy: "rule", sha256 };
  return { verdict: "not measured", reason: `content rule ${json.rule}, the kernel's and check.py's` };
}

function acceptedExpectation(file: string, json: any, roots: string[], guards: boolean, sha256?: string): Expectation {
  return { verdict: "accepted", limits: limitsOf(json?.limits), guards, ...countedCalls(file, json, roots), sha256 };
}

function generatedExpectation(file: string, json: any, roots: string[]): Expectation {
  checkGenerated(json, expectedOf(file));
  if (json.verdict === "accepted") return acceptedExpectation(file, json, roots, true);
  const rule = [json.rule, ...(json.rules ?? [])].find((r: string) => typeof r === "string" && forkChecks(r));
  if (rule) return { verdict: "refused", rule, decidedBy: "rule" };
  if (json.rule === "S24m") return { verdict: "not measured", reason: `content rule ${json.rule} of FORMAT 14, the kernel's and check.py's` };
  return { verdict: "refused", decidedBy: "verdict" };
}

const describeCalls = (calls: CountedCall[]) =>
  calls.map((c) => `${c.event} -> ${c.process}@${c.version} (${c.total} events)`).join("; ");

function describeExpected(e: Expectation): string {
  if (e.verdict === "not measured") return `not measured: ${e.reason}`;
  if (e.verdict === "refused") return `refused${e.rule ? ` ${e.rule}` : ""}${e.limit ? ` ${e.limit}` : ""}`;
  const limits = e.limits && Object.keys(e.limits).length ? ` (${JSON.stringify(e.limits)})` : "";
  return `accepted${limits}${e.guards ? ", every guard parsed" : ""}`;
}

const guarded = (r: ImportResult) =>
  r.ok && r.mode === "kumbuka" ? r.graph.kumbuka.relations.filter((x) => x.expressionId !== undefined) : [];

function describeObserved(r: ImportResult): string {
  if (r.ok) {
    const g = r.graph;
    if (r.mode === "upstream") return `accepted (upstream, ${g.events.size} events)`;
    const k = r.graph.kumbuka;
    const guards = guarded(r);
    const parsed = guards.filter((x) => x.parsedGuard !== undefined).length;
    return `accepted (kumbuka, ${g.events.size} events, ${k.relations.length} relations, ${Object.keys(k.variables).length} variables, ${parsed} of ${guards.length} guarded relations with a parsed guard)`;
  }
  const rules = [...new Set(r.findings.map((f) => f.rule + (f.limit ? ` ${f.limit}` : "")))].join(", ");
  return `refused (${r.mode}) ${rules}; first: ${r.findings[0].message}${r.findings.length > 1 ? ` [+${r.findings.length - 1} more]` : ""}`;
}

// The calls placed by the import, checked against the counted ones: every
// counted call has a placed call with the same calling event (k:id), process,
// version, digest and depth, whose placeholder is the sub-process
// <event>/section of multiplicity section, holds the events of the called
// model itself (by k:id) and, with the calls it makes in place, as many events
// as counted. No placed call is left over.
function checkCalls(g: KumbukaGraph, counted: CountedCall[]): { ok: boolean; text: string } {
  const k = g.kumbuka;
  const kumbukaIdOf = (id: string) => k.events[id]?.kumbukaId ?? k.subProcesses[id]?.kumbukaId;
  // the sections of calls an event lies in, innermost first
  const sectionsOf = (event: string): string[] => {
    const out: string[] = [];
    for (let p = g.subProcessMap[event]; p; p = g.subProcessMap[p.id]) if (k.subProcesses[p.id]?.call) out.push(p.id);
    return out;
  };
  const placed = k.calls.map((c) => ({ c, depth: sectionsOf(c.event).length, used: false }));
  const problems: string[] = [];
  for (const want of counted) {
    const match = placed.find(
      (p) =>
        !p.used &&
        kumbukaIdOf(p.c.event) === want.event &&
        p.c.process === want.process &&
        p.c.version === want.version &&
        p.c.sha256 === want.sha256 &&
        p.depth === want.depth
    );
    const name = `${want.event} -> ${want.process}@${want.version}`;
    if (!match) {
      problems.push(`${name} not placed`);
      continue;
    }
    match.used = true;
    const section = match.c.section;
    const info = k.subProcesses[section];
    if (!info || info.kumbukaId !== `${want.event}/section` || info.multiplicity !== "section" || info.call !== match.c) {
      problems.push(`${name}: placeholder ${section} is not ${want.event}/section of multiplicity section`);
      continue;
    }
    const inside = [...g.events].filter((e) => sectionsOf(e).includes(section));
    const direct = inside.filter((e) => sectionsOf(e)[0] === section).map(kumbukaIdOf);
    const own = [...want.own].sort();
    const got = direct.map(String).sort();
    if (JSON.stringify(own) !== JSON.stringify(got))
      problems.push(`${name}: placeholder holds ${got.length} own events, the called model ${own.length}`);
    else if (inside.length !== want.total) problems.push(`${name}: placeholder holds ${inside.length} events, counted ${want.total}`);
  }
  const extra = placed.filter((p) => !p.used).length;
  if (extra) problems.push(`${extra} placed call(s) not in the document`);
  const text = problems.length
    ? `${counted.length} counted, ${k.calls.length} placed: ${problems.join("; ")}`
    : counted.length
      ? `${counted.length} of ${counted.length} placed: ${describeCalls(counted)}`
      : "no call";
  return { ok: problems.length === 0, text };
}

function ruleMatches(e: { rule?: string; limit?: LimitName }, r: ImportResult): boolean {
  if (r.ok || e.rule === undefined) return false;
  return r.findings.some((f) => f.rule === e.rule && (e.limit === undefined || f.limit === e.limit));
}

async function measure(folder: string, file: string, label: string, cls: string, e: Expectation) {
  const bytes = new Uint8Array(readFileSync(file));
  const row: Row = { folder, file: label, cls, expected: describeExpected(e), observed: "", equal: "nein", ruleEqual: "-", calls: "-" };
  const wantSha = e.verdict === "not measured" ? undefined : e.sha256;
  if (wantSha !== undefined) {
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (sha !== wantSha) {
      row.observed = `sha256 ${sha}, the .expected.json names ${wantSha}`;
      rows.push(row);
      return;
    }
    row.expected += ", sha256 held";
  }
  const result = await importProcessModel(bytes, e.verdict === "refused" ? undefined : e.limits);
  row.observed = describeObserved(result);
  row.mode = result.mode;
  if (e.verdict === "not measured") {
    row.equal = "nicht gemessen";
  } else if (e.verdict === "refused") {
    if (e.rule !== undefined) row.ruleEqual = ruleMatches(e, result) ? "ja" : "nein";
    // a refusal whose only rule is upstream-import is the upstream path giving
    // up, not a refusal the reader measured
    const measured = !result.ok && result.findings.some((f) => f.rule !== "upstream-import");
    row.equal = measured && (e.decidedBy === "verdict" || row.ruleEqual === "ja") ? "ja" : "nein";
  } else {
    // accepted means accepted as a Kumbuka model: only there are guards parsed
    // and calls placed; an acceptance in mode upstream does not agree
    let ok = result.ok && result.mode === "kumbuka" && (!e.guards || guarded(result).every((x) => x.parsedGuard !== undefined));
    if (typeof e.calls === "string") {
      row.calls = `not counted (${e.countedOn}): ${e.calls}`;
      ok = false;
    } else if (result.ok && result.mode === "kumbuka") {
      const check = checkCalls(result.graph, e.calls);
      row.calls = `${check.text} (counted on ${e.countedOn})`;
      ok &&= check.ok;
      if (e.calls.length) callFiles.push(label);
    } else if (result.ok || e.calls.length) {
      row.calls = `${e.calls.length} counted, none placed (${result.ok ? "accepted" : "refused"} in mode ${result.mode})`;
      if (e.calls.length) callFiles.push(label);
    }
    row.equal = ok ? "ja" : "nein";
  }
  rows.push(row);
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const at = args.indexOf("--measurement");
  const measurementOut = at >= 0 ? args[at + 1] : undefined;
  if (at >= 0 && measurementOut === undefined) throw new MeasurementError("--measurement takes a folder");
  const [spec, large] = at >= 0 ? [...args.slice(0, at), ...args.slice(at + 2)] : args;
  if (!spec) throw new MeasurementError("usage: measure-corpus <spec checkout> [<make_large output dir>] [--measurement <make_measurement --out dir>]");
  const corpus = path.join(spec, CORPUS);
  const v2 = path.join(corpus, "v2");

  // v2/hostile: by class; the large documents are in the second argument
  const hostile = path.join(v2, "hostile");
  checkExpectations(hostile, checkHostile);
  for (const name of xmlFiles(hostile, () => true)) {
    const json = path.join(hostile, expectedOf(name));
    if (!existsSync(json)) missingRow("v2/hostile", `v2/hostile/${name}`, "no .expected.json");
    else {
      const j = readJson(json);
      await measure("v2/hostile", path.join(hostile, name), `v2/hostile/${name}`, String(j.class), hostileExpectation(j, json));
    }
  }
  const largeHostile = large ? path.join(large, "hostile") : undefined;
  if (largeHostile) xmlFiles(largeHostile, () => true);
  for (const name of orphanedExpectations(hostile)) {
    const j = readJson(path.join(hostile, name));
    checkHostile(j, path.join(hostile, name));
    const xml = name.replace(/\.expected\.json$/, ".xml");
    const there = largeHostile && j.generated ? path.join(largeHostile, xml) : undefined;
    if (there && existsSync(there))
      await measure("v2/hostile", there, `make_large: hostile/${xml}`, String(j.class), hostileExpectation(j, path.join(hostile, name), j.sha256));
    else missingRow("v2/hostile", `v2/hostile/${xml}`, j.generated ? `large document of ${j.generated}, not given` : "no file for the .expected.json");
  }
  if (largeHostile)
    for (const name of xmlFiles(largeHostile, () => true))
      if (!existsSync(path.join(hostile, expectedOf(name)))) missingRow("v2/hostile", `make_large: hostile/${name}`, "no .expected.json");

  const base = path.join(hostile, "base");
  for (const name of xmlFiles(base, () => true))
    await measure("v2/hostile/base", path.join(base, name), `v2/hostile/base/${name}`, "-", acceptedExpectation(path.join(base, name), undefined, [], false));

  // v2/limits, with the large documents of the second argument
  const limits = path.join(v2, "limits");
  checkExpectations(limits, acceptedSide);
  for (const name of xmlFiles(limits, notCanonical)) {
    const json = path.join(limits, expectedOf(name));
    if (!existsSync(json)) missingRow("v2/limits", `v2/limits/${name}`, "no .expected.json");
    else {
      const j = readJson(json);
      sideOf(j, "accepted", json);
      await measure("v2/limits", path.join(limits, name), `v2/limits/${name}`, "-", acceptedExpectation(path.join(limits, name), j, [limits, v2], false));
    }
  }
  const largeLimits = large ? path.join(large, "limits") : undefined;
  if (largeLimits) xmlFiles(largeLimits, notCanonical);
  for (const name of orphanedExpectations(limits)) {
    const j = readJson(path.join(limits, name));
    sideOf(j, "accepted", path.join(limits, name));
    const xml = name.replace(/\.expected\.json$/, ".xml");
    const there = largeLimits && j.generated ? path.join(largeLimits, xml) : undefined;
    if (there && existsSync(there))
      await measure("v2/limits", there, `make_large: limits/${xml}`, "-", acceptedExpectation(there, j, [largeLimits!], false, j.sha256));
    else missingRow("v2/limits", `v2/limits/${xml}`, j.generated ? `large document of ${j.generated}, not given` : "no file for the .expected.json");
  }
  if (largeLimits)
    for (const name of xmlFiles(largeLimits, notCanonical))
      if (!existsSync(path.join(limits, expectedOf(name)))) missingRow("v2/limits", `make_large: limits/${name}`, "no .expected.json");

  // v2/models and v2/measurement
  for (const folder of ["models", "measurement"]) {
    const dir = path.join(v2, folder);
    checkExpectations(dir, acceptedSide);
    for (const name of xmlFiles(dir, notCanonical)) {
      const json = path.join(dir, expectedOf(name));
      if (!existsSync(json)) missingRow(`v2/${folder}`, `v2/${folder}/${name}`, "no .expected.json");
      else {
        const j = readJson(json);
        sideOf(j, "accepted", json);
        await measure(`v2/${folder}`, path.join(dir, name), `v2/${folder}/${name}`, "-", acceptedExpectation(path.join(dir, name), j, [dir, v2], true));
      }
    }
    // the canonical files, each measured on its own
    for (const name of xmlFiles(dir, (n) => !notCanonical(n)))
      await measure(`v2/${folder} canonical`, path.join(dir, name), `v2/${folder}/${name}`, "-", acceptedExpectation(path.join(dir, name), undefined, [], true));
    const out = folder === "measurement" && measurementOut ? path.join(measurementOut, "measurement") : undefined;
    for (const name of orphanedExpectations(dir)) {
      const j = readJson(path.join(dir, name));
      sideOf(j, "accepted", path.join(dir, name));
      const xml = name.replace(/\.expected\.json$/, ".xml");
      const there = out && j.generated ? path.join(out, xml) : undefined;
      if (there && existsSync(there)) {
        await measure(`v2/${folder}`, there, `make_measurement: measurement/${xml}`, "-", acceptedExpectation(there, j, [out!], true, j.sha256));
        const canonical = typeof j.canonical === "string" ? path.join(out!, j.canonical) : undefined;
        if (canonical && existsSync(canonical))
          await measure(`v2/${folder} canonical`, canonical, `make_measurement: measurement/${j.canonical}`, "-", acceptedExpectation(canonical, undefined, [], true, j.canonicalSha256));
        else missingRow(`v2/${folder} canonical`, `make_measurement: measurement/${j.canonical}`, "no canonical file of the generated document");
      } else missingRow(`v2/${folder}`, `v2/${folder}/${xml}`, j.generated ? `document of ${j.generated}, not given` : "no file for the .expected.json");
    }
  }

  // v2/generated/<model>/
  const generated = path.join(v2, "generated");
  if (!existsSync(generated) || !statSync(generated).isDirectory()) throw new MeasurementError(`missing folder ${generated}`);
  const modelDirs = readdirSync(generated).filter((n) => statSync(path.join(generated, n)).isDirectory()).sort();
  if (modelDirs.length === 0) throw new MeasurementError(`no file to measure in ${generated}`);
  for (const model of modelDirs) {
    const dir = path.join(generated, model);
    checkExpectations(dir, checkGenerated);
    for (const name of xmlFiles(dir, () => true)) {
      const json = path.join(dir, expectedOf(name));
      const label = `v2/generated/${model}/${name}`;
      if (!existsSync(json)) missingRow("v2/generated", label, "no .expected.json");
      else {
        const j = readJson(json);
        await measure("v2/generated", path.join(dir, name), label, String(j.class ?? "-"), generatedExpectation(path.join(dir, name), j, [dir, v2]));
      }
    }
    for (const name of orphanedExpectations(dir)) {
      checkGenerated(readJson(path.join(dir, name)), path.join(dir, name));
      missingRow("v2/generated", `v2/generated/${model}/${name.replace(/\.expected\.json$/, ".xml")}`, "no file for the .expected.json");
    }
  }

  // the examples of the format
  const format = path.join(corpus, "format");
  for (const name of xmlFiles(format, (n) => n.startsWith("example-")))
    await measure("format", path.join(format, name), `format/${name}`, "-", acceptedExpectation(path.join(format, name), undefined, [], true));

  // the originals of the measurement graphs: refused (FORMAT 10d)
  const graphs = path.join(corpus, "measurement/validator-2026-12/graphs");
  for (const name of xmlFiles(graphs, () => true))
    await measure("measurement/validator-2026-12/graphs", path.join(graphs, name), `measurement/validator-2026-12/graphs/${name}`, "-", { verdict: "refused", decidedBy: "verdict" });

  const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  console.log("| Ordner | Datei | Klasse | erwartet | beobachtet | gleich | Regel gleich | Aufrufe |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const r of rows)
    console.log(`| ${[r.folder, r.file, r.cls, r.expected, r.observed, r.equal, r.ruleEqual, r.calls].map(cell).join(" | ")} |`);

  console.log("\n| Ordner | Dateien | gleich | ungleich | nicht gemessen | nicht vorhanden |");
  console.log("|---|---|---|---|---|---|");
  const folders = [...new Set(rows.map((r) => r.folder))];
  const count = (rs: Row[], e: Equal) => rs.filter((r) => r.equal === e).length;
  for (const f of [...folders, "total"]) {
    const rs = f === "total" ? rows : rows.filter((r) => r.folder === f);
    console.log(`| ${f} | ${rs.length} | ${count(rs, "ja")} | ${count(rs, "nein")} | ${count(rs, "nicht gemessen")} | ${count(rs, "nicht vorhanden")} |`);
  }
  console.log("\nrows observed in mode upstream:");
  for (const f of folders) console.log(`- ${f}: ${rows.filter((r) => r.folder === f && r.mode === "upstream").length}`);
  for (const r of rows.filter((r) => r.mode === "upstream")) console.log(`  - ${r.file}: ${r.equal}`);
  const otherRule = rows.filter((r) => r.ruleEqual === "nein");
  console.log(`\nrule not equal: ${otherRule.length}`);
  for (const r of otherRule) console.log(`- ${r.file}: expected ${r.expected}; observed ${r.observed}`);
  console.log(`\nfiles with calls: ${callFiles.length}`);
  for (const f of callFiles) console.log(`- ${f}`);
  return count(rows, "nein") ? 1 : 0;
}

// awaited at the top level: vite-node closes its server once the module has
// run, and an import the upstream path loads after that fails ("The server is
// being restarted or closed"). tsconfig.json compiles to commonjs, where tsc
// refuses a top-level await (TS1378); vite-node runs the script as a module.
// @ts-expect-error TS1378
const code = await main().catch((e) => {
  console.error(e instanceof MeasurementError ? `measurement error: ${e.message}` : e);
  return 2;
});
process.exit(code);
