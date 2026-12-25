// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Spawns unfolded up to k:max (M 11.1; reading x of the order of stage V4): a
// deadlock that needs two instances of a sub-process spawned by a spawn
// relation, not a distribution, is reported with k:max 2 and not with k:max 1.
// Fixture: search-spawn.xml.

import { describe, expect, it } from "vitest";
import { fixture, variant } from "./helpers";
import { replaysAll, searched } from "./search-helpers";

const SPAWN = fixture("search-spawn.xml");

describe("search: a spawn relation unfolded up to k:max", () => {
  it("reports the deadlock of two instances of s with k:max 2", async () => {
    const { graph, result } = await searched(SPAWN);
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([{ start: {}, acts: [{ event: "a" }, { event: "a" }], assumptions: [], replayable: true }]);
    expect(replaysAll(graph, result)).toBeGreaterThan(1);
  });

  it("reports no deadlock with k:max 1", async () => {
    const { graph, result } = await searched(variant("search-spawn.xml", 'k:max="2" k:spawned-by', 'k:max="1" k:spawned-by'));
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([]);
    expect(result.deadlockFree).toBe(true);
    expect(result.accepting.reachable).toBe(true);
    replaysAll(graph, result);
  });
});
