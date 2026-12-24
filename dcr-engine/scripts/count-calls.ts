// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Counts the calls of a process model file and the events of every called
// model on the document itself, for the measurement over the corpus
// (measure-corpus.ts). It uses fast-xml-parser and nothing of src/kumbuka/, so
// that the expectation it gives does not come from the importer it checks.
//
// A call is a k:call of the k:schedule of a graph that is in place: the main
// graph, and transitively every model a call in place calls. The called model
// is the k:model of the root's k:embedded with the same process, version and
// sha256 (FORMAT 10a). Its events are the elements `event` below an element
// `events` that are no nest (`type="nesting"`), and its sub-processes, at any
// depth of its graph; the events of the models it calls in turn are counted
// with it in `total`, not in `own`.

import { XMLParser } from "fast-xml-parser";

const KUMBUKA_NS = "urn:kumbuka:process-model:1";

interface Node {
  name: string;
  attrs: Record<string, string>;
  children: Node[];
}

export interface CountedCall {
  // k:id of the calling event, as the k:call names it
  event: string;
  process: string;
  version: string;
  sha256: string;
  // number of calls between the main graph and this one: 0 in the main graph
  depth: number;
  // k:ids of the events and sub-processes of the called model itself
  own: string[];
  // events of the called model with every call it makes in place
  total: number;
}

function toTree(xml: string): Node {
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: "",
    parseAttributeValue: false,
    parseTagValue: false,
    trimValues: true,
  });
  const convert = (raw: any): Node[] =>
    (raw as any[]).flatMap((entry) => {
      const name = Object.keys(entry).find((k) => k !== ":@");
      if (name === undefined || name === "#text" || name.startsWith("?") || name.startsWith("!")) return [];
      const attrs: Record<string, string> = {};
      for (const [k, v] of Object.entries(entry[":@"] ?? {})) attrs[k] = String(v);
      return [{ name, attrs, children: convert(entry[name]) }];
    });
  const roots = convert(parser.parse(xml));
  if (roots.length !== 1) throw new Error(`count-calls: ${roots.length} root elements`);
  return roots[0];
}

export function countCalls(xml: string): CountedCall[] {
  const root = toTree(xml);
  const prefixes = Object.entries(root.attrs)
    .filter(([k, v]) => k.startsWith("xmlns:") && v === KUMBUKA_NS)
    .map(([k]) => k.slice("xmlns:".length));
  if (prefixes.length !== 1) throw new Error(`count-calls: the root declares ${KUMBUKA_NS} ${prefixes.length} times with a prefix`);
  const k = (local: string) => `${prefixes[0]}:${local}`;
  const kids = (n: Node | undefined, name: string) => (n ? n.children.filter((c) => c.name === name) : []);

  const models = new Map<string, Node>();
  for (const embedded of kids(root, k("embedded")))
    for (const model of kids(embedded, k("model"))) {
      const graph = kids(model, "dcrgraph")[0];
      const key = `${model.attrs.process}@${model.attrs.version}#${model.attrs.sha256}`;
      if (graph && !models.has(key)) models.set(key, graph);
    }

  // the k:ids of the events and sub-processes of one graph, the embedded
  // models of the root left out
  const ownItems = (graph: Node): string[] => {
    const out: string[] = [];
    const walk = (n: Node, underEvents: boolean) => {
      for (const c of n.children) {
        if (c.name === k("embedded")) continue;
        if (c.name === "event" && underEvents && c.attrs.type !== "nesting") out.push(c.attrs[k("id")]);
        if (c.name === "subProcess") out.push(c.attrs[k("id")]);
        walk(c, underEvents || c.name === "events");
      }
    };
    walk(graph, false);
    return out;
  };

  const calls: CountedCall[] = [];
  const visit = (graph: Node, depth: number): number => {
    if (depth > 64) throw new Error("count-calls: calls nested deeper than 64");
    let total = ownItems(graph).length;
    for (const schedule of kids(graph, k("schedule")))
      for (const call of kids(schedule, k("call"))) {
        const { event, process, version, sha256 } = call.attrs;
        const callee = models.get(`${process}@${version}#${sha256}`);
        if (!callee) throw new Error(`count-calls: the call of ${event} names ${process}@${version}, which k:embedded does not hold`);
        const entry: CountedCall = { event, process, version, sha256, depth, own: ownItems(callee), total: 0 };
        calls.push(entry);
        entry.total = visit(callee, depth + 1);
        total += entry.total;
      }
    return total;
  };
  visit(root, 0);
  return calls;
}
