// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Reading safely (FORMAT 10c): one refused document per category, and per
// limit one document exactly at the limit (accepted) and one above it
// (refused, naming the limit). Every document is generated here from the
// fixture kumbuka-variables.xml by one change.

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import { DEFAULT_LIMITS, type Limits } from "../../src/kumbuka/limits";
import { createParser } from "../../src/kumbuka/safeRead";
import { fixture, rules } from "./helpers";

const BASE = fixture("kumbuka-variables.xml");
const ROOT = '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" title="Pruefung">';
const utf8 = (s: string) => new TextEncoder().encode(s);

function change(from: string, to: string, text = BASE): string {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`"${from}" does not occur exactly once`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}
const after = (anchor: string, addition: string, text = BASE) => change(anchor, anchor + addition, text);
const beforeEnd = (addition: string, text = BASE) => {
  const at = text.lastIndexOf("</dcrgraph>");
  return text.slice(0, at) + addition + text.slice(at);
};

const VIS = `<custom><visualization><location xLoc="0" yLoc="0"></location><size height="150" width="130"></size></visualization><eventData></eventData></custom>`;
const event = (id: string) => `<event id="${id}" k:class="platform" k:id="${id}">${VIS}</event>\n`;
const EVENTS = "      <events>\n";
const VARIABLES = "      <variables>\n";
const CONDITIONS = "      <conditions>\n";

async function refusedWith(xml: string | Uint8Array, rule: string, limits?: Partial<Limits>) {
  const result = await importProcessModel(xml, limits);
  expect(result.ok).toBe(false);
  if (result.ok) return [];
  expect(result.mode).toBe("kumbuka");
  expect(rules(result.findings)).toEqual([rule]);
  return result.findings;
}

async function accepted(xml: string | Uint8Array, limits?: Partial<Limits>) {
  const result = await importProcessModel(xml, limits);
  if (!result.ok) expect(result.findings).toEqual([]);
  expect(result.ok && result.mode).toBe("kumbuka");
  return result;
}

async function refusedAt(xml: string | Uint8Array, limit: keyof Limits, limits?: Partial<Limits>) {
  const findings = await refusedWith(xml, "10c-limit", limits);
  expect(findings.map((f) => f.limit)).toContain(limit);
  return findings;
}

function utf16(text: string, littleEndian: boolean): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0xfeff, littleEndian);
  for (let i = 0; i < text.length; i++) view.setUint16(2 + 2 * i, text.charCodeAt(i), littleEndian);
  return out;
}

function utf32(text: string, littleEndian: boolean): Uint8Array {
  const cps = [0xfeff, ...[...text].map((c) => c.codePointAt(0)!)];
  const out = new Uint8Array(cps.length * 4);
  const view = new DataView(out.buffer);
  cps.forEach((cp, i) => view.setUint32(4 * i, cp, littleEndian));
  return out;
}

describe("reading safely: the base document", () => {
  it("is accepted as it is, with a UTF-8 byte order mark and with an XML declaration of 1.0 and UTF-8", async () => {
    await accepted(BASE);
    await accepted(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8(BASE)]));
    await accepted('<?xml version="1.0" encoding="UTF-8"?>\n' + BASE);
    await accepted("<?xml version='1.0'?>\n" + BASE);
  });

  it("ignores comments and processing instructions wherever they stand", async () => {
    const xml = after(ROOT, "\n<!-- <!DOCTYPE x> xmlns:x=\"urn:example:x\" --><?note text?>").replace(
      "<labels></labels>",
      "<labels><!-- a comment --></labels>"
    );
    await accepted(xml);
  });
});

