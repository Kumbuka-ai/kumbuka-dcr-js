// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// One act of a run (M 5.2 to 5.4, 5.6): the event executed in its instance,
// with the error at the call executed in the same act where an error leaves a
// section (M 5.2, C 8 "Errors"). The act works on a copy of the state and
// returns it only when it is accepted, so a refused act changes nothing.

import { errorName } from "./errorEvent";
import { ownValue } from "./guards";
import type { Instance, RunState } from "./runInstances";
import {
  cloneState,
  excludeInstance,
  instanceOf,
  markExecutedSubProcesses,
  newInstance,
  parseAddress,
  runEnded,
} from "./runInstances";
import type { RunIndex } from "./runIndex";
import { isSubProcess, kumbukaId } from "./runIndex";
import { executable, guardValue, spawnBeyondBound } from "./runEnabled";
import { raisedCounters, resolveValues, variable, withinDomain, writeValues } from "./runVariables";
import type { ActResult, KumbukaRun, RunAct, RunValue } from "./runTypes";

const ORDER = ["exclude", "include", "response", "spawn"] as const;

type Step = { ok: true } | { ok: false; message: string; gaps?: string[] };

// Executes an event in an instance of `state` (M 5.4): executed and not
// pending; the variables it writes; then its outgoing relations whose guards
// hold over the new values, excludes, includes, responses, spawns. A relation
// acts in the instance of the graph its target stands in, seen from the
// instance of the source.
function executeEvent(index: RunIndex, state: RunState, key: string, event: string, values: Map<string, RunValue>): Step {
  const instance = state.instances.get(key)!;
  const kid = kumbukaId(index, event);
  for (const c of raisedCounters(index, state, key, event, values))
    if (!withinDomain(index, c.id, c.value))
      return { ok: false, message: `not_executable: ${kid} would take ${variable(index, c.id).name} out of its domain` };
  instance.executed.add(event);
  instance.pending.delete(event);
  writeValues(index, state, key, event, values);

  const relations = index.effects.get(event) ?? [];
  const holding = [];
  for (const r of relations) {
    const decision = guardValue(index, state, key, r);
    if (decision.value === "undecided") {
      const gaps = decision.gaps.map((v) => variable(index, v).name);
      return { ok: false, message: `not_executable: the guard of ${r.declared} reads the gap ${gaps.join(", ")}`, gaps };
    }
    if (decision.value) holding.push(r);
  }
  const beyond = spawnBeyondBound(index, state, instance, holding.filter((r) => r.kind === "spawn"));
  if (beyond !== undefined) return { ok: false, message: `not_executable: ${kid} would spawn ${kumbukaId(index, beyond)} beyond its bound` };
  for (const kind of ORDER)
    for (const r of holding) {
      if (r.kind !== kind) continue;
      const target = instanceOf(state, key, index.container.get(r.target)!)!;
      if (kind === "exclude") {
        if (isSubProcess(index, r.target)) for (const child of target.children.get(r.target) ?? []) excludeInstance(state, child);
        else target.included.delete(r.target);
      } else if (kind === "include") target.included.add(r.target);
      else if (kind === "response") target.pending.add(r.target);
      else newInstance(index, state, r.target, target);
    }
  return { ok: true };
}

// Where an error event leaves the section of a call (M 5.2, C 8 "Errors", C 12
// "Reserved codes"): an event of class `error` in a called model, named
// `<s>/err/<c>` or `<b>/forced` (code `forced_exit`, errorEvent.ts), with no
// include (error tab) and no spawn (catcher) among its outgoing relations,
// whose call `b` has the event `<b>/err/<c>`. Returns that event in the
// instance the call stands in, or null.
export function leavesSection(index: RunIndex, state: RunState, key: string, event: string): { key: string; event: string } | null {
  const k = index.graph.kumbuka;
  const info = ownValue(k.events, event)!;
  const name = errorName(info.kumbukaId);
  if (info.model === "" || info.class !== "error" || name === null) return null;
  if ((index.effects.get(event) ?? []).some((r) => r.kind === "include" || r.kind === "spawn")) return null;
  const section = info.model.slice(0, -1);
  const call = ownValue(k.subProcesses, section)!.call!;
  const graph = index.container.get(call.event)!;
  const atCall = index.ids.get(graph)!.get(`${kumbukaId(index, call.event)}/err/${name.code}`);
  if (atCall === undefined || isSubProcess(index, atCall)) return null;
  const sectionInstance = instanceOf(state, key, section)!;
  return { key: sectionInstance.parent!, event: atCall };
}

export function act(run: KumbukaRun, request: RunAct): ActResult {
  const { index, state } = run;
  const address = parseAddress(index, (request as { event?: unknown } | null)?.event);
  if (!address.ok) return { result: "error", error: address.error, message: address.message, run };
  const values = resolveValues(index, address.event, request.values);
  if (!values.ok) return { result: "error", error: values.error, message: values.message, run };
  const refuse = (message: string, gaps?: string[]): ActResult => ({
    result: "refused",
    code: "not_executable",
    message,
    ...(gaps ? { gaps } : {}),
    run,
  });
  if (state.ended) return { result: "refused", code: "run_ended", message: "run_ended: the run has ended", run };
  const instance = state.instances.get(address.instance);
  if (instance === undefined) return refuse(`not_executable: the instance ${address.instance} does not exist`);

  // the event and, for an error that leaves a section, its error at the call,
  // stage by stage; every one of them executable in the current marking
  const chain: Array<{ key: string; event: string }> = [{ key: address.instance, event: address.event }];
  for (let next = leavesSection(index, state, address.instance, address.event); next; next = leavesSection(index, state, next.key, next.event))
    chain.push(next);
  for (const { key, event } of chain)
    if (!executable(index, state, state.instances.get(key) as Instance, event))
      return refuse(`not_executable: ${request.event}: ${kumbukaId(index, event)} is not executable`);

  const after = cloneState(state);
  for (const [n, { key, event }] of chain.entries()) {
    const step = executeEvent(index, after, key, event, n === 0 ? values.values : new Map());
    if (!step.ok) return refuse(step.message, step.gaps);
  }
  markExecutedSubProcesses(index, after);
  after.ended = runEnded(index, after);
  return { result: "accepted", run: { index, state: after } };
}
