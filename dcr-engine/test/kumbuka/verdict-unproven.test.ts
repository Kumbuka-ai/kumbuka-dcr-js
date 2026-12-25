// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The points a verdict depends on that the search does not prove (reading dd
// of the order), one model per reason: a limit reached; a deadlock whose trace
// rests on an assumption or on an act on an unchecked error event; an
// accepting marking whose trace rests on one; an unchecked error event while
// no deadlock is claimed; a finding rule-r9 in a model with a distribution.
// An answer "never" not proven gives no defect. Fixtures: verdict-base.xml,
// verdict-call.xml, search-unbounded.xml, search-distribution.xml.

import { describe, expect, it } from "vitest";
import { fixture, variant } from "./helpers";
import { edit } from "./rules-helpers";
import { defects, eventPointer, judged, reasons, replaysAll } from "./verdict-helpers";

const BASE = fixture("verdict-base.xml");
const CALL = fixture("verdict-call.xml");
const BLOCKS = (block: string) => `</runtime>\n  <k:blocks>\n    <k:block id="${block}" template="step" name="${block}"/>\n  </k:blocks>\n</dcrgraph>`;
// the distribution of search-distribution.xml with k:blocks, so that its platform events are allowed
const DISTRIBUTION = edit(fixture("search-distribution.xml"), ["</runtime>\n</dcrgraph>", BLOCKS("v")]);

// t/err/e1 of the step t, a clock event that is never included: the search
// cannot check the step (neither a call nor an activity); the error excludes
// itself and includes its tab
function unchecked(xml: string, more: Array<[string, string]> = []): string {
  return edit(
    xml,
    [
      '<event id="z" k:id="z" k:class="activity"/>',
      '<event id="z" k:id="z" k:class="activity"/>\n        <event id="t" k:id="t" k:class="clock"/>\n        <event id="t__err__e1" k:id="t/err/e1" k:class="error"/>\n        <event id="t__tab__e1" k:id="t/tab/e1" k:class="activity"/>',
    ],
    ['<event id="m"/>\n      </included>', '<event id="m"/>\n        <event id="t__err__e1"/>\n      </included>'],
    ["<includes>\n", '<includes>\n        <include sourceId="t__err__e1" targetId="t__tab__e1"/>\n'],
    ["<excludes>\n", '<excludes>\n        <exclude sourceId="t__err__e1" targetId="t__err__e1"/>\n'],
    ...more
  );
}

describe("unproven: a limit", () => {
  it("a sub-process without k:max: unproven with the limit instances, the undetermined answers named", async () => {
    const v = await judged(fixture("search-unbounded.xml"));
    expect(v.verdict).toBe("unproven");
    expect(v.defects).toEqual([]);
    expect(reasons(v)).toEqual(["limit"]);
    expect(v.unproven![0]).toMatchObject({ limits: ["instances"] });
    expect(v.unproven![0].answers).toEqual(expect.arrayContaining(["/answers/deadlockFree"]));
    expect(v.answers!.deadlockFree).toBe("undetermined");
    expect(v.answers!.deadEvents).toEqual([]);
  });
});

describe("unproven: a deadlock that rests on an assumption", () => {
  it("only through an assumption: no defect, a point not proven per deadlock", async () => {
    // w2 waits for sys.v.length = 3 like w1, which only a free reading gives
    const xml = edit(DISTRIBUTION, ['value="sys___v___length = 2"', 'value="sys___v___length = 3"']);
    const v = await judged(xml);
    expect(v.defects).toEqual([]);
    expect(v.verdict).toBe("unproven");
    expect(v.answers!.deadlocks.length).toBeGreaterThan(0);
    expect(new Set(reasons(v))).toEqual(new Set(["deadlock-rests-on"]));
    for (const u of v.unproven!) {
      expect(u.restsOn).toEqual(["assumption"]);
      expect(u.witness!.replayable).toBe(false);
    }
    expect(v.unproven![0].answers).toEqual(["/answers/deadlocks/0"]);
  });

  it("one reached without an assumption beside ones with: a defect and points not proven at once", async () => {
    const v = await judged(DISTRIBUTION);
    expect(v.verdict).toBe("defect");
    expect(defects(v)).toEqual([{ kind: "deadlock", id: "deadlock" }]);
    expect(v.defects[0].witness!.assumptions).toEqual([]);
    expect(reasons(v)!.length).toBeGreaterThan(0);
    expect(new Set(reasons(v))).toEqual(new Set(["deadlock-rests-on"]));
    await replaysAll(DISTRIBUTION, v);
  });
});

