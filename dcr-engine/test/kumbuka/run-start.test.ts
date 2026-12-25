// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// What refuses the start of a run (order, point 7): one test per finding, the
// import accepting the same graph; start values. Fixture: run-relations.xml,
// changed per test.

import { describe, expect, it } from "vitest";
import { importProcessModel, startKumbukaRun } from "../../index";
import type { RunValues } from "../../index";
import { fixture } from "./helpers";
import { graphOf, started, values } from "./run-helpers";

const BASE = fixture("run-relations.xml");

// each change: `from` occurs exactly once in the fixture and is kept, `add` goes before it
function withAdded(changes: Array<[string, string]>): string {
  let text = BASE;
  for (const [from, add] of changes) {
    const at = text.indexOf(from);
    if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`"${from}" does not occur exactly once`);
    text = text.slice(0, at) + add + text.slice(at);
  }
  return text;
}

async function startFindings(xml: string, startValues?: RunValues) {
  const imported = await importProcessModel(xml);
  // the import takes the graph; only the start refuses it
  expect(imported.ok && imported.mode).toBe("kumbuka");
  const result = startKumbukaRun(await graphOf(xml), startValues);
  if (result.ok) throw new Error("started");
  return result.findings;
}

const CONDITION = '<condition sourceId="x" targetId="c1">';
const RESPONSE = '<response sourceId="x" targetId="r1">';
const INCLUDE = '<include sourceId="x" targetId="i1">';
const EXCLUDE = '<exclude sourceId="x" targetId="e1">';
const SPAWN = '<spawn sourceId="z" targetId="sp">';
const VARIABLE = '<variable id="s___on"';

describe("run: what refuses the start (order, point 7)", () => {
  it("start-subprocess-source: a response, include, exclude or spawn with a sub-process as source", async () => {
    const findings = await startFindings(
      withAdded([
        [RESPONSE, '<response sourceId="sp" targetId="r1"></response>'],
        [INCLUDE, '<include sourceId="sp" targetId="i1"></include>'],
        [EXCLUDE, '<exclude sourceId="sp" targetId="e1"></exclude>'],
        [SPAWN, '<spawn sourceId="sp" targetId="sp"></spawn>'],
      ])
    );
    expect(findings.filter((f) => f.rule === "start-subprocess-source").map((f) => f.relation)).toEqual([
      "response sp -> r1",
      "exclude sp -> e1",
      "include sp -> i1",
      "spawn sp -> sp",
    ]);
  });

  it("start-subprocess-target: a condition, milestone, response or include with a sub-process as target", async () => {
    const findings = await startFindings(
      withAdded([
        [CONDITION, '<condition sourceId="x" targetId="sp"></condition>'],
        [RESPONSE, '<response sourceId="x" targetId="sp"></response>'],
        [INCLUDE, '<include sourceId="x" targetId="sp"></include>'],
        ['<milestone sourceId="m1" targetId="t1">', '<milestone sourceId="m1" targetId="sp"></milestone>'],
      ])
    );
    expect(findings.map((f) => [f.rule, f.relation])).toEqual([
      ["start-subprocess-target", "condition x -> sp"],
      ["start-subprocess-target", "response x -> sp"],
      ["start-subprocess-target", "include x -> sp"],
      ["start-subprocess-target", "milestone m1 -> sp"],
    ]);
  });

  it("accepts an exclude of a sub-process and a condition or milestone from one", async () => {
    const xml = withAdded([
      [EXCLUDE, '<exclude sourceId="x" targetId="sp"></exclude>'],
      [CONDITION, '<condition sourceId="sp" targetId="c1"></condition>'],
    ]);
    expect(startKumbukaRun(await graphOf(xml)).ok).toBe(true);
  });

  it("start-spawn-target: a spawn of something that is no sub-process", async () => {
    const findings = await startFindings(withAdded([[SPAWN, '<spawn sourceId="z" targetId="c1"></spawn>']]));
    expect(findings.map((f) => [f.rule, f.relation])).toEqual([["start-spawn-target", "spawn z -> c1"]]);
  });

  it("start-condition-scope: a condition or milestone whose source stands neither in the target's graph nor in one enclosing it", async () => {
    const findings = await startFindings(
      withAdded([
        [CONDITION, '<condition sourceId="sp__w" targetId="c1"></condition>'],
        ['<milestone sourceId="m1" targetId="t1">', '<milestone sourceId="sp__w" targetId="t1"></milestone>'],
      ])
    );
    expect(findings.map((f) => [f.rule, f.relation])).toEqual([
      ["start-condition-scope", "condition sp__w -> c1"],
      ["start-condition-scope", "milestone sp__w -> t1"],
    ]);
  });

  it("start-effect-scope: an effect whose target stands neither in the source's graph nor in one enclosing it", async () => {
    const findings = await startFindings(
      withAdded([
        [INCLUDE, '<include sourceId="x" targetId="sp__w"></include>'],
        [RESPONSE, '<response sourceId="x" targetId="sp__w"></response>'],
        [EXCLUDE, '<exclude sourceId="x" targetId="sp__w"></exclude>'],
      ])
    );
    expect(findings.map((f) => [f.rule, f.relation])).toEqual([
      ["start-effect-scope", "response x -> sp__w"],
      ["start-effect-scope", "exclude x -> sp__w"],
      ["start-effect-scope", "include x -> sp__w"],
    ]);
  });

  it("start-system-variable: a system variable the core does not support", async () => {
    const findings = await startFindings(
      withAdded([[VARIABLE, '<variable id="sys___w___runs" k:domain="int" k:max="3" k:min="0" k:name="sys.w.runs"></variable>']])
    );
    expect(findings.map((f) => [f.rule, f.variable])).toEqual([["start-system-variable", "sys.w.runs"]]);
  });

  it("collects every finding", async () => {
    const findings = await startFindings(
      withAdded([
        [SPAWN, '<spawn sourceId="z" targetId="c1"></spawn>'],
        [VARIABLE, '<variable id="sys___w___asked" k:domain="int" k:max="3" k:min="0" k:name="sys.w.asked"></variable>'],
      ]),
      { nirgends: true }
    );
    expect(findings.map((f) => f.rule)).toEqual(["start-spawn-target", "start-system-variable", "start-value-unknown"]);
  });
});

describe("run: start values", () => {
  it("sets a declared variable of the main graph by its k:name; every other variable starts as a gap", async () => {
    const run = await started(BASE, { "s.on": true });
    expect(values(run)).toEqual({ "s.on": true, "x.go": null, "sys.w.extensions": 0, "sys.f.extensions": 0 });
  });

  it("start-value-unknown: a name that is no declared variable of the main graph, or a system variable", async () => {
    const findings = await startFindings(BASE, { "sp.w": true, "sys.w.extensions": 1 });
    expect(findings.map((f) => [f.rule, f.variable])).toEqual([
      ["start-value-unknown", "sp.w"],
      ["start-value-unknown", "sys.w.extensions"],
    ]);
  });

  it("start-value-domain: a value outside the domain", async () => {
    const findings = await startFindings(BASE, { "s.on": 1 } as unknown as RunValues);
    expect(findings.map((f) => [f.rule, f.variable])).toEqual([["start-value-domain", "s.on"]]);
  });
});
