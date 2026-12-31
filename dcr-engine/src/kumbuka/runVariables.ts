// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Variables of a run (M 4.3, 4.4; C 6, 7, 9, 11): which instance holds a
// variable, how the values of an act name the variables of its event, what an
// executed event writes, and the assignment a guard reads.

import type { GuardAssignment, ParsedGuard } from "./guards";
import { ownValue } from "./guards";
import type { Instance, RunState } from "./runInstances";
import { instanceOf } from "./runInstances";
import type { RunIndex } from "./runIndex";
import { kumbukaId } from "./runIndex";
import type { CallerError, RunValue } from "./runTypes";
import type { Variable, VariableDomain } from "./types";

export const variable = (index: RunIndex, id: string): Variable => ownValue(index.graph.kumbuka.variables, id)!;

// the instance that holds a variable, seen from an instance at or below it
export const holder = (index: RunIndex, state: RunState, from: string, id: string): Instance | undefined =>
  instanceOf(state, from, index.home.get(id)!);

export function inDomain(value: unknown, domain: VariableDomain): value is RunValue {
  if (domain.type === "bool") return typeof value === "boolean";
  if (domain.type === "enum") return typeof value === "string" && domain.values.includes(value);
  return typeof value === "number" && Number.isSafeInteger(value) && value >= domain.min && value <= domain.max;
}

const describe = (v: unknown) => (typeof v === "string" ? JSON.stringify(v) : String(v));

export type ResolvedValues =
  | { ok: true; values: Map<string, RunValue> }
  | { ok: false; error: CallerError; message: string };

// The values of an act, by variable. A name `x` stands for the variable
// `<k:id of the event>.x` the event writes, any other name for the variable of
// that full k:name the event writes. A name without a dot for which the event
// writes no variable is passed over: it may be an output of the activity in
// k:admission, which the fork does not read (fork specification 1), so the
// fork can neither confirm nor refuse it. A name with a dot for a variable the
// event does not write, for a counted counter or with a value outside the
// domain is the caller's mistake.
export function resolveValues(index: RunIndex, event: string, values: unknown): ResolvedValues {
  const resolved = new Map<string, RunValue>();
  if (values === undefined) return { ok: true, values: resolved };
  const fail = (error: CallerError, message: string): ResolvedValues => ({ ok: false, error, message: `${error}: ${message}` });
  if (values === null || typeof values !== "object" || Array.isArray(values))
    return fail("value-domain", "the values of an act are an object of names");
  const kid = kumbukaId(index, event);
  const writes = [...(ownValue(index.graph.kumbuka.writes, event) ?? [])];
  for (const name of Object.keys(values)) {
    const value = (values as { [name: string]: unknown })[name];
    const target =
      writes.find((v) => variable(index, v).name === `${kid}.${name}`) ?? writes.find((v) => variable(index, v).name === name);
    if (target === undefined && !name.includes(".")) continue;
    if (target === undefined) return fail("value-not-written", `the event ${kid} writes no variable ${name}`);
    const v = variable(index, target);
    if (resolved.has(target)) return fail("value-twice", `the act names ${v.name} twice`);
    if (index.counter.has(target)) return fail("value-counted", `${v.name} is counted by the run, not given by an act`);
    if (!inDomain(value, v.domain)) return fail("value-domain", `${describe(value)} is no value of the domain of ${v.name}`);
    resolved.set(target, value);
  }
  return { ok: true, values: resolved };
}

// The counters an executed event raises, with their values after it: started,
// completed, extensions and lapses by one; approve and refuse by one where
// the value `value` of the act names them, so with `values` undefined only the
// counters raised whatever the act gives.
export function raisedCounters(
  index: RunIndex,
  state: RunState,
  from: string,
  event: string,
  values: Map<string, RunValue> | undefined
): Array<{ id: string; holder: Instance; value: number }> {
  const kid = kumbukaId(index, event);
  const writes = [...(ownValue(index.graph.kumbuka.writes, event) ?? [])];
  const vote = writes.find((v) => variable(index, v).name === `${kid}.value`);
  const named = vote === undefined || values === undefined ? undefined : values.get(vote);
  const raised: Array<{ id: string; holder: Instance; value: number }> = [];
  for (const id of writes) {
    const counter = index.counter.get(id);
    if (counter === undefined) continue;
    if ((counter === "approve" || counter === "refuse") && counter !== named) continue;
    const at = holder(index, state, from, id);
    if (at === undefined) continue;
    raised.push({ id, holder: at, value: (at.values.get(id) as number) + 1 });
  }
  return raised;
}

// whether a raised counter stays within its domain (M 4.3)
export const withinDomain = (index: RunIndex, id: string, value: number) => inDomain(value, variable(index, id).domain);

// Writes the variables of an executed event (M 5.4): every counter it raises,
// and every other variable it writes the value of the act, or a gap where the
// act gives none, also over an earlier value.
export function writeValues(index: RunIndex, state: RunState, from: string, event: string, values: Map<string, RunValue>) {
  for (const { id, holder: at, value } of raisedCounters(index, state, from, event, values)) at.values.set(id, value);
  for (const id of ownValue(index.graph.kumbuka.writes, event) ?? []) {
    if (index.counter.has(id)) continue;
    holder(index, state, from, id)?.values.set(id, values.get(id) ?? null);
  }
}

// The assignment a guard of an event's relation reads before the act is known:
// the counters every execution raises with their new value; every other
// variable the event writes, whose value the act gives (approve and refuse
// included), as a gap; anything else with its value now.
export function assignmentBeforeAct(index: RunIndex, state: RunState, from: string, event: string, guard: ParsedGuard): GuardAssignment {
  const result = assignment(index, state, from, guard);
  const raised = new Map(raisedCounters(index, state, from, event, undefined).map((c) => [c.id, c.value]));
  for (const id of ownValue(index.graph.kumbuka.writes, event) ?? []) {
    if (!Object.prototype.hasOwnProperty.call(guard.variables, id)) continue;
    if (raised.has(id)) result[id] = raised.get(id)!;
    else delete result[id];
  }
  return result;
}

// The assignment a guard reads, seen from an instance: an enum as the ordinal
// of its key (FORMAT 5.3), a gap as no value.
export function assignment(index: RunIndex, state: RunState, from: string, guard: ParsedGuard): GuardAssignment {
  const result: GuardAssignment = Object.create(null);
  for (const id of Object.keys(guard.variables)) {
    const value = holder(index, state, from, id)?.values.get(id);
    if (value === null || value === undefined) continue;
    const domain = variable(index, id).domain;
    result[id] = domain.type === "enum" ? domain.values.indexOf(value as string) + 1 : (value as boolean | number);
  }
  return result;
}
