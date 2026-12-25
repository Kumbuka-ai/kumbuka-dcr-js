// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The addresses the search considers (reading y of the order of stage V4, as
// its commissioner corrected it): of the executable addresses, a platform
// event and an error event of a reserved code only where pending (M 2 "Due",
// 5.3, 7.1), an activity where pending or not yet executed (M 7.2), an error
// event of another code whose step stands in no event of its graph, and every
// other class, while executable (M 5.3, 11.3); the error events of a step and
// of a call: search-errors.test.ts. In search-classes.xml d and e wait for
// each other, so whether the run deadlocks depends on p alone.

import { describe, expect, it } from "vitest";
import { replayWitness } from "../../index";
import { reachable, replaysAll, searched, variants } from "./search-helpers";

// p with the k:id `kid` and the class `cls`, pending or not
function classed(kid: string, cls: string, pending = false): string {
  const id = kid.replaceAll("/", "__");
  return variants("search-classes.xml", [
    ['<event id="p" k:id="p" k:class="platform"/>', `<event id="${id}" k:id="${kid}" k:class="${cls}"/>`],
    ['<event id="p"/>\n      </included>', `<event id="${id}"/>\n      </included>`],
    ['<event id="d"/>\n      </pendingResponses>', `<event id="d"/>\n${pending ? `        <event id="${id}"/>\n` : ""}      </pendingResponses>`],
  ]);
}

const DEADLOCK_AT_START = { start: {}, acts: [], assumptions: [], replayable: true };

describe("search: platform events happen only when pending (M 5.3, 7.1)", () => {
  it("a platform event that is not pending prevents no deadlock and is dead", async () => {
    const { graph, result } = await searched(classed("p", "platform"));
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([DEADLOCK_AT_START]);
    expect(result.deadEvents).toEqual(["d", "e", "p"]);
    replaysAll(graph, result);
  });

  it("a pending platform event happens, and the run deadlocks after it", async () => {
    const { graph, result } = await searched(classed("p", "platform", true));
    expect(reachable(result, "p")).toBe(true);
    expect(result.deadlocks).toEqual([{ ...DEADLOCK_AT_START, acts: [{ event: "p" }] }]);
    replaysAll(graph, result);
  });
});

describe("search: error events (M 5.3; C 12 \"Reserved codes\")", () => {
  for (const kid of ["x/forced", "x/err/deadline_expired"]) {
    it(`${kid}, of a reserved code, happens only when pending`, async () => {
      const id = kid.replaceAll("/", "__");
      const idle = await searched(classed(kid, "error"));
      expect(idle.result.deadlocks).toEqual([DEADLOCK_AT_START]);
      expect(reachable(idle.result, id)).toBe(false);
      const due = await searched(classed(kid, "error", true));
      expect(reachable(due.result, id)).toBe(true);
      expect(due.result.deadlocks).toEqual([{ ...DEADLOCK_AT_START, acts: [{ event: kid }] }]);
      replaysAll(due.graph, due.result);
    });
  }

  it("an error event of another code whose step stands in no event of its graph happens without being pending, at any time", async () => {
    const { graph, result } = await searched(classed("x/err/e1", "error"));
    expect(reachable(result, "x__err__e1")).toBe(true);
    expect(result.deadlocks).toEqual([]);
    expect(result.deadlockFree).toBe(true);
    replaysAll(graph, result);
  });
});

describe("search: activities (M 7.2)", () => {
  it("an optional activity not yet executed prevents a deadlock; executed and not pending again it does not", async () => {
    const { graph, result } = await searched(classed("p", "activity"));
    expect(reachable(result, "p")).toBe(true);
    expect(result.deadlocks).toEqual([{ ...DEADLOCK_AT_START, acts: [{ event: "p" }] }]);
    replaysAll(graph, result);
  });

  it("the replay rejects a deadlock claimed where an address may still be performed, and takes it after the act", async () => {
    const { graph } = await searched(classed("p", "activity"));
    expect(replayWitness(graph, DEADLOCK_AT_START, { kind: "deadlock" })).toMatchObject({ replayed: false, reason: "end-state" });
    // after p, p is still executable in the run, but executed and not pending
    expect(replayWitness(graph, { ...DEADLOCK_AT_START, acts: [{ event: "p" }] }, { kind: "deadlock" })).toEqual({ replayed: true });
  });
});

describe("search: clock and external events happen while executable (M 5.3, 11.3)", () => {
  for (const cls of ["clock", "external"])
    it(`a ${cls} event happens without being pending, at any time`, async () => {
      const { graph, result } = await searched(classed("p", cls));
      expect(reachable(result, "p")).toBe(true);
      expect(result.deadlocks).toEqual([]);
      expect(result.deadlockFree).toBe(true);
      replaysAll(graph, result);
    });
});
