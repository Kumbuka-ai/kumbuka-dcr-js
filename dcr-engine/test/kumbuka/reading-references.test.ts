// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// What the written form of a document can hide from a reader that looks at
// the text only: a document type declaration whose internal subset holds
// brackets, quotes or markup the mode decision must step over, and character
// references in a namespace value, an attribute value or a text.

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import { fixture, rules } from "./helpers";

const BASE = fixture("kumbuka-variables.xml");

function change(from: string, to: string, text = BASE): string {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`"${from}" does not occur exactly once`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}
const titled = (title: string) => change('title="Pruefung"', `title="${title}"`);
// one activity with an instruction, so that the document holds a text
const instructed = (text: string) =>
  change(
    '<k:executor role="einkauf"></k:executor>',
    `<k:executor role="einkauf"></k:executor><k:instruction>${text}</k:instruction>`,
    BASE.replace(/<k:activity event="melden"[\s\S]*?<\/k:activity>/, "")
  );

async function refusedWith(xml: string, rule: string) {
  const result = await importProcessModel(xml);
  expect(result.ok).toBe(false);
  if (result.ok) return [];
  expect(result.mode).toBe("kumbuka");
  expect(rules(result.findings)).toEqual([rule]);
  return result.findings;
}

describe("a document type declaration does not falsify the mode", () => {
  const SUBSETS: Array<[string, string]> = [
    ["a comment with [", "<!DOCTYPE dcrgraph [ <!-- [ --> ]>"],
    ["a comment with ]", "<!DOCTYPE dcrgraph [ <!-- ] --> ]>"],
    ["a comment with ]>", "<!DOCTYPE dcrgraph [ <!-- ]> --> ]>"],
    ["a comment with an apostrophe", "<!DOCTYPE dcrgraph [ <!-- don't --> ]>"],
    ["an entity value with [ in quotes", '<!DOCTYPE dcrgraph [ <!ENTITY a "[" > ]>'],
    ["an entity value with ]> in quotes", "<!DOCTYPE dcrgraph [ <!ENTITY a ']>' > ]>"],
    ["a processing instruction with [", "<!DOCTYPE dcrgraph [ <?pi [ ?> ]>"],
    ["a processing instruction with ]>", "<!DOCTYPE dcrgraph [ <?pi ]> ?> ]>"],
    ["a system literal with ]>", '<!DOCTYPE dcrgraph SYSTEM "x]>.dtd">'],
    ["an unterminated literal", '<!DOCTYPE dcrgraph [ <!ENTITY a "x> ]>'],
  ];
  for (const [what, doctype] of SUBSETS)
    it(`refuses a Kumbuka model behind a declaration with ${what}`, async () => {
      await refusedWith(doctype + "\n" + BASE, "10c-doctype");
    });
});

describe("character references in the namespace value of the root", () => {
  for (const ref of ["&#x31;", "&#49;"])
    it(`reads urn:kumbuka:process-model:${ref} as version 1`, async () => {
      const result = await importProcessModel(change("urn:kumbuka:process-model:1", `urn:kumbuka:process-model:${ref}`));
      if (!result.ok) expect(result.findings).toEqual([]);
      expect(result.ok && result.mode).toBe("kumbuka");
    });

  for (const ref of ["&#xZZ;", "&#0;", "&#xD800;", "&#x110000;"])
    it(`refuses the reference ${ref}, which no XML parser accepts, as a syntax error`, async () => {
      await refusedWith(change("urn:kumbuka:process-model:1", `urn:kumbuka:process-model:${ref}`), "10c-syntax");
    });

  it("refuses a reference that gives another version", async () => {
    const findings = await refusedWith(change("urn:kumbuka:process-model:1", "urn:kumbuka:process-model:&#x32;"), "10c-namespace");
    expect(findings[0].message).toContain("urn:kumbuka:process-model:2");
  });
});

describe("character references do not hide refused characters or text outside NFC", () => {
  const REFERENCES: Array<[string, string]> = [
    ["a C1 control", "&#x85;"],
    ["a bidirectional control", "&#x202E;"],
    ["an invisible character", "&#x200B;"],
  ];
  for (const [what, ref] of REFERENCES) {
    it(`refuses ${what} written as a reference in an attribute value`, async () => {
      await refusedWith(titled(`Pru${ref}efung`), "10c-chars");
    });
    it(`refuses ${what} written as a reference in a text`, async () => {
      await refusedWith(instructed(`Pru${ref}efung`), "10c-chars");
    });
  }

  it("refuses a decomposed sequence written by references in an attribute value", async () => {
    await refusedWith(titled("Pr&#x75;&#x308;efung"), "10c-nfc");
  });

  it("refuses a decomposed sequence written by references in a text", async () => {
    await refusedWith(instructed("Pr&#x75;&#x308;efung"), "10c-nfc");
  });

  it("joins the text around a comment before it checks NFC", async () => {
    await refusedWith(instructed("Pru<!-- c -->&#x308;efung"), "10c-nfc");
  });

  it("accepts references to permitted characters", async () => {
    const result = await importProcessModel(instructed("Pr&#xFC;fung &#x26; &lt;Kurs&gt;"));
    if (!result.ok) expect(result.findings).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
