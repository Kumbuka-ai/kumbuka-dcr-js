// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Finds the namespace declarations of the root element without parsing the
// document, so that the mode can be decided before anything else is read
// (FORMAT 2, fork specification section 1). The bytes are decoded leniently
// here, only to find the root; the strict reading of a Kumbuka model follows
// in safeRead.ts.

export interface NamespaceDeclaration {
  prefix: string | null; // null for a default namespace declaration
  uri: string;
}

export interface Prolog {
  doctype: boolean;
  rootDeclarations: NamespaceDeclaration[] | null; // null when no root start tag was found
}

function decodeUtf32(bytes: Uint8Array, littleEndian: boolean): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let out = "";
  for (let i = 4; i + 4 <= bytes.length; i += 4) {
    const cp = view.getUint32(i, littleEndian);
    out += cp <= 0x10ffff ? String.fromCodePoint(cp) : "\ufffd";
  }
  return out;
}

export function decodeLeniently(bytes: Uint8Array): string {
  const [b0, b1, b2, b3] = bytes;
  if (b0 === 0xff && b1 === 0xfe && b2 === 0 && b3 === 0) return decodeUtf32(bytes, true);
  if (b0 === 0 && b1 === 0 && b2 === 0xfe && b3 === 0xff) return decodeUtf32(bytes, false);
  if (b0 === 0xff && b1 === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (b0 === 0xfe && b1 === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  if (b0 === 0x3c && b1 === 0) return new TextDecoder("utf-16le").decode(bytes);
  if (b0 === 0 && b1 === 0x3c) return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

// The end of the markup declaration that starts at `from` with "<!": its
// literals in quotes are stepped over, and of a document type declaration the
// internal subset in brackets, with the comments, processing instructions and
// literals inside it, so that no bracket, quote or ">" in them ends anything
// early. -1 when it does not end.
function endOfDeclaration(text: string, from: number): number {
  let subset = false;
  let i = from + 2;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const close = text.indexOf(c, i + 1);
      if (close < 0) return -1;
      i = close + 1;
    } else if (subset && text.startsWith("<!--", i)) {
      const close = text.indexOf("-->", i + 4);
      if (close < 0) return -1;
      i = close + 3;
    } else if (subset && text.startsWith("<?", i)) {
      const close = text.indexOf("?>", i + 2);
      if (close < 0) return -1;
      i = close + 2;
    } else if (c === "[" && !subset) {
      subset = true;
      i++;
    } else if (c === "]" && subset) {
      subset = false;
      i++;
    } else if (c === ">" && !subset) {
      return i;
    } else {
      i++;
    }
  }
  return -1;
}

// An attribute value as a parser reads it (XML 1.0, 3.3.3): character
// references and the five predefined entities resolved, a literal tab, line
// feed or carriage return read as a space. Another entity reference is left
// as written; the strict reader refuses it.
export function attributeValue(raw: string): string {
  return raw
    .replace(/\r\n/g, " ")
    .replace(/[\t\n\r]/g, " ")
    .replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);/g, (whole, ref: string) => {
      if (ref[0] !== "#") return { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }[ref as "lt"];
      const cp = ref[1] === "x" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return cp <= 0x10ffff ? String.fromCodePoint(cp) : whole;
    });
}

const ATTRIBUTE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function scanProlog(text: string): Prolog {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let doctype = false;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i++;
    } else if (text.startsWith("<?", i)) {
      const end = text.indexOf("?>", i + 2);
      if (end < 0) break;
      i = end + 2;
    } else if (text.startsWith("<!--", i)) {
      const end = text.indexOf("-->", i + 4);
      if (end < 0) break;
      i = end + 3;
    } else if (text.startsWith("<!", i)) {
      if (/^<!DOCTYPE/i.test(text.slice(i, i + 9))) doctype = true;
      const end = endOfDeclaration(text, i);
      if (end < 0) break;
      i = end + 1;
    } else if (text[i] === "<") {
      let end = i + 1;
      let quote: string | null = null;
      for (; end < text.length; end++) {
        const c = text[end];
        if (quote) {
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === ">") break;
      }
      const tag = text.slice(i + 1, end);
      const declarations: NamespaceDeclaration[] = [];
      for (const m of tag.matchAll(ATTRIBUTE)) {
        const [, name, dq, sq] = m;
        const uri = attributeValue(dq ?? sq ?? "");
        if (name === "xmlns") declarations.push({ prefix: null, uri });
        else if (name.startsWith("xmlns:")) declarations.push({ prefix: name.slice(6), uri });
      }
      return { doctype, rootDeclarations: declarations };
    } else {
      break;
    }
  }
  return { doctype, rootDeclarations: null };
}
