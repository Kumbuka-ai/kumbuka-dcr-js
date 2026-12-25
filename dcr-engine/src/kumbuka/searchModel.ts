// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// What the search chooses (readings v and w of the order of stage V4, M 11.3):
// the distributions and their counters, the free readings of those counters
// outside the next-element guard, the values of an act and the start values,
// each from its domain or from representatives that give the same answers.
// The graph the search runs is the imported graph with one change: every free
// reading of a counter reads a shadow variable of the same domain instead,
// which the search sets before each act. Facts: docs/facts/search.md S3 to S6.

import type { GuardNode, ParsedGuard, SumNode } from "./guards";
import { ownRecord, ownValue, renameGuardVariables } from "./guards";
import type { RunIndex } from "./runIndex";
import { buildIndex, modelOf, systemName } from "./runIndex";
import type { RunValue } from "./runTypes";
import type { DeclaredRelation, KumbukaGraph, Variable, VariableDomain } from "./types";

// the largest int domain run through whole where no representatives are shown
// to suffice; a larger one is run through by its representatives and the
// search is not complete (limit `values`)
export const FULL_DOMAIN_LIMIT = 64;

// the instance numbers a distribution is explored with (M 11.3)
export const DISTRIBUTION_LENGTHS = [0, 1, 2];
export const DISTRIBUTION_INSTANCES = 2;

export interface Shadow {
  id: string;
  // the counter it stands for, its k:name, the relation whose guard reads it
  counter: string;
  name: string;
  relation: string;
  domain: VariableDomain;
}

export interface SearchModel {
  // the imported graph, and the graph the search runs with the shadows in place
  graph: KumbukaGraph;
  searched: KumbukaGraph;
  index: RunIndex;
  // the `length` of every distribution, and the portal identifiers of the distributions
  lengths: Set<string>;
  distributions: Set<string>;
  shadows: Map<string, Shadow>;
  // the shadows read by a condition or milestone, in the order of declaration
  conditionShadows: string[];
  // per event, the shadows its own relations read: incoming conditions and
  // milestones, outgoing effects
  eventShadows: Map<string, string[]>;
  // per variable that an act or a start gives, its values in the order searched
  choices: Map<string, RunValue[]>;
  // the variables that get a start value, in the order of declaration
  inputs: string[];
  limits: Set<"values" | "free-reading">;
}

const variablesOf = (graph: KumbukaGraph): Variable[] => Object.values(graph.kumbuka.variables);

// The counters of every distribution: a sub-process with k:multiplicity
// "distribution" and k:over (FORMAT 5: the ballots of a quorum have the same
// multiplicity without k:over and are no distribution, M 11.3). Its block is
// what stands before "/body" in its k:id, its counters the variables
// sys.<block>.started, completed and length of the same model.
function distributionCounters(graph: KumbukaGraph) {
  const k = graph.kumbuka;
  const counters = new Map<string, { block: string; counter: string }>();
  const nextElement: Array<{ started: string; length: string }> = [];
  const distributions = new Set<string>();
  for (const [id, sub] of Object.entries(k.subProcesses)) {
    if (sub.multiplicity !== "distribution" || sub.over === undefined) continue;
    distributions.add(id);
    const block = sub.kumbukaId.endsWith("/body") ? sub.kumbukaId.slice(0, -"/body".length) : sub.kumbukaId;
    const of = new Map<string, string>();
    for (const v of variablesOf(graph)) {
      if (modelOf(v.id) !== modelOf(id)) continue;
      const system = systemName(v.name);
      if (system === null || system.block !== block) continue;
      if (system.counter === "started" || system.counter === "completed" || system.counter === "length") {
        counters.set(v.id, { block, counter: system.counter });
        of.set(system.counter, v.id);
      }
    }
    if (of.has("started") && of.has("length")) nextElement.push({ started: of.get("started")!, length: of.get("length")! });
  }
  return { counters, nextElement, distributions };
}

