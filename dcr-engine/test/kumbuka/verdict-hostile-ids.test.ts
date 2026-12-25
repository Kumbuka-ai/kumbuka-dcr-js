// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Identifiers that are names of members of Object.prototype (docs/facts/import.md
// I13) as call, event or variable names do not bring the verdict down.
// Fixtures: rules-hostile-ids.xml, verdict-call.xml.

import { describe, expect, it } from "vitest";
import { verdictJson } from "../../index";
import { fixture, variant } from "./helpers";
import { edit, renamed } from "./rules-helpers";
import { defects, judged } from "./verdict-helpers";

describe("verdict: constructor, toString and valueOf (I13)", () => {
  it("as steps, codes, blocks and a variable written by no event: a verdict, the start value in the JSON", async () => {
    const xml = variant(
      "rules-hostile-ids.xml",
      '<variable id="constructor___cond" k:name="constructor.cond" k:domain="bool"/>',
      '<variable id="constructor___cond" k:name="constructor.cond" k:domain="bool"/>\n        <variable id="toString" k:name="toString" k:domain="bool"/>'
    );
    const v = await judged(xml, { stateLimit: 500 });
    expect(v.verdict).toBe("unproven");
    expect(v.defects).toEqual([]);
    const parsed = JSON.parse(verdictJson(v));
    const answer = parsed.answers.events.find((e: { id: string }) => e.id === "toString");
    expect(answer.witness.start).toEqual({ toString: false });
  });

  it("as the name of a call in a call, whose return is dead", async () => {
    let xml = fixture("verdict-call.xml");
    for (const [from, to] of [
      ['="d"', '="toString"'],
      ['"d__', '"toString__'],
      ['"d/', '"toString/'],
    ])
      xml = renamed(xml, from, to);
    xml = edit(xml, ['<condition sourceId="y" targetId="y"/>', '<condition sourceId="y" targetId="y"/>\n              <condition sourceId="y" targetId="toString__return"/>']);
    const v = await judged(xml);
    expect(defects(v).filter((d) => d.kind === "call-dead")).toEqual([{ kind: "call-dead", id: "rule-call-dead", model: "c__section:", event: "toString/return" }]);
    expect(v.defects.find((d) => d.kind === "call-dead")!.call).toBe("toString");
  });
});