describe("unproven: an unchecked error event", () => {
  it("in a model without deadlock: unproven, and the answers that rest on it are marked", async () => {
    const xml = unchecked(BASE);
    const v = await judged(xml);
    expect(v.verdict).toBe("unproven");
    expect(v.defects).toEqual([]);
    expect(v.unproven).toEqual([
      expect.objectContaining({ reason: "unchecked-error-event", model: "", event: "t/err/e1", answers: ["/answers/deadlockFree"] }),
    ]);
    expect(v.answers!.deadlockFree).toBe(true);
    const answer = (id: string) => v.answers!.events.find((e) => e.event === id)!;
    expect(answer("t__err__e1")).toMatchObject({ reachable: true, restsOn: ["unchecked-error-event"] });
    expect(answer("t__tab__e1")).toMatchObject({ reachable: true, restsOn: ["unchecked-error-event"] });
    expect(answer("a")).toMatchObject({ reachable: true, restsOn: [] });
  });

  it("a deadlock reached only through an act on it: no defect, a point not proven", async () => {
    // t/err/e1 makes m pending, and its tab waits for a
    const xml = unchecked(BASE, [
      ["<responses>\n", '<responses>\n        <response sourceId="t__err__e1" targetId="m"/>\n'],
      ['<condition sourceId="a" targetId="m"/>', '<condition sourceId="a" targetId="m"/>\n        <condition sourceId="a" targetId="t__tab__e1"/>'],
    ]);
    const v = await judged(xml);
    expect(v.defects).toEqual([]);
    expect(v.verdict).toBe("unproven");
    expect(reasons(v)).toEqual(["deadlock-rests-on", "unchecked-error-event"]);
    expect(v.unproven![0]).toMatchObject({ restsOn: ["unchecked-error-event"] });
    expect(v.unproven![0].witness!.acts.map((a) => a.event)).toContain("t/err/e1");
    await replaysAll(xml, v);
  });

  it("an accepting marking reached only through an act on it: no defect, a point not proven", async () => {
    // a keeps itself pending; t/err/e1 excludes it
    const xml = unchecked(BASE, [
      ["<responses>\n", '<responses>\n        <response sourceId="a" targetId="a"/>\n'],
      ['<exclude sourceId="t__err__e1" targetId="t__err__e1"/>', '<exclude sourceId="t__err__e1" targetId="t__err__e1"/>\n        <exclude sourceId="t__err__e1" targetId="a"/>'],
    ]);
    const v = await judged(xml);
    expect(v.defects).toEqual([]);
    expect(v.verdict).toBe("unproven");
    expect(reasons(v)).toEqual(["accepting-rests-on", "unchecked-error-event"]);
    expect(v.unproven![0]).toMatchObject({ restsOn: ["unchecked-error-event"], answers: ["/answers/accepting"] });
    expect(v.answers!.accepting).toMatchObject({ reachable: true, restsOn: ["unchecked-error-event"] });
  });
});

