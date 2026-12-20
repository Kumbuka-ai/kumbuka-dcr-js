// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The profile of the portal format (FORMAT 5) and "must understand" (FORMAT 10d).

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import { SPECS } from "../../src/kumbuka/profile";
import { rules, variant } from "./helpers";

const SOURCE = "kumbuka-subprocess-source.xml";
const CONDITION = '<condition sourceId="bestellen" targetId="liefern">';
const EVENT = '<event id="storno" k:class="activity" k:id="storno">';

async function refusedWith(xml: string) {
  const result = await importProcessModel(xml);
  expect(result.ok).toBe(false);
  if (result.ok) return [];
  expect(result.mode).toBe("kumbuka");
  return rules(result.findings);
}

describe("profile of the portal format and the Kumbuka namespace", () => {
  it("refuses a Kumbuka attribute the format does not know at its place", async () => {
    expect(await refusedWith(variant(SOURCE, CONDITION, '<condition k:guard="x" sourceId="bestellen" targetId="liefern">'))).toEqual(["k-attribute"]);
    expect(await refusedWith(variant(SOURCE, EVENT, '<event id="storno" k:class="activity" k:id="storno" k:max="2">'))).toEqual(["k-attribute"]);
    expect(await refusedWith(variant(SOURCE, 'title="Bestellung">', 'k:format="1" title="Bestellung">'))).toEqual(["k-attribute"]);
  });

  it("refuses a Kumbuka element the format does not know at its place", async () => {
    expect(await refusedWith(variant(SOURCE, "\n      <labels></labels>", "\n      <labels></labels><k:note></k:note>"))).toEqual(["k-element"]);
    expect(await refusedWith(variant(SOURCE, "\n  <specification>", "\n  <k:format></k:format>\n  <specification>"))).toEqual(["k-element"]);
    expect(await refusedWith(variant(SOURCE, "<k:admission>", '<k:schedule><k:timer event="x"></k:timer></k:schedule>\n  <k:admission>'))).toEqual(["k-element"]);
  });

  it("refuses a portal element outside the profile", async () => {
    expect(await refusedWith(variant(SOURCE, "\n  <specification>", "\n  <meta></meta>\n  <specification>"))).toEqual(["profile-element"]);
    expect(await refusedWith(variant(SOURCE, "\n      <labels></labels>", "\n      <labels></labels><dataTypesStatus></dataTypesStatus>"))).toEqual(["profile-element"]);
    expect(await refusedWith(variant(SOURCE, EVENT + "\n          <custom>", EVENT + "\n          <custom><roles><role></role></roles>"))).toEqual([
      "profile-element",
    ]);
  });

  it("refuses a portal attribute outside the profile", async () => {
    expect(await refusedWith(variant(SOURCE, CONDITION, '<condition filterLevel="1" sourceId="bestellen" targetId="liefern">'))).toEqual(["profile-attribute"]);
    expect(await refusedWith(variant(SOURCE, EVENT, '<event description="x" id="storno" k:class="activity" k:id="storno">'))).toEqual(["profile-attribute"]);
  });

  it("refuses a missing attribute the profile requires and an unknown event type", async () => {
    expect(await refusedWith(variant(SOURCE, EVENT, '<event id="storno" k:class="activity">'))).toEqual(["profile-required"]);
    expect(await refusedWith(variant(SOURCE, EVENT, '<event id="storno" type="other" k:class="activity" k:id="storno">'))).toEqual(["profile-value"]);
  });

  it("refuses a root that is not dcrgraph", async () => {
    const xml = variant(SOURCE, '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" title="Bestellung">', '<graph xmlns:k="urn:kumbuka:process-model:1" title="Bestellung">');
    expect(await refusedWith(xml.replace(/<\/dcrgraph>\s*$/, "</graph>\n"))).toEqual(["profile-element"]);
  });

  it("reads k:process, k:admission, k:blocks and the parts of k:schedule other than k:call past", async () => {
    const xml = variant(
      SOURCE,
      "<k:admission>",
      '<k:schedule><k:compute event="bestellen" writes="bestellen.eilig">case.x &gt; 1<k:anything></k:anything></k:compute></k:schedule>\n  <k:blocks><k:block unknown="1"></k:block></k:blocks>\n  <k:admission><k:unknown-but-skipped></k:unknown-but-skipped>'
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("kumbuka");
  });

  it("takes its names from the XSD of FORMAT (spot checks of the table)", () => {
    expect(Object.keys(SPECS.SubProcess.attributes!)).toEqual([
      "id",
      "multiInstance",
      "k:id",
      "k:multiplicity",
      "k:max",
      "k:spawned-by",
      "k:over",
      "k:element",
      "k:mode",
    ]);
    expect(Object.keys(SPECS.Constraints.children!)).toEqual([
      "conditions",
      "responses",
      "coresponses",
      "excludes",
      "includes",
      "milestones",
      "updates",
      "spawns",
      "templateSpawns",
    ]);
  });
});
