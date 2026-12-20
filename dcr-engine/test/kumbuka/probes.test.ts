// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import { rules, variant } from "./helpers";

const CONDITION = `      <conditions>
        <condition sourceId="bestellen" targetId="liefern">
          <custom>
            <id id="condition_bestellen_liefern"></id>
          </custom>
        </condition>
`;

describe("Kumbuka model: refusals of the red probes", () => {
  it("refuses a duplicate relation in a Kumbuka model", async () => {
    const twice = CONDITION + CONDITION.split("\n").slice(1).join("\n").replace('id="condition_bestellen_liefern"', 'id="again"');
    const result = await importProcessModel(variant("kumbuka-subprocess-source.xml", CONDITION, twice));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.mode).toBe("kumbuka");
    expect(rules(result.findings)).toEqual(["relation-duplicate"]);
  });

  it("refuses the namespace urn:kumbuka:process-model:2 at the root", async () => {
    const xml = variant(
      "kumbuka-subprocess-source.xml",
      'xmlns:k="urn:kumbuka:process-model:1"',
      'xmlns:k="urn:kumbuka:process-model:2"'
    );
    const result = await importProcessModel(xml);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.mode).toBe("kumbuka");
    expect(rules(result.findings)).toEqual(["10c-namespace"]);
  });
});
