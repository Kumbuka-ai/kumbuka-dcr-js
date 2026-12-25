// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The search over the runs of an imported Kumbuka model (M 11.1, 11.3; fork
// specification E5; reading u of the order of stage V4): a breadth-first search
// whose states are the states of a run of the fork and whose steps are the acts
// the run accepts on the performable addresses (searchPerformable.ts: the
// executable ones someone may perform, reading y), with the values of
// searchModel. It evaluates no relation itself: executability, acts and the end
// of a run are those of startKumbukaRun, actKumbukaRun and executableAddresses.
// Answers:
// deadlocks, dead events, reachability of each event and of an accepting
// marking, each with a shortest witness trace. Facts: docs/facts/search.md.

import { ownRecord, ownValue } from "./guards";
import { startKumbukaRun, actKumbukaRun } from "./run";
import { leavesSection } from "./runExecute";
import type { GraphId } from "./runIndex";
import type { RunState } from "./runInstances";
import { cloneState, parseAddress } from "./runInstances";
import { holder } from "./runVariables";
import type { KumbukaRun, RunAct, RunValue, RunValues } from "./runTypes";
import type { KumbukaGraph } from "./types";
import type { SearchModel } from "./searchModel";
import { combinations, DISTRIBUTION_INSTANCES, searchModel } from "./searchModel";
import { performableAddresses } from "./searchPerformable";
import type { Assumption, EventAnswer, SearchLimit, SearchOptions, SearchResult, Witness } from "./searchTypes";

export const DEFAULT_STATE_LIMIT = 50000;
export const DEFAULT_INSTANCE_LIMIT = 3;

interface Node {
  run: KumbukaRun;
  start: RunValues;
  parent: Node | null;
  act: RunAct | null;
  assumptions: Omit<Assumption, "act">[];
}

