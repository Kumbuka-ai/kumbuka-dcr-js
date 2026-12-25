// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The limits of the search (readings x and z of the order of stage V4): a
// sub-process without k:max outside a distribution stops at the instance
// limit, a graph beyond the state limit at that limit; both make the result
// incomplete, keep what was found and claim nothing dead, unreachable or free
// of deadlock. Fixtures: search-unbounded.xml, search-free-write.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { reachable, replaysAll, searched } from "./search-helpers";

describe("search: the instance limit (reading x)", () => {
  it("ends for a sub-process without k:max, incomplete with the instance limit, z undetermined", async () => {
    const { graph, result } = await searched(fixture("search-unbounded.xml"));
    expect(result.complete).toBe(false);
    expect(result.limits).toEqual(["instances"]);
    expect(reachable(result, "t__x")).toBe(true);
    expect(reachable(result, "z")).toBe("undetermined");
    expect(result.deadEvents).toEqual([]);
    expect(result.deadlockFree).toBe("undetermined");
    replaysAll(graph, result);
  });

  it("holds as many instances of it as the limit says", async () => {
    const one = await searched(fixture("search-unbounded.xml"), { instanceLimit: 1 });
    const three = await searched(fixture("search-unbounded.xml"));
    expect(one.result.limits).toEqual(["instances"]);
    expect(one.result.states).toBeLessThan(three.result.states);
  });
});

describe("search: the state limit (reading z)", () => {
  it("keeps the deadlock found before the limit, and claims no dead event and no unreachable one", async () => {
    const { graph, result } = await searched(fixture("search-free-write.xml"), { stateLimit: 3 });
    expect(result.complete).toBe(false);
    expect(result.limits).toEqual(["states"]);
    expect(result.states).toBe(3);
    expect(result.deadlocks).toEqual([{ start: {}, acts: [{ event: "p", values: { "p.wahl": 1 } }], assumptions: [], replayable: true }]);
    expect(result.deadlockFree).toBe(false);
    expect(result.deadEvents).toEqual([]);
    expect(reachable(result, "w2")).toBe("undetermined");
    expect(result.accepting.reachable).toBe(true);
    replaysAll(graph, result);
  });

  it("gives an accepting marking it has not found as undetermined", async () => {
    const { result } = await searched(fixture("search-free-write.xml"), { stateLimit: 1 });
    expect(result.accepting).toEqual({ reachable: "undetermined" });
    expect(result.deadlockFree).toBe("undetermined");
  });
});
