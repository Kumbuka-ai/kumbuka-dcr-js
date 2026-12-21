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

import sax from "sax";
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

const RELATIONS: { [container: string]: string } = {
  conditions: "condition",
  responses: "response",
  includes: "include",
  excludes: "exclude",
  milestones: "milestone",
  spawns: "spawn",
};

// The guards a graph without the root declaration names (fork specification
// section 1): the upstream path drops them, the warning names them. Read from
// the structure of the document, as the upstream path reads it: `sax` in strict
// mode without namespaces and with its default entities, the parser and the
// options under the `xml2js` of the portal converter, so that what that path
// reads this reading reads too. A relation is an element `condition`,
// `response`, `include`, `exclude`, `milestone` or `spawn` in its container
// (`conditions`, ...) with an `expressionId`; it names the `expression` of that
// id in the `expressions` of its own `dcrgraph`. Comments, processing
// instructions and character data are no elements. The graph is not touched.
function droppedGuards(text: string): Finding | null {
  interface Graph {
    expressions: Map<string, string>;
    named: string[];
  }
  const graphs: Graph[] = [];
  const open: Array<{ name: string; graph: Graph | undefined }> = [];
  const parser = sax.parser(true, {});
  parser.onerror = (e: Error) => {
    throw e;
  };
  parser.onopentag = (tag: sax.Tag | sax.QualifiedTag) => {
    const name = tag.name;
    const attribute = (key: string) => {
      const value = Object.prototype.hasOwnProperty.call(tag.attributes, key) ? tag.attributes[key] : undefined;
      return typeof value === "string" ? value : value?.value;
    };
    const parent = open[open.length - 1];
    let graph = parent?.graph;
    if (name === "dcrgraph") {
      graph = { expressions: new Map(), named: [] };
      graphs.push(graph);
    } else if (graph && parent.name === "expressions" && name === "expression") {
      const id = attribute("id");
      const value = attribute("value");
      if (id !== undefined && value !== undefined && !graph.expressions.has(id)) graph.expressions.set(id, value);
    } else if (graph && parent && Object.prototype.hasOwnProperty.call(RELATIONS, parent.name) && RELATIONS[parent.name] === name) {
      const id = attribute("expressionId");
      if (id !== undefined) graph.named.push(id);
    }
    open.push({ name, graph });
  };
  parser.onclosetag = () => {
    open.pop();
  };
  try {
    parser.write(text).close();
  } catch (e) {
    return {
      rule: "upstream-guards-unread",
      message: `upstream-guards-unread: the relations and expressions of the graph could not be read (${((e as Error).message ?? String(e)).split("\n")[0]}); the upstream import drops any guard it has`,
    };
  }
  const relations = graphs.reduce((n, g) => n + g.named.length, 0);
  if (relations === 0) return null;
  const expressions: string[] = [];
  const named: string[] = [];
  for (const graph of graphs)
    for (const id of new Set(graph.named)) {
      expressions.push(id);
      named.push(graph.expressions.has(id) ? `${id} = ${JSON.stringify(graph.expressions.get(id))}` : id);
    }
  return {
    rule: "upstream-guards-dropped",
    expressions,
    message: `upstream-guards-dropped: ${relations} relation(s) name a guard expression; the upstream import drops them: ${named.join(", ")}`,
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
