// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Reading a Kumbuka model safely (FORMAT 10c), on the bytes and on the event
// stream of the parser, before a graph is built. The order of the checks and
// the way each limit is counted follow read_safely of the reference reader
// check.py; the rule of each finding is the first word of its message there.

import sax from "sax";
import type { Limits } from "./limits";
import type { Finding } from "./types";
import { KUMBUKA_NS } from "./types";
import { scanProlog } from "./rootSniff";

export interface XAttribute {
  uri: string | null;
  local: string;
  name: string;
  value: string;
}

export interface XElement {
  uri: string | null;
  local: string;
  name: string;
  attributes: XAttribute[];
  children: XElement[];
  line: number;
  column: number;
}

export type ReadResult = { ok: true; root: XElement } | { ok: false; findings: Finding[] };

// C1 controls, the bidirectional controls and the invisible characters (10c, R3)
const FORBIDDEN = /[\u0080-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/;
const DECLARATION = /^<\?xml\s+version\s*=\s*["']([^"']*)["'](?:\s+encoding\s*=\s*["']([^"']*)["'])?/;
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const XMLNS = "http://www.w3.org/2000/xmlns/";

const refuse = (rule: string, message: string, extra: Partial<Finding> = {}): ReadResult => ({
  ok: false,
  findings: [{ rule, message: `${rule}: ${message}`, ...extra }],
});

// The offset of the first byte that does not start a well-formed UTF-8
// sequence (Unicode, table 3-7), or -1.
export function firstInvalidUtf8(bytes: Uint8Array): number {
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      i++;
      continue;
    }
    let need: number;
    let lo = 0x80;
    let hi = 0xbf;
    if (b >= 0xc2 && b <= 0xdf) need = 1;
    else if (b >= 0xe0 && b <= 0xef) {
      need = 2;
      if (b === 0xe0) lo = 0xa0;
      if (b === 0xed) hi = 0x9f;
    } else if (b >= 0xf0 && b <= 0xf4) {
      need = 3;
      if (b === 0xf0) lo = 0x90;
      if (b === 0xf4) hi = 0x8f;
    } else return i;
    for (let k = 1; k <= need; k++) {
      const c = bytes[i + k];
      const [min, max] = k === 1 ? [lo, hi] : [0x80, 0xbf];
      if (c === undefined || c < min || c > max) return i;
    }
    i += need + 1;
  }
  return -1;
}

const codePoints = (s: string): number => {
  let n = 0;
  for (const _ of s) n++;
  return n;
};

export function toBytes(xml: string | Uint8Array): Uint8Array | null {
  if (typeof xml !== "string") return xml;
  if (LONE_SURROGATE.test(xml)) return null;
  return new TextEncoder().encode(xml);
}