describe("unproven: rule-r9 in a model with a distribution", () => {
  // the condition from the body onto its own step: the finding rule-r9, and v/body/s dead
  const R9 = edit(DISTRIBUTION, ['<condition sourceId="v" targetId="v__collect"/>', '<condition sourceId="v" targetId="v__collect"/>\n        <condition sourceId="v__body" targetId="v__body__s"/>']);

  it("makes every answer never unproven: the dead events named, and no defect from them", async () => {
    const v = await judged(R9);
    expect(v.answers!.complete).toBe(true);
    expect(v.answers!.deadEvents).toContain("v__body__s");
    expect(defects(v).filter((d) => d.kind === "rule")).toEqual([{ kind: "rule", id: "rule-r9", model: "", event: "v/body/s" }]);
    expect(defects(v).map((d) => d.kind)).not.toContain("never-accepting");
    const point = v.unproven!.find((u) => u.reason === "rule-r9-distribution")!;
    expect(point).toMatchObject({ model: "", relation: "condition v__body -> v__body__s" });
    expect(point.answers).toContain(eventPointer(v, "v__body__s"));
  });

  it("gives no defect for a dead call and for no accepting marking there, which it gives without the finding", async () => {
    // verdict-call.xml with a distribution q/body, spawned by z, which never
    // happens, and z making c dead: c, c/return, d and d/return dead, no
    // accepting marking
    const DIST_CALL = edit(
      CALL,
      [
        '<subProcess id="c__section" k:id="c/section" k:multiplicity="section" k:spawned-by="c">\n        </subProcess>',
        '<subProcess id="c__section" k:id="c/section" k:multiplicity="section" k:spawned-by="c">\n        </subProcess>\n        <subProcess id="q__body" multiInstance="true" k:id="q/body" k:multiplicity="distribution" k:over="case.liste" k:element="eintrag" k:mode="parallel" k:max="2" k:spawned-by="z">\n          <dcrgraph title="q/body"><specification><resources><events><event id="q__body__x" k:id="q/body/x" k:class="activity"/></events><subProcesses></subProcesses><expressions></expressions><variables></variables><variableAccesses><writeAccesses></writeAccesses></variableAccesses></resources><constraints><conditions></conditions><responses></responses><excludes></excludes><includes></includes><milestones></milestones><spawns></spawns></constraints></specification><runtime><marking><included><event id="q__body__x"/></included><pendingResponses></pendingResponses></marking></runtime></dcrgraph>\n        </subProcess>',
      ],
      ['<condition sourceId="z" targetId="z"/>', '<condition sourceId="z" targetId="z"/>\n        <condition sourceId="z" targetId="c"/>']
    );
    const control = await judged(DIST_CALL);
    expect(defects(control).map((d) => d.id)).toEqual(["rule-call-dead", "rule-call-dead", "rule-call-dead", "rule-call-dead", "deadlock", "never-accepting"]);
    expect(reasons(control)).toEqual([]);
    // the finding rule-r9: the condition from the distribution onto its own step
    const xml = edit(DIST_CALL, ['<condition sourceId="z" targetId="c"/>', '<condition sourceId="z" targetId="c"/>\n        <condition sourceId="q__body" targetId="q__body__x"/>']);
    const v = await judged(xml);
    expect(v.answers).toMatchObject({ complete: true, accepting: { reachable: false } });
    expect(v.answers!.deadEvents).toEqual(expect.arrayContaining(["c", "c__return"]));
    expect(defects(v)).toEqual([
      { kind: "rule", id: "rule-r9", model: "", event: "q/body/x" },
      { kind: "deadlock", id: "deadlock" },
    ]);
    expect(reasons(v)).toEqual(["rule-r9-distribution"]);
    expect(v.unproven![0].answers).toEqual(expect.arrayContaining(["/answers/accepting", eventPointer(v, "c"), eventPointer(v, "c__return")]));
  });

  it("gives no such point where the model has no distribution", async () => {
    const xml = variant("search-unbounded.xml", "      <conditions>\n      </conditions>", '      <conditions>\n        <condition sourceId="t" targetId="t__x"/>\n      </conditions>');
    const v = await judged(xml);
    expect(defects(v).map((d) => d.id)).toContain("rule-r9");
    expect(reasons(v)).not.toContain("rule-r9-distribution");
  });
});
