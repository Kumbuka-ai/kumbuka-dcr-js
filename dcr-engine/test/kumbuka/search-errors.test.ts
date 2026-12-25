// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Error events in the search (reading y of the order of stage V4, as its
// commissioner corrected it for the class `error`): an error that leaves a
// section executes the error at the call in the same act, which is reached
// with that act (M 5.2; C 8 "Errors"); an error of a code that is not reserved
// is delivered by the act on its step, so it happens only while that step may
// be performed, never as an act of its own at a call (M 5.3, 7.2; C 12).
// Fixtures: run-call-forced.xml, run-call.xml, run-call-nested.xml,
// search-classes.xml.

import { describe, expect, it } from "vitest";
import { replayWitness } from "../../index";
import { fixture } from "./helpers";
import { reachable, replaysAll, searched, variants } from "./search-helpers";

// s/forced of the called model pending from the start
const FORCED_DUE = variants("run-call-forced.xml", [
  [
    '<event id="s__tab__e2"></event>\n              <event id="fertig"></event>\n            </pendingResponses>',
    '<event id="s__tab__e2"></event>\n              <event id="fertig"></event>\n              <event id="s__forced"></event>\n            </pendingResponses>',
  ],
]);

describe("search: the error at a call, executed in the act on the error in the section (M 5.2)", () => {
  it("is reached with the act on s/forced, and the trace replays", async () => {
    const { graph, result } = await searched(FORCED_DUE);
    expect(result.complete).toBe(true);
    const atCall = result.events.find((e) => e.event === "c__err__forced_exit")!;
    expect(atCall).toMatchObject({ reachable: true, acted: true });
    expect(atCall.witness).toEqual({ start: {}, acts: [{ event: "c" }, { event: "c/section[1]/s/forced" }], assumptions: [], replayable: true });
    // s/err/e2 has its own error tab and does not leave the section
    expect(result.deadEvents).toEqual(["c__err__e2"]);
    expect(replaysAll(graph, result)).toBeGreaterThan(0);
  });

  it("the replay rejects the claim where the last act does not execute the error at the call", async () => {
    const { graph } = await searched(FORCED_DUE);
    const claim = { kind: "event" as const, event: "c__err__forced_exit", acted: true };
    expect(replayWitness(graph, { start: {}, acts: [{ event: "c" }, { event: "c/section[1]/s/forced" }], assumptions: [], replayable: true }, claim)).toEqual({
      replayed: true,
    });
    expect(replayWitness(graph, { start: {}, acts: [{ event: "c" }, { event: "c/section[1]/s" }], assumptions: [], replayable: true }, claim)).toMatchObject({
      replayed: false,
      reason: "end-state",
    });
  });

  it("an error at a call of a code that is not reserved is reached only through the section, and is dead where the section handles it", async () => {
    const { graph, result } = await searched(fixture("run-call.xml"));
    expect(result.events.find((e) => e.event === "c__err__e1")!.witness!.acts).toEqual([{ event: "c" }, { event: "c/section[1]/s/err/e1" }]);
    expect(reachable(result, "c__err__e2")).toBe(false);
    replaysAll(graph, result);
  });

  it("reports the deadlock of a section that can never end, as the error at the call does not happen on its own", async () => {
    // fertig waits for nothing any more: s and s/err/e2 wait for fertig
    const blocked = variants("run-call-forced.xml", [
      [
        '<condition sourceId="s" targetId="fertig">',
        '<condition sourceId="fertig" targetId="s"></condition>\n              <condition sourceId="fertig" targetId="s__err__e2"></condition>\n              <condition sourceId="s" targetId="fertig">',
      ],
    ]);
    const { graph, result } = await searched(blocked);
    expect(result.complete).toBe(true);
    expect(result.deadlockFree).toBe(false);
    // after the call and the optional activity sperre nothing may be performed:
    // s/forced is reserved and not pending, c/err/e2 needs the error in the section
    expect(result.deadlocks[0]).toEqual({ start: {}, acts: [{ event: "c" }, { event: "sperre" }], assumptions: [], replayable: true });
    expect(result.accepting).toEqual({ reachable: false });
    replaysAll(graph, result);
  });

  it("reports no deadlock for the same graph whose section can end", async () => {
    const { result } = await searched(fixture("run-call-forced.xml"));
    expect(result.complete).toBe(true);
    expect(result.deadlockFree).toBe(true);
    expect(result.accepting.reachable).toBe(true);
  });
});