// the next-element guard: exactly `sys.<b>.started < sys.<b>.length` of one distribution
function isNextElement(guard: ParsedGuard, pairs: Array<{ started: string; length: string }>): boolean {
  const n = guard.root;
  if (n.kind !== "compare" || n.op !== "<" || n.left.kind !== "variable" || n.right.kind !== "variable") return false;
  const left = n.left.variable;
  const right = n.right.variable;
  return pairs.some((p) => p.started === left && p.length === right);
}

// a sum as a*x + c in the one variable x, or null where it reads another variable
function linear(n: SumNode, x: string): { a: bigint; c: bigint } | null {
  switch (n.kind) {
    case "integer":
      return { a: 0n, c: n.value };
    case "variable":
      return n.variable === x ? { a: 1n, c: 0n } : null;
    default: {
      const l = linear(n.left, x);
      const r = linear(n.right, x);
      if (l === null || r === null) return null;
      return n.kind === "add" ? { a: l.a + r.a, c: l.c + r.c } : { a: l.a - r.a, c: l.c - r.c };
    }
  }
}

const floorDiv = (p: bigint, q: bigint) => {
  const d = p / q;
  return (p % q !== 0n && (p < 0n) !== (q < 0n)) ? d - 1n : d;
};

// The values an int variable is searched with. Where every comparison that
// reads it reads it alone, as a*x + c against integers, its truth changes only
// at x = -c/a: the integers next to each such point and the bounds of the
// domain hold one value of every interval on which every guard is constant
// (search.md S5). Otherwise the whole domain up to FULL_DOMAIN_LIMIT values,
// beyond it the same representatives and `exact` false.
function intChoices(x: string, domain: { min: number; max: number }, guards: ParsedGuard[]): { values: number[]; exact: boolean } {
  const lo = BigInt(domain.min);
  const hi = BigInt(domain.max);
  const points = new Set<bigint>([lo, hi]);
  let alone = true;
  const visit = (n: GuardNode) => {
    if (n.kind === "not") visit(n.operand);
    else if (n.kind === "and" || n.kind === "or") n.operands.forEach(visit);
    else if (n.kind === "compare") {
      const reads = (s: SumNode): boolean =>
        s.kind === "variable" ? s.variable === x : s.kind !== "integer" && (reads(s.left) || reads(s.right));
      if (!reads(n.left) && !reads(n.right)) return;
      const l = linear(n.left, x);
      const r = linear(n.right, x);
      if (l === null || r === null) {
        alone = false;
        return;
      }
      const a = l.a - r.a;
      if (a === 0n) return;
      const p = r.c - l.c;
      const f = floorDiv(p, a);
      for (const t of [f - 1n, f, f + 1n, f + 2n]) points.add(t);
    }
  };
  for (const g of guards) if (ownValue(g.variables, x) !== undefined) visit(g.root);
  const representatives = [...points].filter((t) => t >= lo && t <= hi).sort((p, q) => (p < q ? -1 : p > q ? 1 : 0)).map(Number);
  if (alone) return { values: representatives, exact: true };
  if (hi - lo + 1n <= BigInt(FULL_DOMAIN_LIMIT)) {
    const all: number[] = [];
    for (let v = domain.min; v <= domain.max; v++) all.push(v);
    return { values: all, exact: true };
  }
  return { values: representatives, exact: false };
}

function domainChoices(x: string, domain: VariableDomain, guards: ParsedGuard[]): { values: RunValue[]; exact: boolean } {
  if (domain.type === "bool") return { values: [false, true], exact: true };
  if (domain.type === "enum") return { values: [...domain.values], exact: true };
  return intChoices(x, domain, guards);
}

