// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The check beside the import (reading n of the order): the import refuses
// nothing new and the start of a run does not call the check; every finding
// is collected, in a fixed order; the graph is only read. And the duplicate
// spawn (M 4.6), which the import refuses already (relation-duplicate,
// docs/facts/import.md I9): no second check, only its evidence here.
// Fixture: rules-base.xml.

import { describe, expect, it } from "vitest";
import { checkRules, importProcessModel, startKumbukaRun } from "../../index";
import { fixture, rules } from "./helpers";
import { edit, findings, graphOf } from "./rules-helpers";

const BASE = fixture("rules-base.xml");
const BLOCKS = '  <k:blocks>\n    <k:block id="basis" template="step" name="Basis"/>\n  </k:blocks>\n';
const CATCHER = '<spawn sourceId="l__forced" targetId="f__catch__forced_exit"/>';
const TAB = '<include sourceId="q__err__y" targetId="q__tab__y"/>';
// three rules broken at once: no k:blocks, an unhandled error, a milestone of R9
const BROKEN = edit(
  BASE,
  [BLOCKS, ""],
  [TAB, ""],
  ['<milestone sourceId="l__body" targetId="l__done"/>', '<milestone sourceId="l__body" targetId="l__done"/><milestone sourceId="l__body" targetId="l__body__w"/>']
);

describe("rules: the check beside the import", () => {
  it("collects every finding, the rules in a fixed order, and two checks give the same list", async () => {
    const graph = await graphOf(BROKEN);
    const first = checkRules(graph);
    expect(first.map((f) => [f.rule, f.relation ?? f.event])).toEqual([
      ["rule-r9", "milestone l__body -> l__body__w"],
      ["rule-imported-platform-event", "l/start"],
      ["rule-imported-platform-event", "l/spawn"],
      ["rule-imported-platform-event", "l"],
      ["rule-imported-platform-event", "l/done"],
      ["rule-imported-platform-event", "l/body/end"],
      ["rule-error-unhandled", "q/err/y"],
    ]);
    expect(checkRules(graph)).toEqual(first);
    expect(checkRules(await graphOf(BROKEN))).toEqual(first);
  });

  it("leaves the import and the start of a run as they are: a graph with findings imports and starts", async () => {
    const result = await importProcessModel(BROKEN);
    expect(result).toMatchObject({ ok: true, mode: "kumbuka", warnings: [] });
    const started = startKumbukaRun((result as { graph: Parameters<typeof checkRules>[0] }).graph);
    expect(started.ok).toBe(true);
  });

  it("only reads the graph", async () => {
    const graph = await graphOf(BROKEN);
    const before = structuredClone(graph);
    checkRules(graph);
    expect(graph).toEqual(before);
  });
});

describe("rules: no duplicate spawn (M 4.6), refused by the import", () => {
  it("refuses two spawn relations between one declared pair, also with two different guards", async () => {
    const xml = edit(BASE, [
      CATCHER,
      '<spawn sourceId="l__forced" targetId="f__catch__forced_exit" expressionId="g1"/><spawn sourceId="l__forced" targetId="f__catch__forced_exit" expressionId="g2"/>',
    ]);
    const result = await importProcessModel(xml);
    expect(result.ok).toBe(false);
    expect(rules((result as { findings: Array<{ rule: string }> }).findings)).toEqual(["relation-duplicate"]);
  });

  it("accepts the model with one spawn relation of that pair", async () => {
    expect(await findings(BASE)).toEqual([]);
  });

  it("accepts a direct spawn beside a spawn over a nest onto the same sub-process: two declared relations", async () => {
    const xml = edit(BASE, [CATCHER, `${CATCHER}<spawn sourceId="p__err__x" targetId="f__catch__z"/><spawn sourceId="p__region" targetId="f__catch__z"/>`]);
    const graph = await graphOf(xml);
    expect(graph.kumbuka.relations.filter((r) => r.kind === "spawn" && r.target === "f__catch__z").map((r) => r.source)).toEqual([
      "l__body__w__err__z",
      "p__err__x",
      "p__region",
    ]);
    expect(checkRules(graph)).toEqual([]);
  });
});
