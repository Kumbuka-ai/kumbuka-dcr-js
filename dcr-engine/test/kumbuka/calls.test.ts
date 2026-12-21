// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Calls (FORMAT 10a): the graph of the embedded model a k:call pins is put in
// place of the section placeholder <b>/section, transitively.

import { describe, expect, it } from "vitest";
import { importProcessModel, type KumbukaGraph } from "../../index";
import { fixture, rules, variant } from "./helpers";

const CALL = "kumbuka-call.xml";
const digestOf = (process: string) => new RegExp(`<k:model process="${process}" sha256="([0-9a-f]{64})"`).exec(fixture(CALL))![1];

async function graphOf(xml: string, limits?: { "max-events": number }): Promise<KumbukaGraph> {
  const result = await importProcessModel(xml, limits);
  if (!result.ok) expect(result.findings).toEqual([]);
  if (!result.ok || result.mode !== "kumbuka") throw new Error("not imported");
  return result.graph;
}

async function refusedWith(xml: string, limits?: { "max-events": number }) {
  const result = await importProcessModel(xml, limits);
  expect(result.ok).toBe(false);
  return result.ok ? [] : rules(result.findings);
}

describe("Kumbuka model: calls", () => {
  it("puts the graph of the called model in place of the section, two levels deep", async () => {
    const g = await graphOf(fixture(CALL));
    expect(g.subProcesses["aufruf__section"].events).toEqual(
      new Set(["aufruf__section:teil", "aufruf__section:nachfragen", "aufruf__section:nachfragen__return", "aufruf__section:nachfragen__section"])
    );
    const inner = g.subProcesses["aufruf__section:nachfragen__section"];
    expect(inner.parent).toBe(g.subProcesses["aufruf__section"]);
    expect(inner.events).toEqual(new Set(["aufruf__section:nachfragen__section:detail"]));
    expect(g.subProcessMap["aufruf__section:nachfragen__section:detail"]).toBe(inner);
    // the relations of the called graph, under the prefix of the section
    expect(g.responseTo["aufruf__section:teil"]).toEqual(new Set(["aufruf__section:nachfragen"]));
    expect(g.milestonesFor["aufruf__section:nachfragen__return"]).toEqual(
      new Set(["aufruf__section:nachfragen", "aufruf__section:nachfragen__section"])
    );
    // and its marking
    expect(g.marking.included.has("aufruf__section:nachfragen__section:detail")).toBe(true);
    expect(g.kumbuka.events["aufruf__section:teil"]).toEqual({ kumbukaId: "teil", class: "activity", model: "aufruf__section:" });
    expect(g.kumbuka.calls).toEqual([
      { event: "aufruf", section: "aufruf__section", process: "teil", version: "1", sha256: digestOf("teil") },
      {
        event: "aufruf__section:nachfragen",
        section: "aufruf__section:nachfragen__section",
        process: "detail",
        version: "1",
        sha256: digestOf("detail"),
      },
    ]);
    expect(g.kumbuka.subProcesses["aufruf__section"].call).toEqual(g.kumbuka.calls[0]);
  });

  it("refuses a call whose embedded model is missing", async () => {
    const xml = variant(CALL, `<k:call event="aufruf" process="teil" sha256="${digestOf("teil")}"`, `<k:call event="aufruf" process="teil" sha256="${"0".repeat(64)}"`);
    expect(await refusedWith(xml)).toEqual(["call-embedded-missing"]);
    expect(await refusedWith(variant(CALL, '<k:call event="aufruf" process="teil"', '<k:call event="aufruf" process="anderes"'))).toEqual(["call-embedded-missing"]);
  });

  it("does not check the digest: a wrong digest under which the model is filed still places it", async () => {
    const wrong = "f".repeat(64);
    const xml = fixture(CALL).split(digestOf("teil")).join(wrong);
    const g = await graphOf(xml);
    expect(g.kumbuka.calls[0].sha256).toBe(wrong);
  });

  it("refuses a call without its section, with a section of its own graph, or of an unknown event", async () => {
    expect(await refusedWith(variant(CALL, 'k:id="aufruf/section" k:multiplicity="section"', 'k:id="aufruf/section" k:multiplicity="rounds"'))).toEqual([
      "call-section-missing",
    ]);
    expect(await refusedWith(variant(CALL, '<k:call event="aufruf"', '<k:call event="nirgends"'))).toEqual(["call-event-unknown"]);
    const own = variant(
      CALL,
      '<subProcess id="aufruf__section" k:spawned-by="aufruf" k:id="aufruf/section" k:multiplicity="section">',
      '<subProcess id="aufruf__section" k:spawned-by="aufruf" k:id="aufruf/section" k:multiplicity="section"><dcrgraph title="aufruf/section"><specification><resources><events></events></resources><constraints></constraints></specification><runtime><marking></marking></runtime></dcrgraph>'
    );
    expect(await refusedWith(own)).toEqual(["call-section-graph"]);
  });

  it("refuses a cycle of calls", async () => {
    const xml = variant(CALL, `<k:call event="nachfragen" process="detail" sha256="${digestOf("detail")}"`, `<k:call event="nachfragen" process="teil" sha256="${digestOf("teil")}"`);
    expect(await refusedWith(xml)).toEqual(["call-cycle"]);
  });

  it("bounds the graph with every call in place by max-events", async () => {
    // a second call of teil in the main model: the document defines 8 events
    // (4 in the main model, 3 in teil, 1 in detail); the graph with both calls
    // in place holds 16: 6 of the main model (sections included) and 5 per call
    const VIS = '<custom><visualization><location xLoc="0" yLoc="0"></location><size height="150" width="130"></size></visualization><eventData></eventData></custom>';
    const once = (text: string, from: string, to: string) => {
      expect(text.split(from).length).toBe(2);
      return text.replace(from, to);
    };
    let xml = fixture(CALL);
    xml = once(xml, '        <subProcess id="aufruf__section"', `        <subProcess id="zweit__section" k:spawned-by="zweit" k:id="zweit/section" k:multiplicity="section">${VIS}</subProcess>\n        <subProcess id="aufruf__section"`);
    xml = once(xml, '        <event id="aufruf" ', `        <event id="zweit" k:class="platform" k:id="zweit">${VIS}</event>\n        <event id="aufruf" `);
    xml = once(xml, "  </k:schedule>\n  <k:embedded>", `    <k:call event="zweit" process="teil" sha256="${digestOf("teil")}" version="1"></k:call>\n  </k:schedule>\n  <k:embedded>`);
    const g = await graphOf(xml, { "max-events": 16 });
    expect(g.events.size).toBe(16);
    expect(g.subProcesses["zweit__section"].events.has("zweit__section:teil")).toBe(true);
    expect(await refusedWith(xml, { "max-events": 15 })).toEqual(["call-expansion"]);
  });
});
