// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Identifiers from the model document are keys of the records of the graph. A
// hostile document must be refused with a rule, never make the import throw
// (docs/facts/import.md I13).

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import type { KumbukaGraph } from "../../index";
import { fixture, rules } from "./helpers";

const SOURCE = "kumbuka-subprocess-source.xml";

// the portal id of the event `bestellen` and every reference to it by portal id
// replaced, k:id (and what names the event by k:id) left as it is
const portalId = (to: string) => fixture(SOURCE).replace(/(\s)(id|sourceId|targetId|eventId)="bestellen"/g, `$1$2="${to}"`);

describe("identifiers that are names of Object.prototype", () => {
  it("refuses a portal id __proto__ whose k:id is unchanged with S2, without an exception", async () => {
    const xml = portalId("__proto__");
    expect(xml).toContain('<event id="__proto__" k:class="activity" k:id="bestellen">');
    const result = await importProcessModel(xml);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.mode).toBe("kumbuka");
    expect(rules(result.findings)).toEqual(["S2"]);
    expect(result.findings[0]).toMatchObject({
      rule: "S2",
      message: "S2: portal id __proto__ is not k:id bestellen with / written as __.",
      element: "event",
    });
  });

  it("refuses a portal id that does not encode its k:id (S2), for an event, a nest and a sub-process", async () => {
    const refusedEvent = await importProcessModel(portalId("bestellen_x"));
    expect(refusedEvent.ok ? [] : rules(refusedEvent.findings)).toEqual(["S2"]);
    const nest = fixture(SOURCE).replace('<event id="abschluss__region"', '<event id="abschluss_region"');
    expect(nest).not.toBe(fixture(SOURCE));
    const refusedNest = await importProcessModel(nest);
    expect(refusedNest.ok ? [] : rules(refusedNest.findings)).toContain("S2");
    const sub = fixture(SOURCE).replace('<subProcess id="runde"', '<subProcess id="runde2"');
    const refusedSub = await importProcessModel(sub);
    expect(refusedSub.ok ? [] : rules(refusedSub.findings)).toContain("S2");
  });

  it("imports an event with the identifier constructor like any other", async () => {
    const xml = fixture(SOURCE).replace(/"bestellen"/g, '"constructor"');
    const result = await importProcessModel(xml);
    if (!result.ok) expect(result.findings).toEqual([]);
    expect(result.ok && result.mode).toBe("kumbuka");
    const g = (result as { graph: KumbukaGraph }).graph;
    const own = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);
    expect(own(g.kumbuka.spawnsTo, "constructor")).toBe(true);
    expect(g.kumbuka.spawnsTo["constructor"]).toEqual(new Set(["runde"]));
    expect(own(g.kumbuka.events, "constructor")).toBe(true);
    expect(g.conditionsFor["liefern"]).toEqual(new Set(["constructor"]));
    expect(own(g.responseTo, "constructor")).toBe(true);
    expect(g.responseTo["constructor"]).toEqual(new Set(["liefern"]));
    expect(own(g.labelMap, "constructor")).toBe(true);
    expect(g.kumbuka.writes["constructor"]).toEqual(new Set(["bestellen___eilig"]));
  });

  it("refuses elements and attributes named after Object.prototype with the profile rules, without an exception", async () => {
    for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      const element = fixture(SOURCE).replace("      <labels></labels>", `      <${name}></${name}>\n      <labels></labels>`);
      const refusedElement = await importProcessModel(element);
      expect(refusedElement.ok ? [] : rules(refusedElement.findings), name).toEqual(["profile-element"]);
      const attribute = fixture(SOURCE).replace('<event id="liefern"', `<event ${name}="x" id="liefern"`);
      const refusedAttribute = await importProcessModel(attribute);
      expect(refusedAttribute.ok ? [] : rules(refusedAttribute.findings), name).toEqual(["profile-attribute"]);
    }
  });
});

