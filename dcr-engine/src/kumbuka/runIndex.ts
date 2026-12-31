// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The structure a run of a Kumbuka model reads and never changes: which graph
// holds each event and sub-process, the identifiers per graph, the relations
// with their guards resolved from nests onto members, and where each variable
// lives (M 4.3, 4.4). Built once per start from the imported graph, which it
// only reads; facts in docs/facts/execution.md.

import type { ParsedGuard } from "./guards";
import { ownValue } from "./guards";
import type { KumbukaGraph, RelationKind } from "./types";

// a graph: null for the main graph of the run, else the portal identifier of
// the sub-process whose graph it is
export type GraphId = string | null;

export interface ResolvedRelation {
  kind: RelationKind;
  source: string;
  target: string;
  guard?: ParsedGuard;
  // the relation as the model document declares it, for findings
  declared: string;
}

// The system variables of M 4.3 the core counts or takes from an act.
export type Counter = "started" | "completed" | "extensions" | "lapses" | "approve" | "refuse";
export const COUNTERS: ReadonlySet<string> = new Set<Counter>(["started", "completed", "extensions", "lapses", "approve", "refuse"]);
export const GIVEN_SYSTEM: ReadonlySet<string> = new Set(["length"]);

// `sys.<block>.<name>`: <block> is what stands between `sys.` and the last dot
export function systemName(name: string): { block: string; counter: string } | null {
  if (!name.startsWith("sys.")) return null;
  const dot = name.lastIndexOf(".");
  return { block: name.slice(4, Math.max(4, dot)), counter: name.slice(dot + 1) };
}

export interface RunIndex {
  graph: KumbukaGraph;
  // the graph that holds an atomic event or a sub-process
  container: Map<string, GraphId>;
  // per graph: k:id -> portal identifier, for atomic events and sub-processes
  ids: Map<GraphId, Map<string, string>>;
  // every k:id of an atomic event or sub-process of the run, in any graph
  known: Set<string>;
  events: Map<GraphId, string[]>;
  subProcesses: Map<GraphId, string[]>;
  relations: ResolvedRelation[];
  // outgoing excludes, includes, responses and spawns per source
  effects: Map<string, ResolvedRelation[]>;
  // incoming conditions and milestones per target
  conditions: Map<string, ResolvedRelation[]>;
  milestones: Map<string, ResolvedRelation[]>;
  // the graph whose instance holds a variable
  home: Map<string, GraphId>;
  homeVariables: Map<GraphId, string[]>;
  // supported system variables: the counted ones with their kind, `length`
  counter: Map<string, Counter>;
  given: Set<string>;
  // per sub-process: its bound of instances per enclosing instance, if any
  max: Map<string, number>;
}

export const isSubProcess = (index: RunIndex, id: string) => ownValue(index.graph.kumbuka.subProcesses, id) !== undefined;

export function kumbukaId(index: RunIndex, id: string): string {
  const k = index.graph.kumbuka;
  return (ownValue(k.events, id) ?? ownValue(k.subProcesses, id))!.kumbukaId;
}

// the prefix of the placed model an identifier belongs to ("" for the main
// model): the import prefixes the identifiers of a called model with
// `<section>:`, and a portal identifier holds no colon (FORMAT 10b)
export const modelOf = (id: string) => id.slice(0, id.lastIndexOf(":") + 1);

export function depth(index: RunIndex, graph: GraphId): number {
  let n = 0;
  for (let g = graph; g !== null; g = index.container.get(g)!) n++;
  return n;
}

// whether `outer` is `inner` or a graph enclosing it
export function encloses(index: RunIndex, outer: GraphId, inner: GraphId): boolean {
  for (let g: GraphId = inner; ; g = index.container.get(g)!) {
    if (g === outer) return true;
    if (g === null) return false;
  }
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

export function buildIndex(graph: KumbukaGraph): RunIndex {
  const k = graph.kumbuka;
  const index: RunIndex = {
    graph,
    container: new Map(),
    ids: new Map([[null, new Map()]]),
    known: new Set(),
    events: new Map([[null, []]]),
    subProcesses: new Map([[null, []]]),
    relations: [],
    effects: new Map(),
    conditions: new Map(),
    milestones: new Map(),
    home: new Map(),
    homeVariables: new Map([[null, []]]),
    counter: new Map(),
    given: new Set(),
    max: new Map(),
  };
  const containerOf = (id: string): GraphId => ownValue(graph.subProcessMap, id)?.id ?? null;
  for (const id of Object.keys(k.subProcesses)) {
    index.ids.set(id, new Map());
    index.events.set(id, []);
    index.subProcesses.set(id, []);
    index.homeVariables.set(id, []);
  }
  // graph.events holds atomic events and sub-processes in document order
  for (const id of graph.events) {
    const sub = isSubProcess(index, id);
    if (!sub && ownValue(k.events, id) === undefined) continue;
    const container = containerOf(id);
    const kid = kumbukaId(index, id);
    index.container.set(id, container);
    index.ids.get(container)!.set(kid, id);
    index.known.add(kid);
    (sub ? index.subProcesses : index.events).get(container)!.push(id);
    if (sub) {
      const info = ownValue(k.subProcesses, id)!;
      // a section has no bound of its own, only its k:max where it carries
      // one: every execution of its call spawns a new instance (M 4.4, C 8
      // `b =>> b/section`)
      if (info.max !== undefined) index.max.set(id, Number(info.max));
    }
  }

  // a relation from or to a nest stands for the relations from or to its
  // members, as the import resolves them for the engine of dcr-js
  const resolve = (x: string): string[] => {
    const nest = ownValue(k.nests, x);
    return nest ? nest.members.flatMap(resolve) : [x];
  };
  for (const r of k.relations) {
    const declared = `${r.kind} ${r.source} -> ${r.target}`;
    for (const source of resolve(r.source))
      for (const target of resolve(r.target)) {
        const relation: ResolvedRelation = { kind: r.kind, source, target, declared };
        if (r.parsedGuard) relation.guard = r.parsedGuard;
        index.relations.push(relation);
        if (r.kind === "condition") push(index.conditions, target, relation);
        else if (r.kind === "milestone") push(index.milestones, target, relation);
        else push(index.effects, source, relation);
      }
  }

  for (const v of Object.values(k.variables)) {
    let home: GraphId = v.scope;
    const system = systemName(v.name);
    if (system && (COUNTERS.has(system.counter) || GIVEN_SYSTEM.has(system.counter))) {
      if (COUNTERS.has(system.counter)) index.counter.set(v.id, system.counter as Counter);
      else index.given.add(v.id);
      // the variables of a block belong to the instance in which the block
      // stands: the outermost graph of the same model that holds an event or
      // sub-process with k:id <block> or beginning with <block>/ (M 4.3)
      const model = modelOf(v.id);
      let best: { graph: GraphId; depth: number } | null = null;
      for (const [id, container] of index.container) {
        if (modelOf(id) !== model) continue;
        const kid = kumbukaId(index, id);
        if (kid !== system.block && !kid.startsWith(system.block + "/")) continue;
        const d = depth(index, container);
        if (best === null || d < best.depth) best = { graph: container, depth: d };
      }
      if (best) home = best.graph;
    }
    index.home.set(v.id, home);
    index.homeVariables.get(home)!.push(v.id);
  }
  return index;
}