describe("reading safely: one refused document per category", () => {
  it("encoding: a declaration of another encoding", async () => {
    await refusedWith('<?xml version="1.0" encoding="ISO-8859-1"?>\n' + BASE, "10c-utf8");
  });

  it("encoding: bytes that are not UTF-8", async () => {
    const xml = change('title="Pruefung"', 'title="Pr?fung"');
    const bytes = utf8(xml);
    const at = xml.indexOf("Pr?fung") + 2;
    bytes[at] = 0xfc; // u with diaeresis in ISO-8859-1
    const findings = await refusedWith(bytes, "10c-utf8");
    expect(findings[0].message).toContain(`not UTF-8 at byte ${at}`);
  });

  it("byte order marks of UTF-16 and UTF-32", async () => {
    await refusedWith(utf16(BASE, true), "10c-utf8");
    await refusedWith(utf16(BASE, false), "10c-utf8");
    await refusedWith(utf32(BASE, true), "10c-utf8");
    await refusedWith(utf32(BASE, false), "10c-utf8");
  });

  it("XML version 1.1", async () => {
    await refusedWith('<?xml version="1.1" encoding="UTF-8"?>\n' + BASE, "10c-version");
  });

  it("text not in NFC", async () => {
    const decomposed = "Pr" + String.fromCodePoint(0x75, 0x308) + "fung";
    await refusedWith(change('title="Pruefung"', `title="${decomposed}"`), "10c-nfc");
  });

  const FORBIDDEN = [
    0x80, 0x85, 0x9f, 0x61c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
    0x200b, 0x2060, 0xfeff,
  ];
  for (const cp of FORBIDDEN)
    it(`the character U+${cp.toString(16).toUpperCase().padStart(4, "0")}`, async () => {
      const findings = await refusedWith(change('title="Pruefung"', `title="Pru${String.fromCodePoint(cp)}efung"`), "10c-chars");
      expect(findings[0].message).toContain(`U+${cp.toString(16).toUpperCase().padStart(4, "0")}`);
    });

  const DOCTYPES: Array<[string, string, string]> = [
    ["an internal entity, used", '<!DOCTYPE dcrgraph [\n<!ENTITY n "Pruefung">\n]>\n', "&n;"],
    ["an internal entity, unused", '<!DOCTYPE dcrgraph [\n<!ENTITY n "Pruefung">\n]>\n', "Pruefung"],
    [
      "entities expanding",
      '<!DOCTYPE dcrgraph [\n<!ENTITY a "aaaaaaaaaa">\n<!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">\n<!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">\n]>\n',
      "&c;",
    ],
    ["an external entity, used", '<!DOCTYPE dcrgraph [\n<!ENTITY x SYSTEM "file:///etc/hostname">\n]>\n', "&x;"],
    ["an external entity, unused", '<!DOCTYPE dcrgraph [\n<!ENTITY x SYSTEM "file:///etc/hostname">\n]>\n', "Pruefung"],
    ["an external DTD", '<!DOCTYPE dcrgraph SYSTEM "http://example.invalid/process.dtd">\n', "Pruefung"],
  ];
  for (const [what, doctype, title] of DOCTYPES)
    it(`a document type declaration: ${what}`, async () => {
      await refusedWith(doctype + change('title="Pruefung"', `title="${title}"`), "10c-doctype");
    });

  it("a document that is not well-formed", async () => {
    await refusedWith(change("<labels></labels>", "<labels>"), "10c-syntax");
    await refusedWith(change('title="Pruefung"', 'title="&copy;"'), "10c-syntax");
  });

  const NAMESPACES: Array<[string, string]> = [
    ["another prefix", change('xmlns:k="urn:kumbuka:process-model:1"', 'xmlns:p="urn:kumbuka:process-model:1" xmlns:k="urn:kumbuka:process-model:1"')],
    ["a default namespace", change('xmlns:k="urn:kumbuka:process-model:1"', 'xmlns:k="urn:kumbuka:process-model:1" xmlns="urn:example:x"')],
    ["a declaration below the root", change("<specification>", '<specification xmlns:k="urn:kumbuka:process-model:1">')],
    ["an element of a foreign namespace", change("<labels></labels>", '<labels></labels><x:note xmlns:x="urn:example:x"></x:note>')],
    ["an attribute of a foreign namespace", change(ROOT, '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xmlns:x="urn:example:x" x:note="n" title="Pruefung">')],
    ["xsi:schemaLocation", change(ROOT, '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:x x.xsd" title="Pruefung">')],
    ["XInclude", change("<labels></labels>", '<labels></labels><xi:include xmlns:xi="http://www.w3.org/2001/XInclude" href="other.xml"></xi:include>')],
    ["xml:base", change(ROOT, '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xml:base="http://example.invalid/" title="Pruefung">')],
    ["xml:lang", change(ROOT, '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xml:lang="de" title="Pruefung">')],
    ["xml:space", change(ROOT, '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xml:space="preserve" title="Pruefung">')],
    ["xml:id", change(ROOT, '<dcrgraph xmlns:k="urn:kumbuka:process-model:1" xml:id="g" title="Pruefung">')],
  ];
  for (const [what, xml] of NAMESPACES)
    it(`namespaces: ${what}`, async () => {
      await refusedWith(xml, "10c-namespace");
    });
});

