// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { execute, isAccepting, isEnabled, type DCRGraph } from "../index";

// A -->* B (condition) and A *--> B (response), both events included,
// nothing executed or pending.
const conditionResponseGraph = (): DCRGraph => ({
  events: new Set(["A", "B"]),
  conditionsFor: { A: new Set(), B: new Set(["A"]) },
  milestonesFor: { A: new Set(), B: new Set() },
  responseTo: { A: new Set(["B"]), B: new Set() },
  includesTo: { A: new Set(), B: new Set() },
  excludesTo: { A: new Set(), B: new Set() },
  marking: {
    executed: new Map(),
    included: new Set(["A", "B"]),
    pending: new Map(),
  },
});

describe("dcr-engine public entry point (upstream behaviour)", () => {
  it("enables the conditioned event only after its condition has executed", () => {
    const graph = conditionResponseGraph();

    expect(isEnabled("A", graph)).toBe(true);
    expect(isEnabled("B", graph)).toBe(false);
    expect(isAccepting(graph)).toBe(true);

    execute("A", graph);

    expect(graph.marking.executed.has("A")).toBe(true);
    expect(graph.marking.pending.has("B")).toBe(true);
    expect(isEnabled("B", graph)).toBe(true);
    expect(isAccepting(graph)).toBe(false);

    execute("B", graph);

    expect(graph.marking.executed.has("B")).toBe(true);
    expect(graph.marking.pending.has("B")).toBe(false);
    expect(isAccepting(graph)).toBe(true);
  });
});