// search-classes.xml with p a pending activity and its error `<kid>`, included
// and not pending, beside it; with `again`, the clock event r makes p pending
// again
function withError(kid: string, again = false): string {
  const id = kid.replaceAll("/", "__");
  return variants("search-classes.xml", [
    [
      '<event id="p" k:id="p" k:class="platform"/>',
      `<event id="p" k:id="p" k:class="activity"/>\n        <event id="${id}" k:id="${kid}" k:class="error"/>${again ? '\n        <event id="r" k:id="r" k:class="clock"/>' : ""}`,
    ],
    ['<event id="p"/>\n      </included>', `<event id="p"/>\n        <event id="${id}"/>${again ? '\n        <event id="r"/>' : ""}\n      </included>`],
    ['<event id="d"/>\n      </pendingResponses>', '<event id="d"/>\n        <event id="p"/>\n      </pendingResponses>'],
    ...(again ? ([["<responses>\n", '<responses>\n        <response sourceId="r" targetId="p"/>\n']] as Array<[string, string]>) : []),
  ]);
}

describe("search: an error of a code that is not reserved is delivered by its step (M 5.3, 7.2; C 12)", () => {
  it("happens while its step is open, without the step itself, and not once the step is done: two deadlocks", async () => {
    const { graph, result } = await searched(withError("p/err/e1"));
    expect(result.complete).toBe(true);
    expect(result.events.find((e) => e.event === "p__err__e1")!.witness!.acts).toEqual([{ event: "p/err/e1" }]);
    expect(result.deadlockFree).toBe(false);
    expect(result.deadlocks.map((d) => d.acts)).toEqual([[{ event: "p" }], [{ event: "p/err/e1" }, { event: "p" }]]);
    expect(result.accepting).toEqual({ reachable: false });
    replaysAll(graph, result);
  });

  it("happens again once its step is pending again", async () => {
    const { graph } = await searched(withError("p/err/e1", true));
    const claim = { kind: "event" as const, event: "p__err__e1", acted: false };
    const trace = (acts: Array<{ event: string }>) => ({ start: {}, acts, assumptions: [], replayable: true });
    expect(replayWitness(graph, trace([{ event: "p" }]), claim)).toMatchObject({ replayed: false, reason: "end-state" });
    expect(replayWitness(graph, trace([{ event: "p" }, { event: "r" }]), claim)).toEqual({ replayed: true });
  });

  it("happens while executable where no event of its step stands in its graph, and prevents the deadlock", async () => {
    const { graph, result } = await searched(withError("q/err/e1"));
    expect(result.complete).toBe(true);
    expect(result.deadlocks).toEqual([]);
    expect(result.deadlockFree).toBe(true);
    replaysAll(graph, result);
  });
});

describe("search: an error that leaves two sections (C 8 \"Errors\", stage by stage)", () => {
  const TRACE = { start: {}, acts: [{ event: "c" }, { event: "c/section[1]/d" }, { event: "c/section[1]/d/section[1]/t/err/e1" }], assumptions: [], replayable: true };

  it("reaches every event of the chain with the act on t/err/e1, and the traces replay", async () => {
    const { graph, result } = await searched(fixture("run-call-nested.xml"));
    expect(result.complete).toBe(true);
    for (const id of ["c__err__e1", "c__section:d__err__e1", "c__section:d__section:t__err__e1"])
      expect(result.events.find((e) => e.event === id), id).toMatchObject({ reachable: true, acted: true, witness: TRACE });
    expect(replaysAll(graph, result)).toBeGreaterThan(0);
  });

  it("the replay rejects the claim on the error at the outer call where the last act does not execute it", async () => {
    const { graph } = await searched(fixture("run-call-nested.xml"));
    const claim = { kind: "event" as const, event: "c__err__e1", acted: true };
    expect(replayWitness(graph, TRACE, claim)).toEqual({ replayed: true });
    expect(replayWitness(graph, { ...TRACE, acts: TRACE.acts.slice(0, 2) }, claim)).toMatchObject({ replayed: false, reason: "end-state" });
  });
});