export function readSafely(input: string | Uint8Array, limits: Limits): ReadResult {
  const raw = toBytes(input);
  if (raw === null) return refuse("10c-utf8", "not UTF-8 (a lone surrogate in the text)");
  if (raw.length > limits["max-bytes"])
    return refuse("10c-limit", `${raw.length} bytes, above the limit of ${limits["max-bytes"]}`, {
      limit: "max-bytes",
    });
  const [b0, b1, b2, b3] = raw;
  const utf16or32Bom =
    (b0 === 0xff && b1 === 0xfe) ||
    (b0 === 0xfe && b1 === 0xff) ||
    (b0 === 0 && b1 === 0 && b2 === 0xfe && b3 === 0xff);
  if (utf16or32Bom || raw.includes(0))
    return refuse("10c-utf8", "not UTF-8 (byte order mark or NUL of UTF-16/32)");
  const body = b0 === 0xef && b1 === 0xbb && b2 === 0xbf ? raw.subarray(3) : raw;
  const bad = firstInvalidUtf8(body);
  if (bad >= 0) return refuse("10c-utf8", `not UTF-8 at byte ${bad}`);
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
  if (text.normalize("NFC") !== text)
    return refuse("10c-nfc", "the text is not in Unicode normalisation form NFC");
  const forbidden = FORBIDDEN.exec(text);
  if (forbidden) {
    const cp = forbidden[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
    return refuse("10c-chars", `the character U+${cp} at character ${codePoints(text.slice(0, forbidden.index))}`);
  }
  const declaration = DECLARATION.exec(text);
  if (declaration) {
    if (declaration[1] !== "1.0") return refuse("10c-version", `XML version ${declaration[1]} (1.0 only)`);
    const encoding = declaration[2];
    if (encoding !== undefined && !["utf-8", "utf8"].includes(encoding.toLowerCase()))
      return refuse("10c-utf8", `declared encoding ${encoding}`);
  }
  // sax reports a document type declaration as an event and never reads its
  // entities; it is refused here on the text, before the parser sees it
  if (scanProlog(text).doctype) return refuse("10c-doctype", "document type declaration");
  return parseChecked(text, limits);
}

// The parser: strict XML with namespaces; only the five predefined entities
// of XML are known (strictEntities), so no other entity is ever resolved.
// What is not well-formed is refused as 10c-syntax; the one case sax lets
// through in this mode, an attribute twice in a start tag, parseChecked
// refuses itself.
export function createParser(): sax.SAXParser {
  // strictEntities is an option of sax that its type declarations lack
  const options: sax.SAXOptions & { strictEntities: boolean } = { xmlns: true, position: true, strictEntities: true };
  return sax.parser(true, options);
}

interface Open {
  element: XElement;
  // the namespace bindings in scope at this element
  scope: Map<string, string>;
}

function parseChecked(text: string, limits: Limits): ReadResult {
  const parser = createParser();
  const findings: Finding[] = [];
  const limit = (name: keyof Limits, message: string, at?: XElement) =>
    findings.push({
      rule: "10c-limit",
      limit: name,
      message: `10c-limit: ${message}`,
      ...(at ? { line: at.line, column: at.column, element: at.local } : {}),
    });
  const namespace = (message: string, at?: XElement) =>
    findings.push({
      rule: "10c-namespace",
      message: `10c-namespace: ${message}`,
      ...(at ? { line: at.line, column: at.column, element: at.local } : {}),
    });

  // FORMAT 10c and 10 (G-7): a character reference must not hide a refused
  // character or a text outside NFC, so the checks of the written form are
  // made again on every value as the parser resolved it
  const resolved = (value: string, where: string, at?: XElement) => {
    const position = at ? { line: at.line, column: at.column, element: at.local } : {};
    const forbidden = FORBIDDEN.exec(value);
    if (forbidden) {
      const cp = forbidden[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
      findings.push({ rule: "10c-chars", message: `10c-chars: the character U+${cp} in ${where}`, ...position });
    }
    if (value.normalize("NFC") !== value)
      findings.push({ rule: "10c-nfc", message: `10c-nfc: ${where} is not in Unicode normalisation form NFC`, ...position });
  };

  const stack: Open[] = [];
  const declarations: Array<[string, string]> = [];
  let root: XElement | null = null;
  let rootScope = new Map<string, string>();
  let syntax: string | null = null;
  let doctype = false;
  let run = "";
  let maxDepth = 0;
  let events = 0;
  let eventsOpen = 0;
  let embedded = 0;
  let variables = 0;
  let relations = 0;
  const tooLongTexts: Array<[number, XElement | undefined]> = [];
  const elementChecks: Array<() => void> = [];

  const flush = () => {
    // a text is the character data between two tags; comments and processing
    // instructions are removed and split nothing; indentation is not counted
    const at = stack[stack.length - 1]?.element;
    if (run !== "") resolved(run, `a text of ${at?.name ?? "the document"}`, at);
    if (run.replace(/[ \t\r\n]/g, "") !== "") {
      const n = codePoints(run);
      if (n > limits["max-text"]) tooLongTexts.push([n, at]);
    }
    run = "";
  };

  parser.onerror = (e: Error) => {
    syntax = e.message.split("\n")[0];
    throw e;
  };
  parser.ondoctype = () => {
    doctype = true;
  };
  parser.ontext = (t: string) => {
    run += t;
  };
  parser.oncdata = (t: string) => {
    run += t;
  };
  // the attributes of the next tag, as sax reports them one by one: its
  // `attributes` record is an ordinary object, in which an attribute named
  // `__proto__` would vanish into the prototype
  let tagAttributes: sax.QualifiedAttribute[] = [];
  parser.onattribute = (a: sax.QualifiedAttribute | { name: string; value: string }) => {
    tagAttributes.push(a as sax.QualifiedAttribute);
  };
  // XML 1.0, well-formedness constraint "Unique Att Spec", and Namespaces in
  // XML 1.0, 6.3: no attribute name twice in a start tag, and no two
  // attributes with the same namespace name and local name. sax checks
  // neither in its namespace mode and reports both attributes, so the tag is
  // refused here as not well-formed; one pass over the attributes of the tag
  const duplicate = (tag: string, attributes: sax.QualifiedAttribute[]): string | null => {
    const names = new Set<string>();
    // the local name of an attribute has no space, so the first space ends it
    const expanded = new Map<string, string>();
    for (const a of attributes) {
      if (names.has(a.name)) return `duplicate attribute ${a.name} on ${tag}`;
      names.add(a.name);
      if (!a.uri) continue;
      const key = `${a.local} ${a.uri}`;
      const other = expanded.get(key);
      if (other !== undefined) return `attributes ${other} and ${a.name} on ${tag} are the same attribute {${a.uri}}${a.local}`;
      expanded.set(key, a.name);
    }
    return null;
  };
  parser.onopentag = (tag: sax.Tag | sax.QualifiedTag) => {
    flush();
    const node = tag as sax.QualifiedTag;
    const tagged = tagAttributes;
    tagAttributes = [];
    const twice = duplicate(node.name, tagged);
    if (twice !== null) {
      syntax = twice;
      throw new Error(twice);
    }
    const own = new Map<string, string>();
    const attributes: XAttribute[] = [];
    for (const a of tagged) {
      if (a.name === "xmlns" || a.name.startsWith("xmlns:") || a.uri === XMLNS) {
        const prefix = a.name === "xmlns" ? "" : a.name.slice(6);
        own.set(prefix, a.value);
        declarations.push([prefix, a.value]);
      } else {
        attributes.push({ uri: a.uri || null, local: a.local, name: a.name, value: a.value });
      }
    }
    const element: XElement = {
      uri: node.uri || null,
      local: node.local,
      name: node.name,
      attributes,
      children: [],
      line: parser.line + 1,
      column: parser.column,
    };
    for (const a of tagged) resolved(a.value, `the value of ${a.name} on ${node.name}`, element);
    const parent = stack[stack.length - 1];
    if (parent) parent.element.children.push(element);
    else root = element;
    const inherited = parent ? parent.scope : new Map<string, string>();
    const scope = new Map([...inherited, ...own]);
    const redeclares = [...own].some(([prefix, uri]) => inherited.get(prefix) !== uri);
    stack.push({ element, scope });
    if (!parent) rootScope = scope;
    maxDepth = Math.max(maxDepth, stack.length);

    const plain = element.uri === null;
    if (plain && element.local === "event" && eventsOpen > 0) events++;
    if (plain && element.local === "events") eventsOpen++;
    if (element.uri === KUMBUKA_NS && element.local === "model") embedded++;
    const p = parent?.element;
    if (plain && element.local === "variable" && p?.uri === null && p.local === "variables") variables++;
    const g = stack[stack.length - 3]?.element;
    if (g && g.uri === null && g.local === "constraints") relations++;

    elementChecks.push(() => {
      for (const a of attributes) {
        const n = codePoints(a.value);
        if (n > limits["max-attribute"])
          limit("max-attribute", `an attribute of ${n} characters, above the limit of ${limits["max-attribute"]}`, element);
      }
      const attr = (uri: string, local: string) =>
        attributes.find((a) => a.uri === uri && a.local === local)?.value;
      if (plain && element.local === "variable") {
        const lo = attr(KUMBUKA_NS, "min");
        const hi = attr(KUMBUKA_NS, "max");
        if (lo && hi && /^-?[0-9]+$/.test(lo) && /^-?[0-9]+$/.test(hi) && BigInt(hi) - BigInt(lo) + 1n > BigInt(limits["max-span"])) {
          const id = attributes.find((a) => a.uri === null && a.local === "id")?.value;
          limit("max-span", `the int variable ${id} has more than ${limits["max-span"]} values`, element);
        }
      }
      if (plain && element.local === "subProcess") {
        const max = attr(KUMBUKA_NS, "max");
        if (max && /^[0-9]+$/.test(max) && BigInt(max) > BigInt(limits["max-span"])) {
          const id = attributes.find((a) => a.uri === null && a.local === "id")?.value;
          limit("max-span", `the sub-process ${id} allows more than ${limits["max-span"]} instances`, element);
        }
      }
      if (parent && redeclares) namespace(`a namespace declaration below the root, on ${element.local}`, element);
      if (element.uri !== null && element.uri !== KUMBUKA_NS)
        namespace(`element {${element.uri}}${element.local} of a foreign namespace`, element);
      for (const a of attributes)
        if (a.uri !== null && a.uri !== KUMBUKA_NS)
          namespace(`attribute {${a.uri}}${a.local} on ${element.local}`, element);
    });
  };

  parser.onclosetag = () => {
    flush();
    const closed = stack.pop()!.element;
    if (closed.uri === null && closed.local === "events") eventsOpen--;
  };

  try {
    parser.write(text).close();
  } catch (e) {
    if (syntax === null) syntax = String((e as Error).message ?? e).split("\n")[0];
  }
  if (syntax !== null) return refuse("10c-syntax", syntax, { line: parser.line + 1, column: parser.column });
  if (doctype) return refuse("10c-doctype", "document type declaration");
  if (root === null) return refuse("10c-syntax", "no root element");

  if (maxDepth > limits["max-depth"])
    limit("max-depth", `element depth ${maxDepth}, above the limit of ${limits["max-depth"]}`);
  if (events > limits["max-events"]) limit("max-events", `${events} events, above the limit of ${limits["max-events"]}`);
  if (embedded > limits["max-embedded"])
    limit("max-embedded", `${embedded} embedded models, above the limit of ${limits["max-embedded"]}`);
  if (variables > limits["max-variables"])
    limit("max-variables", `${variables} variables, above the limit of ${limits["max-variables"]}`);
  if (relations > limits["max-relations"])
    limit("max-relations", `${relations} relations, above the limit of ${limits["max-relations"]}`);
  for (const [n, at] of tooLongTexts)
    limit("max-text", `a text of ${n} characters, above the limit of ${limits["max-text"]}`, at);
  const onlyK =
    declarations.length === 1 &&
    declarations[0][0] === "k" &&
    declarations[0][1] === KUMBUKA_NS &&
    rootScope.size === 1 &&
    rootScope.get("k") === KUMBUKA_NS;
  if (!onlyK) {
    const listed = declarations.map(([p, u]) => `(${p === "" ? "default" : p}, ${u})`).join(", ");
    namespace(`the file declares [${listed}]; exactly one xmlns:k="${KUMBUKA_NS}", on the root, is allowed`);
  }
  for (const check of elementChecks) check();
  return findings.length ? { ok: false, findings } : { ok: true, root };
}