export function searchModel(graph: KumbukaGraph): SearchModel {
  const k = graph.kumbuka;
  const { counters, nextElement, distributions } = distributionCounters(graph);
  const lengths = new Set([...counters].filter(([, c]) => c.counter === "length").map(([id]) => id));

  // every reading of a distribution counter outside the next-element guard
  // reads a shadow of its own, per declared relation and counter
  const shadows = new Map<string, Shadow>();
  const relations: DeclaredRelation[] = k.relations.map((r) => {
    const guard = r.parsedGuard;
    if (!guard || isNextElement(guard, nextElement)) return r;
    const renamed = new Map<string, string>();
    for (const id of Object.keys(guard.variables)) {
      if (!counters.has(id)) continue;
      const counter = ownValue(k.variables, id)!;
      const shadow = `\u0000free\u0000${shadows.size}`;
      shadows.set(shadow, {
        id: shadow,
        counter: id,
        name: counter.name,
        relation: `${r.kind} ${r.source} -> ${r.target}`,
        domain: counter.domain,
      });
      renamed.set(id, shadow);
    }
    if (renamed.size === 0) return r;
    return { ...r, parsedGuard: renameGuardVariables(guard, (id) => renamed.get(id) ?? id) };
  });
  const variables = ownRecord<Variable>([
    ...Object.entries(k.variables),
    ...[...shadows.values()].map((s): [string, Variable] => [
      s.id,
      { id: s.id, name: `free ${s.name} #${s.id.slice(6)}`, domain: s.domain, scope: null, writers: new Set() },
    ]),
  ]);
  const searched: KumbukaGraph = shadows.size ? { ...graph, kumbuka: { ...k, relations, variables } } : graph;
  const index = buildIndex(searched);

  const guardsOf = (rs: Iterable<{ guard?: ParsedGuard }>) => [...rs].flatMap((r) => (r.guard ? [r.guard] : []));
  const shadowsIn = (guards: ParsedGuard[]) => [...new Set(guards.flatMap((g) => Object.keys(g.variables).filter((v) => shadows.has(v))))];
  const conditionShadows = shadowsIn(guardsOf(index.relations.filter((r) => r.kind === "condition" || r.kind === "milestone")));
  const eventShadows = new Map<string, string[]>();
  for (const e of index.container.keys()) {
    const own = shadowsIn(guardsOf([...(index.conditions.get(e) ?? []), ...(index.milestones.get(e) ?? []), ...(index.effects.get(e) ?? [])]));
    if (own.length) eventShadows.set(e, own);
  }

  const limits = new Set<"values" | "free-reading">();
  // one shadow serves every instance; a condition or milestone that reads a
  // shadow beside another variable, into an event of a sub-process, could need
  // a different value per instance (search.md S4)
  for (const r of index.relations)
    if ((r.kind === "condition" || r.kind === "milestone") && r.guard && index.container.get(r.target) !== null) {
      const vars = Object.keys(r.guard.variables);
      if (vars.some((v) => shadows.has(v)) && vars.some((v) => !shadows.has(v))) limits.add("free-reading");
    }

  const guards = guardsOf(index.relations);
  const choices = new Map<string, RunValue[]>();
  const choose = (id: string, domain: VariableDomain) => {
    if (lengths.has(id) && domain.type === "int") {
      choices.set(id, DISTRIBUTION_LENGTHS.filter((n) => n >= domain.min && n <= domain.max));
      return;
    }
    const c = domainChoices(id, domain, guards);
    if (!c.exact) limits.add("values");
    choices.set(id, c.values);
  };
  // every variable an act gives: written by an event and not counted
  for (const v of variablesOf(searched)) if (!index.counter.has(v.id) && v.writers.size > 0) choose(v.id, v.domain);
  for (const s of shadows.values()) choose(s.id, s.domain);

  // start values (reading v): every declared variable of the main graph of the
  // main model without a system name that no event writes
  const inputs = variablesOf(graph)
    .filter((v) => v.scope === null && modelOf(v.id) === "" && systemName(v.name) === null && v.writers.size === 0)
    .map((v) => v.id);
  for (const id of inputs) choose(id, ownValue(k.variables, id)!.domain);

  return { graph, searched, index, lengths, distributions, shadows, conditionShadows, eventShadows, choices, inputs, limits };
}

// Every combination of the values of `ids`, the first varying slowest; one
// empty combination for no ids.
export function combinations(ids: string[], choices: Map<string, RunValue[]>): Array<Map<string, RunValue>> {
  let result: Array<Map<string, RunValue>> = [new Map()];
  for (const id of ids) {
    const next: Array<Map<string, RunValue>> = [];
    for (const partial of result) for (const value of choices.get(id)!) next.push(new Map([...partial, [id, value]]));
    result = next;
  }
  return result;
}
