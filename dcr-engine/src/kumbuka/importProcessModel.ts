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

// The object `xml2js` builds from a document with the options of the portal
// converter (`parseStringPromise(xml)`, the defaults of xml2js 0.6:
// `explicitArray`, attributes under `$`, text under `_`), built here the way
// its parser builds it, on the same `sax` in strict mode without namespaces,
// so that the warning reads what the upstream path reads: the leading byte
// order mark removed; per element `_` first, then `$`, then every child name
// in the order its first element closes, each with the array of its
// elements; a text of white space only removed, unless it came from CDATA; an
// element with a text alone becomes that text, one with nothing at all the
// white space it held. An error before the root closes fails the reading, one
// after it is ignored, as the promise of `xml2js` is settled by then.
function portalObject(text: string): any {
  if (text.trim() === "") return null;
  if (text[0] === "\uFEFF") text = text.substring(1);
  const define = (obj: any, key: string, value: unknown) =>
    Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
  const assignOrPush = (obj: any, key: string, value: unknown) => {
    if (!(key in obj)) define(obj, key, [value]);
    else {
      if (!(obj[key] instanceof Array)) define(obj, key, [obj[key]]);
      obj[key].push(value);
    }
  };
  const stack: any[] = [];
  let result: any = null;
  let ended = false;
  const parser = sax.parser(true, { trim: false, normalize: false, xmlns: false });
  parser.onerror = (e: Error) => {
    if (!ended) throw e;
    parser.resume();
  };
  parser.onopentag = (node: sax.Tag | sax.QualifiedTag) => {
    if (ended) return;
    const obj: any = {};
    obj["_"] = "";
    const attributes: any = node.attributes;
    for (const key in attributes) {
      if (!Object.prototype.hasOwnProperty.call(attributes, key)) continue;
      if (!("$" in obj)) obj["$"] = {};
      define(obj["$"], key, attributes[key]);
    }
    obj["#name"] = node.name;
    stack.push(obj);
  };
  parser.onclosetag = () => {
    if (ended) return;
    let obj = stack.pop();
    const name = obj["#name"];
    delete obj["#name"];
    let cdata = false;
    if (obj.cdata === true) {
      cdata = true;
      delete obj.cdata;
    }
    let emptyStr: string | undefined;
    if (obj["_"].match(/^\s*$/) && !cdata) {
      emptyStr = obj["_"];
      delete obj["_"];
    } else if (Object.keys(obj).length === 1 && "_" in obj) obj = obj["_"];
    if (typeof obj === "object" && obj !== null && Object.keys(obj).length === 0) obj = emptyStr;
    if (stack.length > 0) assignOrPush(stack[stack.length - 1], name, obj);
    else {
      result = {};
      define(result, name, obj);
      ended = true;
    }
  };
  const ontext = (t: string) => {
    if (ended) return undefined;
    const s = stack[stack.length - 1];
    if (s) s["_"] += t;
    return s;
  };
  parser.ontext = ontext;
  parser.oncdata = (t: string) => {
    const s = ontext(t);
    if (s) s.cdata = true;
  };
  parser.write(text).close();
  return result;
}

const own = (obj: any, key: string) =>
  obj !== null && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;

// The guards a graph without the root declaration names (fork specification
// section 1): the upstream path drops them, the warning names them. The
// relations are selected as the portal converter selects them
// (modeler/lib/DCRPortalConverter, `convertCustomToBPMN`, `handleSubProcesses`,
// `handleRelations`, `getRelationType`), on the object `xml2js` gives it
// (`portalObject`): the graph of every sub-process of the root
// (`Object.values(dcrgraph.specification[0].resources[0].subProcesses[0].subProcess)`,
// each `.dcrgraph[0]`, unless `subProcesses[0]` is empty) and the root graph;
// of a graph, every group of `Object.values(specification[0].constraints[0])`
// that is not empty, which is the first element of each name; of a group, its
// first key and every element under it (`Object.values(group[0])[0]`): the
// elements named like the first child of the group, whatever that name is
// (a `response` under `conditions`, a `templateSpawn` under `templateSpawns`),
// and no other child. A relation with an `expressionId` names the `expression`
// of that id in `specification/resources/expressions` of its own graph.
// Where the converter cannot read the relations, it refuses the graph and the
// import fails; no warning is given then. The graph is not touched.
function droppedGuards(text: string): Finding | null {
  let doc: any;
  try {
    doc = portalObject(text);
  } catch (e) {
    return {
      rule: "upstream-guards-unread",
      message: `upstream-guards-unread: the relations and expressions of the graph could not be read (${((e as Error).message ?? String(e)).split("\n")[0]}); the upstream import drops any guard it has`,
    };
  }
  interface Graph {
    expressions: Map<string, string>;
    named: string[];
  }
  const graphOf = (xml: any): Graph => {
    const named: string[] = [];
    for (const relationGroup of Object.values(xml.specification[0].constraints[0]) as any[]) {
      if (relationGroup[0] === "") continue;
      for (const relation of Object.values(relationGroup[0])[0] as any) {
        const id = own(relation.$, "expressionId");
        if (typeof id === "string") named.push(id);
      }
    }
    const expressions = new Map<string, string>();
    const lists = own(own(xml.specification[0], "resources")?.[0], "expressions");
    for (const list of Array.isArray(lists) ? lists : []) {
      const listed = own(list, "expression");
      for (const expression of Array.isArray(listed) ? listed : []) {
        const id = own(own(expression, "$"), "id");
        const value = own(own(expression, "$"), "value");
        if (typeof id === "string" && typeof value === "string" && !expressions.has(id)) expressions.set(id, value);
      }
    }
    return { expressions, named };
  };
  let graphs: Graph[];
  try {
    const root = doc.dcrgraph;
    graphs = [graphOf(root)];
    if (root.specification[0].resources[0].subProcesses[0] !== "")
      for (const subProcess of Object.values(root.specification[0].resources[0].subProcesses[0].subProcess) as any[])
        graphs.push(graphOf(subProcess.dcrgraph[0]));
  } catch {
    return null;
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