// The identity of a state: every instance with its marking, its children and
// its variables, the shadows left out (they are set before each act).
export function stateKey(state: RunState, shadows: ReadonlyMap<string, unknown>): string {
  const sorted = <T>(xs: Iterable<T>) => [...xs].sort();
  const parts = [];
  for (const key of sorted(state.instances.keys())) {
    const i = state.instances.get(key)!;
    parts.push([
      key,
      i.excluded,
      sorted(i.executed),
      sorted(i.included),
      sorted(i.pending),
      sorted(i.subExecuted),
      [...i.children].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      [...i.values].filter(([id]) => !shadows.has(id)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ]);
  }
  return JSON.stringify([state.ended, parts]);
}

// the state with the shadows set to `values`, or as it is where there are none
function withShadows(state: RunState, values: Map<string, RunValue>): RunState {
  if (values.size === 0) return state;
  const copy = cloneState(state);
  const root = copy.instances.get("")!;
  for (const [id, value] of values) root.values.set(id, value);
  return copy;
}

function clearShadows(state: RunState, model: SearchModel) {
  const root = state.instances.get("")!;
  for (const id of model.shadows.keys()) root.values.set(id, null);
}

// The free readings of `values` seen from the instances `readers` that differ
// from the value the run holds there: the assumptions of reading w.
function deviations(model: SearchModel, state: RunState, values: Map<string, RunValue>, readers: (shadow: string) => string[]) {
  const result: Omit<Assumption, "act">[] = [];
  for (const [id, value] of values) {
    const s = model.shadows.get(id)!;
    const seen = new Set<string>();
    for (const from of readers(id)) {
      const at = holder(model.index, state, from, s.counter);
      if (at === undefined || seen.has(at.key)) continue;
      seen.add(at.key);
      const actual = at.values.get(s.counter) ?? null;
      if (actual !== value) result.push({ variable: s.name, instance: at.key, relation: s.relation, value, actual });
    }
  }
  return result;
}

// the instances that read a shadow in a condition or milestone: those of the graphs of its targets
function conditionReaders(model: SearchModel, state: RunState, shadow: string): string[] {
  const graphs = new Set<GraphId>(
    model.index.relations
      .filter((r) => (r.kind === "condition" || r.kind === "milestone") && r.guard && ownValue(r.guard.variables, shadow) !== undefined)
      .map((r) => model.index.container.get(r.target) as GraphId)
  );
  return [...state.instances.values()].filter((i) => !i.excluded && graphs.has(i.sub)).map((i) => i.key);
}

function witness(node: Node, last?: { act?: RunAct; assumptions: Omit<Assumption, "act">[] }): Witness {
  const steps: Node[] = [];
  for (let n: Node | null = node; n && n.act; n = n.parent) steps.unshift(n);
  const acts = steps.map((s) => s.act!);
  const assumptions: Assumption[] = steps.flatMap((s, i) => s.assumptions.map((a) => ({ act: i, ...a })));
  if (last?.act) acts.push(last.act);
  for (const a of last?.assumptions ?? []) assumptions.push({ act: last?.act ? acts.length - 1 : acts.length, ...a });
  return { start: node.start, acts, assumptions, replayable: assumptions.length === 0 };
}

const byDeviations = <T extends { assumptions: unknown[] }>(xs: T[]) =>
  xs.map((x, i) => ({ x, i })).sort((p, q) => p.x.assumptions.length - q.x.assumptions.length || p.i - q.i).map((p) => p.x);

export function searchKumbukaModel(graph: KumbukaGraph, options: SearchOptions = {}): SearchResult {
  const plain = startKumbukaRun(graph);
  if (!plain.ok) return { searched: false, findings: plain.findings };

  const model = searchModel(graph);
  const { index } = model;
  const stateLimit = options.stateLimit ?? DEFAULT_STATE_LIMIT;
  const instanceLimit = options.instanceLimit ?? DEFAULT_INSTANCE_LIMIT;
  const limits = new Set<SearchLimit>(model.limits);

  const atomic = [...graph.events].filter((id) => ownValue(graph.kumbuka.events, id) !== undefined);
  const reached = new Map<string, { witness: Witness; acted: boolean; open: boolean }>();
  const deadlocks: Witness[] = [];
  const stuck: Witness[] = [];
  let accepting: Witness | undefined;

  const visited = new Map<string, Node>();
  const queue: Node[] = [];
  const admit = (node: Node) => {
    const key = stateKey(node.run.state, model.shadows);
    if (visited.has(key)) return;
    if (visited.size >= stateLimit) {
      limits.add("states");
      return;
    }
    visited.set(key, node);
    queue.push(node);
    options.onState?.(node.run);
  };

  for (const values of combinations(model.inputs, model.choices)) {
    const start = ownRecord([...values].map(([id, v]): [string, RunValue] => [ownValue(graph.kumbuka.variables, id)!.name, v]));
    const result = startKumbukaRun(model.searched, start);
    if (!result.ok) throw new Error(`start refused: ${JSON.stringify(result.findings)}`);
    admit({ run: result.run, start, parent: null, act: null, assumptions: [] });
  }

  // a third instance of a distribution, which the search does not explore: with
  // `length` at most 2 and the next-element guard none arises, so where one
  // does, something else drives the spawning and M 11.3 no longer grounds zero,
  // one and two instances; the result is incomplete (limit `instances`)
  const third = (state: RunState) =>
    [...state.instances.values()].some((i) => [...i.children].some(([sub, list]) => model.distributions.has(sub) && list.length > DISTRIBUTION_INSTANCES));
  // the instances beyond the instance limit of a sub-process without k:max
  // outside a distribution (reading x)
  const beyond = (state: RunState) =>
    [...state.instances.values()].some((i) =>
      [...i.children].some(([sub, list]) => !index.max.has(sub) && !model.distributions.has(sub) && list.length > instanceLimit)
    );

  for (let head = 0; head < queue.length; head++) {
    const node = queue[head];
    const state = node.run.state;
    if (state.ended && accepting === undefined) accepting = witness(node);

    // the performable addresses and deadlock under every value of the shadows conditions read
    const sigmas = byDeviations(
      combinations(model.conditionShadows, model.choices).map((values) => ({
        values,
        assumptions: deviations(model, state, values, (s) => conditionReaders(model, state, s)),
      }))
    );
    const addresses = new Map<string, string>();
    let deadlock = false;
    for (const sigma of sigmas) {
      const performing = performableAddresses(index, withShadows(state, sigma.values));
      if (!state.ended && performing.length === 0 && !deadlock) {
        deadlock = true;
        deadlocks.push(witness(node, { assumptions: sigma.assumptions }));
      }
      for (const address of performing) {
        if (addresses.has(address)) continue;
        const parsed = parseAddress(index, address);
        if (!parsed.ok) throw new Error(`performable address ${address} does not resolve`);
        addresses.set(address, parsed.event);
        if (!reached.has(parsed.event)) reached.set(parsed.event, { witness: witness(node, { assumptions: sigma.assumptions }), acted: false, open: true });
      }
    }

    // the acts: every performable address, every value of the shadows it reads
    // and every combination of the values it gives; per new state the one with
    // the fewest assumptions
    const successors = new Map<string, { run: KumbukaRun; act: RunAct; assumptions: Omit<Assumption, "act">[] }>();
    let anyAccepted = false;
    for (const address of [...addresses.keys()].sort()) {
      const event = addresses.get(address)!;
      const instance = parseAddress(index, address) as { ok: true; instance: string };
      const chain = [{ key: instance.instance, event }];
      for (let next = leavesSection(index, state, chain[0].key, event); next; next = leavesSection(index, state, next.key, next.event)) chain.push(next);
      const readers = new Map<string, string[]>();
      for (const c of chain) for (const s of model.eventShadows.get(c.event) ?? []) readers.set(s, [...(readers.get(s) ?? []), c.key]);
      const writes = [...(ownValue(graph.kumbuka.writes, event) ?? [])].filter((v) => !index.counter.has(v));
      for (const shadowValues of combinations([...readers.keys()], model.choices))
        for (const values of combinations(writes, model.choices)) {
          const act: RunAct = { event: address };
          if (values.size) act.values = ownRecord([...values].map(([id, v]): [string, RunValue] => [ownValue(graph.kumbuka.variables, id)!.name, v]));
          const result = actKumbukaRun({ index, state: withShadows(state, shadowValues) }, act);
          if (result.result !== "accepted") continue;
          anyAccepted = true;
          // a free reading in a condition reads the counter now, in an effect after the act has written
          const assumptions = [...readers.keys()].flatMap((s) => {
            const value = new Map([[s, shadowValues.get(s)!]]);
            return deviations(model, model.conditionShadows.includes(s) ? state : result.run.state, value, () => readers.get(s)!);
          });
          clearShadows(result.run.state, model);
          // the event and every event the act executes with it where an error
          // leaves a section (M 5.2) are reached with this act as the last
          for (const c of chain) {
            const r = reached.get(c.event);
            if (r === undefined) reached.set(c.event, { witness: witness(node, { act, assumptions }), acted: true, open: true });
            else if (r.open && (!r.acted || assumptions.length < r.witness.assumptions.length)) {
              r.witness = witness(node, { act, assumptions });
              r.acted = true;
            }
          }
          if (third(result.run.state) || beyond(result.run.state)) {
            limits.add("instances");
            continue;
          }
          const key = stateKey(result.run.state, model.shadows);
          const known = successors.get(key);
          if (!known || assumptions.length < known.assumptions.length) successors.set(key, { run: result.run, act, assumptions });
        }
    }
    for (const r of reached.values()) r.open = false;
    if (!state.ended && !deadlock && !anyAccepted) stuck.push(witness(node));
    for (const s of successors.values()) admit({ run: s.run, start: node.start, parent: node, act: s.act, assumptions: s.assumptions });
  }

  const complete = limits.size === 0;
  const undetermined = complete ? false : ("undetermined" as const);
  const events: EventAnswer[] = atomic.map((id) => {
    const info = ownValue(graph.kumbuka.events, id)!;
    const r = reached.get(id);
    const answer: EventAnswer = { event: id, model: info.model, id: info.kumbukaId, reachable: r ? true : undetermined };
    if (r) {
      answer.witness = r.witness;
      answer.acted = r.acted;
    }
    return answer;
  });
  return {
    searched: true,
    complete,
    limits: [...limits].sort(),
    states: visited.size,
    deadlocks,
    deadlockFree: deadlocks.length ? false : complete ? true : "undetermined",
    events,
    deadEvents: events.filter((e) => e.reachable === false).map((e) => e.event),
    accepting: accepting ? { reachable: true, witness: accepting } : { reachable: undetermined },
    stuck,
  };
}
