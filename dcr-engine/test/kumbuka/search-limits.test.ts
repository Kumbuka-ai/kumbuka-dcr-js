// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The limits of the search (readings x and z of the order of stage V4): a
// sub-process without k:max outside a distribution stops at the instance
// limit, a graph beyond the state limit at that limit; both make the result
// incomplete, keep what was found and claim nothing dead, unreachable or free
// of deadlock. Fixtures: search-unbounded.xml, search-free-write.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { reachable, replaysAll, searched, variants } from "./search-helpers";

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

describe("search: a domain without representatives shown to suffice", () => {
  it("runs a domain of 1001 values read beside another variable through its representatives, incomplete with the limit values", async () => {
    // p writes q.n as well, and the guard of w1 compares p.wahl with q.n
    const xml = variants("search-free-write.xml", [
      ['value="p___wahl = 1"', 'value="p___wahl = q___n"'],
      ["<variables>\n", '<variables>\n        <variable id="q___n" k:name="q.n" k:domain="int" k:min="0" k:max="1000"/>\n'],
      ["<writeAccesses>\n", '<writeAccesses>\n          <writeAccess variableId="q___n" eventId="p"/>\n'],
    ]);
    const { graph, result } = await searched(xml);
    expect(result.complete).toBe(false);
    expect(result.limits).toEqual(["values"]);
    expect(result.deadlocks[0]).toEqual({ start: {}, acts: [{ event: "p", values: { "p.wahl": 0, "q.n": 0 } }], assumptions: [], replayable: true });
    expect(result.deadEvents).toEqual([]);
    replaysAll(graph, result);
  });
});
