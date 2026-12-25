// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The defects of a verdict (reading cc of the order): the import refused, the
// start refused, every finding of checkRules, a dead call (verdict-calls.test.ts),
// a deadlock whose witness trace needs no assumption and no act on an unchecked
// error event, and no accepting marking after a complete search; each beside
// the model corrected. What is no defect and stands in the answers: a dead
// event that is no call, and a stuck state. Fixture: verdict-base.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { edit } from "./rules-helpers";
import { defects, judged, reasons, replaysAll } from "./verdict-helpers";

const BASE = fixture("verdict-base.xml");
const relation = (xml: string, group: string, element: string) => edit(xml, [`<${group}>\n`, `<${group}>\n        ${element}\n`]);
const DEADLOCK = relation(BASE, "responses", '<response sourceId="k" targetId="m"/>');
const NEVER_ACCEPTING = relation(BASE, "responses", '<response sourceId="a" targetId="a"/>');
// a platform event, included and not pending, in a model without k:blocks
const platform = (xml: string) =>
  edit(xml, ['<event id="z" k:id="z" k:class="activity"/>', '<event id="z" k:id="z" k:class="activity"/>\n        <event id="p" k:id="p" k:class="platform"/>'], ['<event id="m"/>\n      </included>', '<event id="m"/>\n        <event id="p"/>\n      </included>']);
const BLOCKS = '</runtime>\n  <k:blocks>\n    <k:block id="urteil" template="step" name="Urteil"/>\n  </k:blocks>';

describe("verdict: the model corrected", () => {
  it("is valid, with every answer and no point open; the traces replay", async () => {
    const v = await judged(BASE);
    expect(v).toMatchObject({ format: "kumbuka.validator-verdict/1", verdict: "valid", defects: [], unproven: [], options: { stateLimit: 50000, instanceLimit: 3 } });
    expect(v.answers).toMatchObject({ complete: true, deadlockFree: true, accepting: { reachable: true }, deadEvents: ["m", "z"] });
    expect(await replaysAll(BASE, v)).toBeGreaterThan(0);
  });
});

describe("verdict: one model per kind of defect", () => {
  it("import: the import refuses the file; answers and open points are null", async () => {
    const v = await judged('<dcrgraph xmlns:k="urn:kumbuka:process-model:1"><k:process');
    expect(v.verdict).toBe("defect");
    expect(v.defects.length).toBeGreaterThan(0);
    for (const d of v.defects) {
      expect(d.kind).toBe("import");
      expect(d.message.startsWith(`${d.id}: `)).toBe(true);
    }
    expect(v.answers).toBeNull();
    expect(v.unproven).toBeNull();
  });

  it("start: the start refuses a system variable the core does not support; nothing is searched", async () => {
    const xml = edit(BASE, ["<variables>\n", '<variables>\n        <variable id="sys___q___reworks" k:name="sys.q.reworks" k:domain="int" k:min="0" k:max="3"/>\n']);
    const v = await judged(xml);
    expect(v.verdict).toBe("defect");
    expect(defects(v)).toEqual([{ kind: "start", id: "start-system-variable" }]);
    expect(v.defects[0]).toMatchObject({ variable: "sys.q.reworks" });
    expect(v.answers).toBeNull();
    expect(v.unproven).toBeNull();
  });

  it("rule: a platform event in a model without k:blocks; with k:blocks valid", async () => {
    const v = await judged(platform(BASE));
    expect(v.verdict).toBe("defect");
    expect(defects(v)).toEqual([{ kind: "rule", id: "rule-imported-platform-event", model: "", event: "p" }]);
    expect(v.answers).not.toBeNull();
    const corrected = await judged(edit(platform(BASE), ["</runtime>", BLOCKS]));
    expect(corrected.verdict).toBe("valid");
  });

  it("deadlock: after k the run waits for m and m for a; the trace replays", async () => {
    const v = await judged(DEADLOCK);
    expect(v.verdict).toBe("defect");
    expect(defects(v)).toEqual([{ kind: "deadlock", id: "deadlock" }]);
    expect(v.defects[0].witness).toEqual({ start: {}, acts: [{ event: "k" }], assumptions: [], replayable: true });
    expect(v.answers).toMatchObject({ deadlockFree: false, accepting: { reachable: true } });
    expect(v.answers!.deadlocks).toEqual([{ witness: v.defects[0].witness, restsOn: [] }]);
    await replaysAll(DEADLOCK, v);
  });

  it("never accepting: a keeps itself pending; no deadlock, and no accepting marking", async () => {
    const v = await judged(NEVER_ACCEPTING);
    expect(v.verdict).toBe("defect");
    expect(defects(v)).toEqual([{ kind: "never-accepting", id: "never-accepting" }]);
    expect(v.answers).toMatchObject({ complete: true, deadlockFree: true, accepting: { reachable: false } });
  });

  it("a rule finding and a deadlock are both reported: the rule does not suppress the search", async () => {
    const v = await judged(platform(DEADLOCK));
    expect(defects(v)).toEqual([
      { kind: "rule", id: "rule-imported-platform-event", model: "", event: "p" },
      { kind: "deadlock", id: "deadlock" },
    ]);
  });
});

describe("verdict: answers that are no defect", () => {
  it("a dead event that is no call, and a stuck state, stand in the answers of a valid model", async () => {
    // after k, a is excluded and a2 pending, whose act is refused: its effect
    // reads z.x, which only z writes, and z is never included
    const xml = edit(
      BASE,
      ['<event id="z" k:id="z" k:class="activity"/>', '<event id="z" k:id="z" k:class="activity"/>\n        <event id="a2" k:id="a2" k:class="activity"/>'],
      ["<expressions>\n", '<expressions>\n        <expression id="g1" value="z___x"/>\n'],
      ["<variables>\n", '<variables>\n        <variable id="z___x" k:name="z.x" k:domain="bool"/>\n'],
      ["<writeAccesses>\n", '<writeAccesses>\n          <writeAccess variableId="z___x" eventId="z"/>\n'],
      ["<responses>\n", '<responses>\n        <response sourceId="k" targetId="a2"/>\n        <response sourceId="a2" targetId="k" expressionId="g1"/>\n'],
      ["<includes>\n", '<includes>\n        <include sourceId="k" targetId="a2"/>\n'],
      ["<excludes>\n", '<excludes>\n        <exclude sourceId="k" targetId="a"/>\n']
    );
    const v = await judged(xml);
    expect(v.verdict).toBe("valid");
    expect(v.defects).toEqual([]);
    expect(reasons(v)).toEqual([]);
    expect(v.answers!.deadEvents).toEqual(["z"]);
    expect(v.answers!.stuck.length).toBeGreaterThan(0);
    expect(v.answers!.stuck[0].restsOn).toEqual([]);
    await replaysAll(xml, v);
  });
});
