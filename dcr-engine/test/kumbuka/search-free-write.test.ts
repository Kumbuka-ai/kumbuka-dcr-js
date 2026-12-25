// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A write the search cannot compute is a free choice within the domain of the
// variable (M 11.1, 11.3; reading v of the order of stage V4): two deadlocks,
// each reachable only through a different value of the same write, are both
// reported, and the representatives of an int domain give the answers the
// whole domain gives. Fixture: search-free-write.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { reachable, replaysAll, searched } from "./search-helpers";

const FREE = fixture("search-free-write.xml");

describe("search: a write the search cannot compute (reading v)", () => {
  it("reports both deadlocks, through p.wahl = 1 and through p.wahl = 2, with traces that replay", async () => {
    const { graph, result } = await searched(FREE);
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([
      { start: {}, acts: [{ event: "p", values: { "p.wahl": 1 } }], assumptions: [], replayable: true },
      { start: {}, acts: [{ event: "p", values: { "p.wahl": 2 } }], assumptions: [], replayable: true },
    ]);
    // every other value ends the run
    expect(result.accepting.witness!.acts).toEqual([{ event: "p", values: { "p.wahl": 0 } }]);
    expect(replaysAll(graph, result)).toBe(4);
  });

  it("runs the domain 0 to 1000 through its representatives: the bounds and the integers next to 1 and 2", async () => {
    const { result } = await searched(FREE);
    // the initial state and one state per value searched: 0, 1, 2, 3, 4 and 1000
    expect(result.states).toBe(7);
    expect(reachable(result, "w1")).toBe(false);
    expect(result.deadEvents).toEqual(["w1", "h1", "w2", "h2"]);
  });
});