describe("reading safely: the parser resolves no entity", () => {
  const parse = (xml: string) => {
    const parser = createParser();
    const texts: string[] = [];
    let error: string | null = null;
    parser.ontext = (t) => texts.push(t);
    parser.onattribute = (a) => texts.push(a.value);
    parser.onerror = (e) => {
      error = e.message;
      throw e;
    };
    try {
      parser.write(xml).close();
    } catch {
      // the error is kept above
    }
    return { error: error as string | null, text: texts.join("") };
  };

  it("knows the five entities of XML and no other, not those of HTML", () => {
    expect(parse("<a>&lt;&gt;&amp;&quot;&apos;</a>")).toEqual({ error: null, text: `<>&"'` });
    const html = parse("<a>&copy;&nbsp;</a>");
    expect(html.error).toContain("Invalid character entity");
  });

  it("does not expand an entity declared in an internal subset", () => {
    const r = parse('<!DOCTYPE a [\n<!ENTITY a "lol">\n<!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">\n]>\n<a t="&b;">&b;</a>');
    expect(r.error).toContain("Invalid character entity");
    expect(r.text).not.toContain("lol");
  });

  it("does not resolve an external entity", () => {
    const r = parse('<!DOCTYPE a [\n<!ENTITY x SYSTEM "file:///etc/hostname">\n]>\n<a>&x;</a>');
    expect(r.error).toContain("Invalid character entity");
    expect(r.text.trim()).toBe("");
  });

  it("does not load an external DTD: the declaration is only an event, nothing is fetched", () => {
    const parser = createParser();
    const seen: string[] = [];
    parser.ondoctype = (d) => seen.push(d);
    parser.write('<!DOCTYPE a SYSTEM "http://example.invalid/x.dtd">\n<a>x</a>').close();
    expect(seen).toEqual([' a SYSTEM "http://example.invalid/x.dtd"']);
  });
});

