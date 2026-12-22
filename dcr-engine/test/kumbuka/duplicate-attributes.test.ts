// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A start tag with the same attribute twice is not well-formed XML (XML 1.0,
// well-formedness constraint "Unique Att Spec"; Namespaces in XML 1.0, 6.3:
// no two attributes with the same namespace name and local name). The reader
// refuses it as it refuses any document that is not well-formed (FORMAT 10c,
// 10c-syntax; docs/facts/import.md). sax reports no such duplicate in its
// namespace mode, so the reader checks it itself.

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import { variant } from "./helpers";

const SOURCE = "kumbuka-subprocess-source.xml";
const LIEFERN = '<event id="liefern" k:class="platform" k:id="liefern">';
const ROOT = '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" title="Bestellung">';

async function findingsOf(xml: string) {
  const result = await importProcessModel(xml);
  expect(result.ok).toBe(false);
  if (result.ok) return [];
  expect(result.mode).toBe("kumbuka");
  return result.findings;
}

describe("reading safely: an attribute twice in one start tag", () => {
  it("refuses the same attribute name twice, id=\"liefern\" id=\"constructor\"", async () => {
    const xml = variant(SOURCE, LIEFERN, '<event id="liefern" id="constructor" k:class="platform" k:id="liefern">');
    expect(await findingsOf(xml)).toEqual([
      { rule: "10c-syntax", message: "10c-syntax: duplicate attribute id on event", line: 22, column: 79 },
    ]);
  });

  it("refuses the same prefixed attribute name twice, k:id", async () => {
    const xml = variant(SOURCE, LIEFERN, '<event id="liefern" k:class="platform" k:id="liefern" k:id="constructor">');
    expect(await findingsOf(xml)).toEqual([
      { rule: "10c-syntax", message: "10c-syntax: duplicate attribute k:id on event", line: 22, column: 81 },
    ]);
  });

  it("refuses two attributes with different prefixes for the same namespace name and the same local name", async () => {
    const xml = variant(SOURCE, LIEFERN, '<event id="liefern" k:class="platform" k:id="liefern" j:id="constructor">').replace(
      ROOT,
      '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xmlns:j="urn:kumbuka:process-model:1" title="Bestellung">'
    );
    expect(xml).toContain('xmlns:j="urn:kumbuka:process-model:1"');
    expect(await findingsOf(xml)).toEqual([
      {
        rule: "10c-syntax",
        message: "10c-syntax: attributes k:id and j:id on event are the same attribute {urn:kumbuka:process-model:1}id",
        line: 22,
        column: 81,
      },
    ]);
  });

  it("refuses the same namespace declaration twice", async () => {
    const xml = variant(
      SOURCE,
      ROOT,
      '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xmlns:k="urn:kumbuka:process-model:1" title="Bestellung">'
    );
    expect(await findingsOf(xml)).toEqual([
      { rule: "10c-syntax", message: "10c-syntax: duplicate attribute xmlns:k on dcrgraph", line: 5, column: 105 },
    ]);
  });

  it("accepts distinct attributes, among them id and k:id with the same local name in different namespaces", async () => {
    const xml = variant(SOURCE, LIEFERN, LIEFERN);
    expect(xml).toContain('<event id="liefern" k:class="platform" k:id="liefern">');
    const result = await importProcessModel(xml);
    if (!result.ok) expect(result.findings).toEqual([]);
    expect(result.ok && result.mode).toBe("kumbuka");
  });
});
