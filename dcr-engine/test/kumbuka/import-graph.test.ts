// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { importProcessModel, type KumbukaGraph } from "../../index";
import { fixture, rules, variant } from "./helpers";

const SOURCE = "kumbuka-subprocess-source.xml";

async function graphOf(xml: string): Promise<KumbukaGraph> {
  const result = await importProcessModel(xml);
  if (!result.ok) expect(result.findings).toEqual([]);
  if (!result.ok || result.mode !== "kumbuka") throw new Error("not imported as a Kumbuka model");
  return result.graph;
}

async function refused(xml: string): Promise<string[]> {
  const result = await importProcessModel(xml);
  expect(result.ok).toBe(false);
  return result.ok ? [] : rules(result.findings);
}

describe("Kumbuka model: graph", () => {
  it("imports a relation whose source is a sub-process", async () => {
    const result = await importProcessModel(fixture(SOURCE));
    expect(result.ok && result.mode).toBe("kumbuka");
    if (!result.ok || result.mode !== "kumbuka") return;
    const g = result.graph;
    expect(g.events.has("runde")).toBe(true);
    expect(g.subProcesses["runde"].events).toEqual(new Set(["runde__arbeit"]));
    // milestone runde -> liefern
    expect(g.milestonesFor["liefern"]).toEqual(new Set(["runde"]));
    expect(g.kumbuka.relations).toContainEqual({ kind: "milestone", source: "runde", target: "liefern" });
  });

  it("holds events, sub-processes and their Kumbuka attributes as dcr-js holds a portal graph", async () => {
    const g = await graphOf(fixture(SOURCE));
    expect(g.events).toEqual(new Set(["bestellen", "liefern", "abschluss", "archiv", "storno", "runde", "runde__arbeit"]));
    expect(g.subProcessMap["runde__arbeit"]).toBe(g.subProcesses["runde"]);
    expect(g.subProcesses["runde"].parent).toBe(g);
    expect(g.kumbuka.subProcesses["runde"]).toEqual({
      kumbukaId: "runde",
      model: "",
      multiplicity: "rounds",
      multiInstance: true,
      max: "3",
      spawnedBy: "bestellen",
    });
    expect(g.kumbuka.events["runde__arbeit"]).toEqual({ kumbukaId: "runde/arbeit", class: "activity", model: "" });
    expect(g.labelMap["runde__arbeit"]).toBe("runde/arbeit");
  });

  it("resolves a relation onto the members of a nest and keeps the nest", async () => {
    const g = await graphOf(fixture(SOURCE));
    expect(g.kumbuka.nests["abschluss__region"]).toEqual({
      kumbukaId: "abschluss/region",
      model: "",
      parent: null,
      members: ["abschluss", "archiv"],
    });
    expect(g.events.has("abschluss__region")).toBe(false);
    expect(g.excludesTo["storno"]).toEqual(new Set(["abschluss", "archiv"]));
    expect(g.kumbuka.relations).toContainEqual({ kind: "exclude", source: "storno", target: "abschluss__region" });
  });

  it("holds spawn relations apart from the five relations of DCR", async () => {
    const g = await graphOf(fixture(SOURCE));
    expect(g.kumbuka.spawnsTo).toEqual({ bestellen: new Set(["runde"]) });
    // the spawn bestellen =>> runde is in none of them
    for (const map of [g.responseTo, g.includesTo, g.excludesTo]) expect(map["bestellen"].has("runde")).toBe(false);
    for (const map of [g.conditionsFor, g.milestonesFor]) expect(map["runde"].has("bestellen")).toBe(false);
  });

  it("keeps the guard text and its expression at the relation, and evaluates nothing", async () => {
    const g = await graphOf(fixture(SOURCE));
    expect(g.kumbuka.relations).toContainEqual({
      kind: "response",
      source: "bestellen",
      target: "liefern",
      expressionId: "g1",
      guard: "bestellen___eilig",
      // since stage V1.2 the guard is parsed too (docs/facts/guards.md)
      parsedGuard: {
        text: "bestellen___eilig",
        root: { kind: "variable", variable: "bestellen___eilig" },
        variables: { bestellen___eilig: { type: "bool" } },
      },
    });
    expect(g.guardMap).toBeUndefined();
    expect(g.responseTo["bestellen"]).toEqual(new Set(["liefern"]));
  });

  it("reads the initial marking of the main graph and of the sub-process", async () => {
    const g = await graphOf(fixture(SOURCE));
    expect(g.marking.included).toEqual(new Set(["bestellen", "liefern", "abschluss", "archiv", "runde__arbeit"]));
    expect([...g.marking.pending.keys()]).toEqual(["runde__arbeit"]);
    expect(g.marking.executed.size).toBe(0);
  });

  it("refuses a duplicate relation, also when one stands with a guard", async () => {
    const twice = variant(
      SOURCE,
      '<response expressionId="g1" sourceId="bestellen" targetId="liefern">',
      '<response sourceId="bestellen" targetId="liefern"><custom><id id="r"></id></custom></response><response expressionId="g1" sourceId="bestellen" targetId="liefern">'
    );
    expect(await refused(twice)).toEqual(["relation-duplicate"]);
  });

  it("refuses a relation, an expression or a marking that names what the model does not hold", async () => {
    expect(await refused(variant(SOURCE, '<milestone sourceId="runde"', '<milestone sourceId="nirgends"'))).toEqual(["graph-reference"]);
    expect(await refused(variant(SOURCE, 'expressionId="g1"', 'expressionId="g9"'))).toEqual(["graph-reference"]);
    expect(await refused(variant(SOURCE, '<event id="archiv"></event>', '<event id="nirgends"></event>'))).toEqual(["graph-reference"]);
  });

  it("refuses an identifier that stands twice in the model", async () => {
    const again = '<event id="liefern" k:class="platform" k:id="liefern/2"><custom><visualization><location xLoc="0" yLoc="0"></location><size height="150" width="130"></size></visualization><eventData></eventData></custom></event>';
    const storno = '<event id="storno" k:class="activity" k:id="storno">';
    expect(await refused(variant(SOURCE, storno, again + storno))).toEqual(["graph-id-duplicate"]);
  });

  it("gives the engine of dcr-js a graph it can execute; the meaning of a sub-process as source is not yet carried", async () => {
    const { executeS, isEnabledS } = await import("../../index");
    const g = await graphOf(fixture(SOURCE));
    expect(isEnabledS("liefern", g, g).enabled).toBe(false);
    executeS("bestellen", g);
    // the engine reads the milestone runde -> liefern as of an event runde,
    // which is not pending; M 4.4 (an instance of runde accepts) is stage V2
    expect(isEnabledS("liefern", g, g).enabled).toBe(true);
  });
});
