// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Dead calls (FORMAT 16.1 T6, third case; reading bb of the order): per call,
// the call event `<b>` and its return `<b>/return` are checked in the same
// graph; each one dead after a complete search is a defect `rule-call-dead`.
// A dead `<b>/err/<c>` is none, and an incomplete search gives a point not
// proven instead. Fixture: verdict-call.xml (the call c of aussen, whose graph
// holds the call d of innen; z and y wait for themselves).

import { describe, expect, it } from "vitest";
import { callEvents, importProcessModel, searchKumbukaModel } from "../../index";
import type { KumbukaGraph } from "../../index";
import { fixture } from "./helpers";
import { edit, renamed } from "./rules-helpers";
import { defects, eventPointer, judged, reasons, replaysAll } from "./verdict-helpers";

const CALL = fixture("verdict-call.xml");
// a condition from z, which never happens, in the main model
const fromZ = (target: string) => edit(CALL, ['<condition sourceId="z" targetId="z"/>', `<condition sourceId="z" targetId="z"/>\n        <condition sourceId="z" targetId="${target}"/>`]);
const callDead = (v: Awaited<ReturnType<typeof judged>>) => defects(v).filter((d) => d.kind === "call-dead");

describe("dead calls: the call event and its return", () => {
  it("accepts the graph without such a relation: valid, and the traces replay", async () => {
    const v = await judged(CALL);
    expect(v.verdict).toBe("valid");
    expect(v.defects).toEqual([]);
    expect(v.unproven).toEqual([]);
    expect(v.answers!.deadEvents).toContain("z");
    expect(await replaysAll(CALL, v)).toBeGreaterThan(0);
  });

  it("a relation that makes <b> dead: a defect for c and for c/return, and for the call d in the section that never starts", async () => {
    const v = await judged(fromZ("c"));
    expect(v.verdict).toBe("defect");
    expect(callDead(v)).toEqual(
      expect.arrayContaining([
        { kind: "call-dead", id: "rule-call-dead", model: "", event: "c" },
        { kind: "call-dead", id: "rule-call-dead", model: "", event: "c/return" },
        { kind: "call-dead", id: "rule-call-dead", model: "c__section:", event: "d" },
        { kind: "call-dead", id: "rule-call-dead", model: "c__section:", event: "d/return" },
      ])
    );
    expect(callDead(v)).toHaveLength(4);
    const c = v.defects.find((d) => d.kind === "call-dead" && d.event === "c")!;
    expect(c).toMatchObject({ call: "c" });
    expect(c.message.startsWith("rule-call-dead: ")).toBe(true);
  });

  it("a relation that makes only <b>/return dead: one defect, for c/return", async () => {
    const v = await judged(fromZ("c__return"));
    expect(v.verdict).toBe("defect");
    expect(callDead(v)).toEqual([{ kind: "call-dead", id: "rule-call-dead", model: "", event: "c/return" }]);
    expect(v.answers!.events.find((e) => e.event === "c")!.reachable).toBe(true);
  });

  it("a call in a call: a relation in the called model that makes d/return dead is a defect there", async () => {
    const xml = edit(CALL, ['<condition sourceId="y" targetId="y"/>', '<condition sourceId="y" targetId="y"/>\n              <condition sourceId="y" targetId="d__return"/>']);
    const v = await judged(xml);
    expect(v.verdict).toBe("defect");
    expect(callDead(v)).toEqual([{ kind: "call-dead", id: "rule-call-dead", model: "c__section:", event: "d/return" }]);
    // c/return stays reachable: the error from innen leaves both sections
    expect(v.answers!.events.find((e) => e.event === "c__return")!.reachable).toBe(true);
    await replaysAll(xml, v);
  });

  it("a dead <b>/err/<c> is no defect: the called model handles s/err/e1 itself", async () => {
    const xml = edit(
      CALL,
      ['<event id="fertig" k:id="fertig" k:class="platform"/>', '<event id="fertig" k:id="fertig" k:class="platform"/>\n              <event id="s__tab__e1" k:id="s/tab/e1" k:class="activity"/>'],
      ["<includes>\n            </includes>\n            <milestones>\n              <milestone sourceId=\"s\"", '<includes>\n              <include sourceId="s__err__e1" targetId="s__tab__e1"/>\n            </includes>\n            <milestones>\n              <milestone sourceId="s"']
    );
    const v = await judged(xml);
    expect(v.answers!.deadEvents).toEqual(expect.arrayContaining(["c__err__e1", "c__section:d__err__e1"]));
    expect(v.verdict).toBe("valid");
    expect(v.defects).toEqual([]);
  });

  it("an incomplete search gives no defect for a call it did not reach, but a point not proven that names its answer", async () => {
    const xml = fromZ("c__return");
    const v = await judged(xml, { stateLimit: 2 });
    expect(v.answers!.complete).toBe(false);
    expect(callDead(v)).toEqual([]);
    expect(v.verdict).toBe("unproven");
    expect(reasons(v)).toEqual(["limit"]);
    expect(v.unproven![0]).toMatchObject({ reason: "limit", limits: ["states"] });
    expect(v.unproven![0].answers).toContain(eventPointer(v, "c__return"));
  });

  it("a <b>/return the graph does not hold is not checked", async () => {
    const back = renamed(renamed(CALL, "c__return", "c__back"), "c/return", "c/back");
    const xml = edit(back, ['<condition sourceId="z" targetId="z"/>', '<condition sourceId="z" targetId="z"/>\n        <condition sourceId="z" targetId="c__back"/>']);
    const imported = await importProcessModel(xml);
    const graph = (imported as { graph: KumbukaGraph }).graph;
    expect(callEvents(graph, searchKumbukaModel(graph)).map((e) => e.event)).toEqual(["c", "d", "d/return"]);
    const v = await judged(xml);
    expect(v.answers!.deadEvents).toContain("c__back");
    expect(callDead(v)).toEqual([]);
  });
});
