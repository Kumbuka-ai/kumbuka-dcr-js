// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Executability of an event in an instance (M 2, 4.3, 4.4, 5.3, 5.5): included;
// every included condition source executed, every included milestone source
// not pending, where the guard of the relation does not make it count; and the
// bounds of the counters and of the instances it would spawn.

import { evaluateKumbukaGuardOverGaps } from "./guards";
import type { Instance, RunState } from "./runInstances";
import { eventAddress, instanceOf, subIncluded, subOpen } from "./runInstances";
import type { ResolvedRelation, RunIndex } from "./runIndex";
import { isSubProcess, kumbukaId } from "./runIndex";
import { assignment, assignmentBeforeAct, raisedCounters, withinDomain } from "./runVariables";

// "true", "false" or "undecided" for the guard of a relation, seen from an instance
export function guardValue(index: RunIndex, state: RunState, from: string, relation: ResolvedRelation) {
  if (!relation.guard) return { value: true as const };
  const decision = evaluateKumbukaGuardOverGaps(relation.guard, assignment(index, state, from, relation.guard));
  // the run writes only values of their domain, so no value is invalid
  if (!decision.ok) throw new Error(`guard ${relation.guard.text}: invalid ${decision.invalid.join(", ")}`);
  return decision;
}

// the marking of the source of a condition or milestone, in the instance it
// stands in seen from the target's instance
function sourceState(index: RunIndex, state: RunState, target: Instance, source: string) {
  const at = instanceOf(state, target.key, index.container.get(source)!)!;
  if (isSubProcess(index, source))
    return { included: subIncluded(index, source), executed: at.subExecuted.has(source), pending: subOpen(index, state, at, source) };
  return { included: at.included.has(source), executed: at.executed.has(source), pending: at.pending.has(source) };
}

// A guarded condition or milestone counts where its guard is true; an
// undecided guard holds the target as well (M 5.5; for the milestone by the
// decision of the order, `pre` being the pair of both), a false one does not.
function held(index: RunIndex, state: RunState, instance: Instance, event: string): boolean {
  for (const r of index.conditions.get(event) ?? []) {
    const s = sourceState(index, state, instance, r.source);
    if (s.included && !s.executed && guardValue(index, state, instance.key, r).value !== false) return true;
  }
  for (const r of index.milestones.get(event) ?? []) {
    const s = sourceState(index, state, instance, r.source);
    if (s.included && s.pending && guardValue(index, state, instance.key, r).value !== false) return true;
  }
  return false;
}

// The one count of the bound of instances: the spawns of an event in
// `instance`, counted per target sub-process and the instance it spawns into;
// the first sub-process whose existing instances plus these spawns go beyond
// its k:max, or undefined when every one stays within.
export function spawnBeyondBound(index: RunIndex, state: RunState, instance: Instance, spawns: ResolvedRelation[]): string | undefined {
  const counts = new Map<string, { sub: string; at: Instance; n: number }>();
  for (const r of spawns) {
    const at = instanceOf(state, instance.key, index.container.get(r.target)!)!;
    const key = `${at.key}\u0000${r.target}`;
    const entry = counts.get(key) ?? { sub: r.target, at, n: 0 };
    entry.n++;
    counts.set(key, entry);
  }
  for (const { sub, at, n } of counts.values()) {
    const max = index.max.get(sub);
    // written as "not within", so that a k:max that is no number bounds every spawn
    if (max !== undefined && !((at.children.get(sub)?.length ?? 0) + n <= max)) return sub;
  }
  return undefined;
}

// Executable in the current marking. The bounds are judged on what does not
// depend on the values of the act: the counters raised whatever it gives, and
// the spawns without a guard or whose guard is decided true over the values
// the event will write (assignmentBeforeAct); a spawn whose guard is undecided
// there depends on the act, does not count here and is judged by the act,
// which counts the spawns whose guard holds over the values it has written.
// Approve and refuse are judged by the act as well.
export function executable(index: RunIndex, state: RunState, instance: Instance, event: string): boolean {
  if (instance.excluded || !instance.included.has(event)) return false;
  if (held(index, state, instance, event)) return false;
  for (const c of raisedCounters(index, state, instance.key, event, undefined)) if (!withinDomain(index, c.id, c.value)) return false;
  const spawns = (index.effects.get(event) ?? []).filter((r) => {
    if (r.kind !== "spawn") return false;
    if (!r.guard) return true;
    const decision = evaluateKumbukaGuardOverGaps(r.guard, assignmentBeforeAct(index, state, instance.key, event, r.guard));
    return decision.ok && decision.value === true;
  });
  return spawnBeyondBound(index, state, instance, spawns) === undefined;
}

// The instance addresses of the executable events, sorted; none after the end.
export function executableAddresses(index: RunIndex, state: RunState): string[] {
  if (state.ended) return [];
  const result: string[] = [];
  for (const instance of state.instances.values()) {
    if (instance.excluded) continue;
    for (const e of index.events.get(instance.sub)!)
      if (executable(index, state, instance, e)) result.push(eventAddress(instance.key, kumbukaId(index, e)));
  }
  return result.sort();
}
