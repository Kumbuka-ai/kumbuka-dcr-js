// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Instances and their addresses (M 4.4): the main graph is the instance "",
// every spawn adds an instance of a sub-process with its own marking and its
// own variables, addressed by the path of instances from the main graph down;
// what accepting means for an instance and for a run (M 2, 5.6).

import type { GraphId, RunIndex } from "./runIndex";
import { COUNTERS, isSubProcess, kumbukaId, systemName } from "./runIndex";
import type { CallerError, RunValue } from "./runTypes";
import { ownValue } from "./guards";

export interface Instance {
  // the address: "" for the main graph, "l/body[1]", "l/body[1]/l2/body[2]"
  key: string;
  sub: GraphId;
  parent: string | null;
  ordinal: number;
  excluded: boolean;
  // the marking of the atomic events of its graph
  executed: Set<string>;
  included: Set<string>;
  pending: Set<string>;
  // the sub-processes of its graph that have counted as executed (M 4.4)
  subExecuted: Set<string>;
  // per sub-process of its graph, the addresses of its instances by ordinal
  children: Map<string, string[]>;
  // the variables it holds; null is a gap
  values: Map<string, RunValue | null>;
}

export interface RunState {
  instances: Map<string, Instance>;
  ended: boolean;
}

export function cloneState(state: RunState): RunState {
  const instances = new Map<string, Instance>();
  for (const [key, i] of state.instances)
    instances.set(key, {
      ...i,
      executed: new Set(i.executed),
      included: new Set(i.included),
      pending: new Set(i.pending),
      subExecuted: new Set(i.subExecuted),
      children: new Map([...i.children].map(([s, list]) => [s, [...list]])),
      values: new Map(i.values),
    });
  return { instances, ended: state.ended };
}

export const eventAddress = (instance: string, kid: string) => (instance === "" ? kid : `${instance}/${kid}`);

// A new instance of the graph `sub` in its initial marking (FORMAT 5.4), with
// the variables whose home is that graph: a counter at 0, any other a gap.
export function newInstance(index: RunIndex, state: RunState, sub: GraphId, parent: Instance | null): Instance {
  const initial = index.graph.marking;
  let key = "";
  let ordinal = 0;
  if (parent !== null && sub !== null) {
    const siblings = parent.children.get(sub) ?? [];
    ordinal = siblings.length + 1;
    key = eventAddress(parent.key, `${kumbukaId(index, sub)}[${ordinal}]`);
    parent.children.set(sub, [...siblings, key]);
  }
  const events = index.events.get(sub)!;
  const instance: Instance = {
    key,
    sub,
    parent: parent?.key ?? null,
    ordinal,
    excluded: false,
    executed: new Set(events.filter((e) => initial.executed.has(e))),
    included: new Set(events.filter((e) => initial.included.has(e))),
    pending: new Set(events.filter((e) => initial.pending.has(e))),
    subExecuted: new Set(index.subProcesses.get(sub)!.filter((s) => initial.executed.has(s))),
    children: new Map(),
    values: new Map(),
  };
  for (const v of index.homeVariables.get(sub)!) {
    const system = systemName(ownValue(index.graph.kumbuka.variables, v)!.name);
    instance.values.set(v, system && COUNTERS.has(system.counter) ? 0 : null);
  }
  state.instances.set(key, instance);
  return instance;
}

// the instance of `graph` that `key` stands in or below, walking up
export function instanceOf(state: RunState, key: string, graph: GraphId): Instance | undefined {
  for (let i = state.instances.get(key); i; i = i.parent === null ? undefined : state.instances.get(i.parent))
    if (i.sub === graph) return i;
  return undefined;
}

// Excluding an instance excludes everything in it, nested instances included:
// none of their events stays included (M 4.4, C 0 R6).
export function excludeInstance(state: RunState, key: string) {
  const instance = state.instances.get(key)!;
  instance.excluded = true;
  instance.included.clear();
  for (const list of instance.children.values()) for (const child of list) excludeInstance(state, child);
}

// a sub-process is included as its graph's initial marking says; excluding it
// excludes its instances and leaves it included (M 4.4)
export const subIncluded = (index: RunIndex, sub: string) => index.graph.marking.included.has(sub);

// open: an instance of it that is not excluded does not accept (M 4.4)
export function subOpen(index: RunIndex, state: RunState, instance: Instance, sub: string): boolean {
  return (instance.children.get(sub) ?? []).some((key) => {
    const child = state.instances.get(key)!;
    return !child.excluded && !accepting(index, state, child);
  });
}

// An instance accepts when no included event and no included sub-process in
// it is pending (M 2, 4.4).
export function accepting(index: RunIndex, state: RunState, instance: Instance): boolean {
  for (const e of instance.pending) if (instance.included.has(e)) return false;
  for (const s of index.subProcesses.get(instance.sub)!)
    if (subIncluded(index, s) && subOpen(index, state, instance, s)) return false;
  return true;
}

// The run ends when its main graph accepts and no instance that is not
// excluded is open (M 5.6).
export function runEnded(index: RunIndex, state: RunState): boolean {
  for (const i of state.instances.values()) if (!i.excluded && !accepting(index, state, i)) return false;
  return true;
}

// After an act, every sub-process with an accepting instance that is not
// excluded counts as executed, and stays so (M 4.4).
export function markExecutedSubProcesses(index: RunIndex, state: RunState) {
  for (const i of state.instances.values())
    if (i.parent !== null && !i.excluded && accepting(index, state, i)) state.instances.get(i.parent)!.subExecuted.add(i.sub!);
}

export type Address =
  | { ok: true; instance: string; event: string }
  | { ok: false; error: CallerError; message: string };

const ORDINAL = /\[(0|[1-9][0-9]*)\]/g;

// Reads an instance address along the structure: the k:id of a sub-process
// with its ordinal, link by link, then the unabridged k:id of an atomic event
// in the graph reached. It does not ask whether the instance exists.
export function parseAddress(index: RunIndex, address: unknown): Address {
  const invalid = (message: string): Address => ({ ok: false, error: "address-invalid", message: `address-invalid: ${message}` });
  if (typeof address !== "string" || address === "") return invalid("the address is no non-empty string");
  const unknown = (kid: string): Address =>
    kid.includes("[") || kid.includes("]")
      ? invalid(`${kid} holds a bracket that is no ordinal [<n>] with n from 1`)
      : index.known.has(kid)
      ? invalid(`${address}: ${kid} does not stand in the graph the address reaches`)
      : { ok: false, error: "event-unknown", message: `event-unknown: ${address}: the model holds no event ${kid}` };
  let graph: GraphId = null;
  let instance = "";
  let at = 0;
  for (const m of address.matchAll(ORDINAL)) {
    const kid = address.slice(at, m.index);
    const id = index.ids.get(graph)!.get(kid);
    if (id === undefined) return unknown(kid);
    if (!isSubProcess(index, id)) return invalid(`${kid} is an atomic event and has no instances`);
    instance = eventAddress(instance, `${kid}[${m[1]}]`);
    graph = id;
    at = m.index! + m[0].length;
    if (address[at] !== "/") return invalid(`an ordinal is followed by "/" and an event`);
    at++;
  }
  const kid = address.slice(at);
  const id = index.ids.get(graph)!.get(kid);
  if (id === undefined) return unknown(kid);
  if (isSubProcess(index, id)) return invalid(`${kid} is a sub-process; an event of it is addressed through an ordinal`);
  return { ok: true, instance, event: id };
}
