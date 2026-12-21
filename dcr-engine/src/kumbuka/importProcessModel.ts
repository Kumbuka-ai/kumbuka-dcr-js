// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The entry point of the import of a process model file (FORMAT version 3).
// The root decides the mode (FORMAT 2, fork specification section 1):
// - the root declares urn:kumbuka:process-model:1: a Kumbuka model, read
//   safely (safeRead.ts), checked against the profile (profile.ts) and built
//   with the Kumbuka data (model.ts);
// - the root declares no namespace urn:kumbuka:process-model:...: the graph
//   goes the unchanged upstream path (upstreamPath.ts).
// There is no mixed mode.

import type { DCRGraphS } from "../types";
import type { Limits } from "./limits";
import { resolveLimits } from "./limits";
import { buildGraph } from "./model";
import { checkProfile } from "./profile";
import { attributeValue, decodeLeniently, scanProlog } from "./rootSniff";
import { readSafely } from "./safeRead";
import type { Finding, ImportResult } from "./types";
import { KUMBUKA_NS_FAMILY } from "./types";
import { upstreamImport } from "./upstreamPath";

export interface ImportOptions {
  // the upstream import; the unchanged path of dcr-js unless replaced
  upstream?: (xml: string) => Promise<DCRGraphS>;
}

export type Mode = "kumbuka" | "upstream";

// The mode (FORMAT 2, 10d, operator decision E-M4). A root whose namespace
// value, read as a parser reads it, starts with urn:kumbuka:process-model: is
// read as a Kumbuka model; whether that value is exactly version 1, another
// version (10c-namespace) or a reference no XML parser accepts (10c-syntax) is
// decided by the strict reading, on the value the parser gives, as check.py
// decides it after parsing.
export function decideMode(xml: string | Uint8Array): { mode: Mode } {
  const text = typeof xml === "string" ? xml : decodeLeniently(xml);
  const prolog = scanProlog(text);
  // a document type declaration that cannot be stepped over hides the root;
  // a declaration of the Kumbuka namespace anywhere then decides for the
  // Kumbuka mode, whose reading refuses the declaration (10c-doctype)
  if (prolog.doctype && prolog.rootDeclarations === null && KUMBUKA_ANYWHERE.test(attributeValue(text))) return { mode: "kumbuka" };
  const declarations = prolog.rootDeclarations ?? [];
  if (declarations.some((d) => d.uri.startsWith(KUMBUKA_NS_FAMILY))) return { mode: "kumbuka" };
  return { mode: "upstream" };
}

const KUMBUKA_ANYWHERE = /xmlns(:[^\s=]+)?\s*=\s*["']urn:kumbuka:process-model:/;

const GUARDED_RELATION = /<(?:condition|response|include|exclude|milestone|spawn)\b[^>]*\bexpressionId\s*=\s*(["'])(.*?)\1/g;
const EXPRESSION = /<expression\b[^>]*>/g;
const ATTRIBUTE = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`);

// the text of an attribute value with its references resolved, for a warning
const unescape = (value: string) =>
  value.replace(/&(lt|gt|amp|quot|apos|#x[0-9a-fA-F]+|#[0-9]+);/g, (_, ref: string) =>
    ref === "lt" ? "<" : ref === "gt" ? ">" : ref === "amp" ? "&" : ref === "quot" ? '"' : ref === "apos" ? "'"
      : String.fromCodePoint(ref[1] === "x" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10))
  );

// The guards a graph without the root declaration names (fork specification
// section 1): the upstream path drops them, the warning names them. Read from
// the text, as the upstream path gets it; the graph itself is not touched.
function droppedGuards(text: string): Finding | null {
  const ids = [...text.matchAll(GUARDED_RELATION)].map((m) => unescape(m[2]));
  if (ids.length === 0) return null;
  const values = new Map<string, string>();
  for (const [tag] of text.matchAll(EXPRESSION)) {
    const id = tag.match(ATTRIBUTE("id"));
    const value = tag.match(ATTRIBUTE("value"));
    if (id && value && !values.has(unescape(id[2]))) values.set(unescape(id[2]), unescape(value[2]));
  }
  const expressions = [...new Set(ids)];
  const named = expressions.map((id) => (values.has(id) ? `${id} = ${JSON.stringify(values.get(id))}` : id)).join(", ");
  return {
    rule: "upstream-guards-dropped",
    expressions,
    message: `upstream-guards-dropped: ${ids.length} relation(s) name a guard expression; the upstream import drops them: ${named}`,
  };
}

export async function importProcessModel(
  xml: string | Uint8Array,
  limits?: Partial<Limits>,
  options: ImportOptions = {}
): Promise<ImportResult> {
  const { mode } = decideMode(xml);
  if (mode === "upstream") {
    const text = typeof xml === "string" ? xml : decodeLeniently(xml);
    const warnings: Finding[] = [];
    const dropped = droppedGuards(text);
    if (dropped) warnings.push(dropped);
    try {
      const graph = await (options.upstream ?? upstreamImport)(text);
      return { ok: true, mode, graph, warnings };
    } catch (e) {
      return {
        ok: false,
        mode,
        findings: [{ rule: "upstream-import", message: `upstream-import: ${(e as Error).message ?? e}` }],
      };
    }
  }

  const resolved = resolveLimits(limits);
  const read = readSafely(xml, resolved);
  if (!read.ok) return { ok: false, mode, findings: read.findings };
  const profile = checkProfile(read.root);
  if (profile.length) return { ok: false, mode, findings: profile };
  const built = buildGraph(read.root, resolved);
  if ("findings" in built) return { ok: false, mode, findings: built.findings };
  return { ok: true, mode, graph: built.graph, warnings: [] };
}
