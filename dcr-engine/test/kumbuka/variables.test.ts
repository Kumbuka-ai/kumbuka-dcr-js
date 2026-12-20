// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Variables with domains and their writing events (FORMAT 5.3, choice F15;
// how the fork holds them: docs/facts/variables.md).

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import { fixture, rules, variant } from "./helpers";

const VARIABLES = "kumbuka-variables.xml";

async function refusedWith(xml: string) {
  const result = await importProcessModel(xml);
  expect(result.ok).toBe(false);
  return result.ok ? [] : rules(result.findings);
}

describe("Kumbuka model: variables", () => {
  it("reads variables of all three domains with their writers", async () => {
    const result = await importProcessModel(fixture(VARIABLES));
    expect(result.ok && result.mode).toBe("kumbuka");
    if (!result.ok || result.mode !== "kumbuka") return;
    const k = result.graph.kumbuka;
    expect(k.variables).toEqual({
      pruefen___eilig: { id: "pruefen___eilig", name: "pruefen.eilig", domain: { type: "bool" }, scope: null, writers: new Set(["pruefen"]) },
      pruefen___outcome: {
        id: "pruefen___outcome",
        name: "pruefen.outcome",
        domain: { type: "enum", values: ["ok", "nok", "offen"] },
        scope: null,
        writers: new Set(["pruefen"]),
      },
      sys___zaehlen___runden: {
        id: "sys___zaehlen___runden",
        name: "sys.zaehlen.runden",
        domain: { type: "int", min: 0, max: 3 },
        scope: null,
        writers: new Set(["zaehlen", "pruefen"]),
      },
    });
    expect(k.writes).toEqual({
      pruefen: new Set(["pruefen___eilig", "pruefen___outcome", "sys___zaehlen___runden"]),
      zaehlen: new Set(["sys___zaehlen___runden"]),
    });
    // the event values of portal DCR with data are not used (F15)
    expect(result.graph.initialVariableStore).toBeUndefined();
  });

  it("scopes a variable to the sub-process whose graph declares it", async () => {
    const xml = variant(
      "kumbuka-subprocess-source.xml",
      "<variables></variables>",
      '<variables><variable id="runde__arbeit___ok" k:domain="bool" k:name="runde/arbeit.ok"></variable></variables>'
    );
    const result = await importProcessModel(xml);
    if (!result.ok || result.mode !== "kumbuka") throw new Error("refused");
    expect(result.graph.kumbuka.variables["runde__arbeit___ok"].scope).toBe("runde");
  });

  it("refuses a variable without a domain or with an unknown one", async () => {
    expect(await refusedWith(variant(VARIABLES, 'id="pruefen___eilig" k:domain="bool"', 'id="pruefen___eilig"'))).toEqual(["variable-domain"]);
    expect(await refusedWith(variant(VARIABLES, 'id="pruefen___eilig" k:domain="bool"', 'id="pruefen___eilig" k:domain="text"'))).toEqual(["variable-domain"]);
  });

  it("refuses an enum without values", async () => {
    expect(await refusedWith(variant(VARIABLES, ' k:values="ok nok offen"', ""))).toEqual(["variable-enum-values"]);
    expect(await refusedWith(variant(VARIABLES, ' k:values="ok nok offen"', ' k:values=""'))).toEqual(["variable-enum-values"]);
  });

  it("refuses an int without bounds, with k:min above k:max or with a bound that is no integer", async () => {
    expect(await refusedWith(variant(VARIABLES, ' k:max="3" k:min="0"', ""))).toEqual(["variable-int-bounds"]);
    expect(await refusedWith(variant(VARIABLES, ' k:max="3" k:min="0"', ' k:max="3"'))).toEqual(["variable-int-bounds"]);
    expect(await refusedWith(variant(VARIABLES, ' k:max="3" k:min="0"', ' k:max="3" k:min="5"'))).toEqual(["variable-int-bounds"]);
    expect(await refusedWith(variant(VARIABLES, ' k:max="3" k:min="0"', ' k:max="3.5" k:min="0"'))).toEqual(["variable-int-bounds"]);
  });

  it("refuses a write access to an unknown variable or an unknown event", async () => {
    expect(await refusedWith(variant(VARIABLES, 'eventId="zaehlen" variableId="sys___zaehlen___runden"', 'eventId="zaehlen" variableId="nirgends"'))).toEqual([
      "write-access-unknown",
    ]);
    expect(await refusedWith(variant(VARIABLES, 'eventId="zaehlen" variableId="sys___zaehlen___runden"', 'eventId="nirgends" variableId="sys___zaehlen___runden"'))).toEqual([
      "write-access-unknown",
    ]);
  });

  it("refuses a write access by a nest, which is no event", async () => {
    const xml = variant(
      "kumbuka-subprocess-source.xml",
      '<writeAccess eventId="bestellen" variableId="bestellen___eilig"></writeAccess>',
      '<writeAccess eventId="abschluss__region" variableId="bestellen___eilig"></writeAccess>'
    );
    expect(await refusedWith(xml)).toEqual(["write-access-unknown"]);
  });
});