describe("reading safely: the limits, at and above", () => {
  it("the defaults are those of check.py", () => {
    expect(DEFAULT_LIMITS).toEqual({
      "max-bytes": 4194304,
      "max-depth": 64,
      "max-events": 5000,
      "max-embedded": 64,
      "max-attribute": 4096,
      "max-text": 16384,
      "max-variables": 2000,
      "max-relations": 50000,
      "max-span": 1000000,
    });
  });

  it("max-bytes: the size in bytes", async () => {
    const padded = (size: number) => {
      const base = utf8(BASE).length;
      // "<!--", "-->", two line breaks
      return "<!--" + "x".repeat(size - base - 9) + "-->\n" + BASE + "\n";
    };
    expect(utf8(padded(4194304)).length).toBe(4194304);
    await accepted(padded(4194304));
    await refusedAt(padded(4194305), "max-bytes");
  });

  it("max-depth: the element depth, counting elements only", async () => {
    // events (depth 4) > n nests > an event > custom > visualization > location:
    // the location stands at depth 8 + n
    const chain = (n: number) => {
      let xml = event("tief");
      for (let i = n; i >= 1; i--) xml = `<event id="tief__${i}" type="nesting" k:id="tief/${i}">${VIS}${xml}</event>`;
      return after(EVENTS, xml + "\n");
    };
    await accepted(chain(56));
    await refusedAt(chain(57), "max-depth");
  });

  it("max-events: the event definitions, not the references of the marking", async () => {
    const extra = (n: number) => after(EVENTS, Array.from({ length: n }, (_, i) => event(`e${i}`)).join(""));
    // the base defines 3 events and references 3 in its marking
    await accepted(extra(4997));
    await refusedAt(extra(4998), "max-events");
  });

  it("max-embedded: the embedded models", async () => {
    const model = (i: number) =>
      `<k:model process="m${i}" sha256="${"0".repeat(64)}" version="1"><dcrgraph title="M${i}"><specification><resources><events></events></resources><constraints></constraints></specification><runtime><marking></marking></runtime></dcrgraph></k:model>`;
    const embedded = (n: number) => beforeEnd(`<k:embedded>${Array.from({ length: n }, (_, i) => model(i)).join("")}</k:embedded>\n`);
    await accepted(embedded(64));
    await refusedAt(embedded(65), "max-embedded");
  });

  it("max-attribute: the characters of an attribute value", async () => {
    const titled = (n: number) => change('title="Pruefung"', `title="${"a".repeat(n)}"`);
    await accepted(titled(4096));
    const findings = await refusedAt(titled(4097), "max-attribute");
    expect(findings[0].message).toContain("4097 characters");
  });

  it("max-text: the characters of a text, comments removed, indentation not counted", async () => {
    const instructed = (text: string) =>
      after('<k:executor role="einkauf"></k:executor>', `<k:instruction>${text}</k:instruction>`, BASE.replace(/<k:activity event="melden"[\s\S]*?<\/k:activity>/, ""));
    await accepted(instructed("t".repeat(16384)));
    await refusedAt(instructed("t".repeat(16385)), "max-text");
    // a comment splits nothing: the text around it counts as one
    await refusedAt(instructed("t".repeat(10000) + "<!-- c -->" + "t".repeat(6385)), "max-text");
    await accepted(instructed("t".repeat(10000) + "<!-- c -->" + "t".repeat(6384)));
    // indentation between elements is not a text
    await accepted(change("<labels></labels>", `<labels>${" ".repeat(20000)}</labels>`));
  });

  it("max-variables: the variable declarations", async () => {
    const extra = (n: number) =>
      after(VARIABLES, Array.from({ length: n }, (_, i) => `<variable id="v${i}" k:domain="bool" k:name="v${i}.x"></variable>\n`).join(""));
    await accepted(extra(1997));
    await refusedAt(extra(1998), "max-variables");
  });

  it("max-relations: the relation elements", async () => {
    // 250 more events give 250 * 249 distinct ordered pairs, enough for 50000
    const ids = Array.from({ length: 250 }, (_, i) => `r${i}`);
    const pairs: string[] = [];
    for (const s of ids) for (const t of ids) if (s !== t) pairs.push(`<condition sourceId="${s}" targetId="${t}"></condition>`);
    const related = (n: number) => after(CONDITIONS, pairs.slice(0, n).join("\n") + "\n", after(EVENTS, ids.map(event).join("")));
    // the base holds one relation; the size of these documents needs a larger max-bytes
    const limits = { "max-bytes": 16 * 1024 * 1024 };
    await accepted(related(49999), limits);
    await refusedAt(related(50000), "max-relations", limits);
  });

  it("max-span: the values of an int variable", async () => {
    const span = (max: number) => change('k:max="3" k:min="0"', `k:max="${max}" k:min="0"`);
    await accepted(span(999999));
    await refusedAt(span(1000000), "max-span");
  });

  it("max-span: the k:max of a sub-process", async () => {
    const sub = (max: number) =>
      change(
        "<subProcesses></subProcesses>",
        `<subProcesses><subProcess id="runde" k:id="runde" k:max="${max}" k:multiplicity="rounds">${VIS}</subProcess></subProcesses>`
      );
    await accepted(sub(1000000));
    await refusedAt(sub(1000001), "max-span");
  });

  it("takes the limits per call: a document accepted by the defaults is refused by a lower limit", async () => {
    const xml = after(EVENTS, Array.from({ length: 8 }, (_, i) => event(`e${i}`)).join(""));
    await accepted(xml);
    const findings = await refusedAt(xml, "max-events", { "max-events": 10 });
    expect(findings[0].message).toContain("11 events, above the limit of 10");
    await expect(importProcessModel(xml, { "max-nothing": 1 } as Partial<Limits>)).rejects.toThrow("unknown limit");
  });
});
