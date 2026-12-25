// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The addresses the search considers (reading y of the order of stage V4, as
// its commissioner corrected it): of the executable addresses of a run, those
// someone may perform (M 2 "Due", 5.2, 5.3, 7.1, 7.2, 11.3; C 8 "Errors", C
// 12). The run itself is not changed; this is the one place the search and the
// replay of its traces read, and `uncheckedError` the one place that names
// the error events whose step the search cannot check.
// Facts: docs/facts/search.md S7.

import { errorName } from "./errorEvent";
import { ownValue } from "./guards";
import type { RunIndex } from "./runIndex";
import { isSubProcess } from "./runIndex";
import type { Instance, RunState } from "./runInstances";
import { parseAddress } from "./runInstances";
import { executable, executableAddresses } from "./runEnabled";

// the codes whose error event the engine performs when it is due (M 5.3; C 12 "Reserved codes")
export const RESERVED_CODES: ReadonlySet<string> = new Set(["forced_exit", "deadline_expired"]);

// an activity has a task where it is pending, and is offered where it is not
// yet executed in its instance (M 7.2)
const offered = (instance: Instance, event: string) => instance.pending.has(event) || !instance.executed.has(event);

// Whether an executable address may be performed (M 5.3, 7.1, 7.2, 11.3; C 8
// "Errors", C 12):
// - an event of class `platform`, and one of class `error` with a reserved
//   code, only where it is pending in its instance: the engine performs it
//   when due;
// - an `activity` where it is pending (a task) or not yet executed in its
//   instance (offered as optional), not where it is executed and not pending
//   again;
// - an event of class `error` with another code is delivered by the act on its
//   step, the event of k:id `<s>` of `<s>/err/<c>` in the same graph and so in
//   the same instance: where that step is a call, never as an act of its own
//   (it happens only in the act on the error in the section, M 5.2); where it
//   is an activity, only while the step may be performed itself; where there is
//   no such event, or it is of another class, while it is executable;
// - any other class, and an event without one, while it is executable.
export function performable(index: RunIndex, state: RunState, address: string): boolean {
  const parsed = parseAddress(index, address);
  if (!parsed.ok) throw new Error(`executable address ${address} does not resolve`);
  const info = ownValue(index.graph.kumbuka.events, parsed.event)!;
  const instance = state.instances.get(parsed.instance)!;
  const name = errorName(info.kumbukaId);
  if (info.class === "platform" || (info.class === "error" && name !== null && RESERVED_CODES.has(name.code)))
    return instance.pending.has(parsed.event);
  if (info.class === "activity") return offered(instance, parsed.event);
  const step = info.class === "error" ? deliveringStep(index, parsed.event) : undefined;
  if (step !== undefined) return !step.call && executable(index, state, instance, step.event) && offered(instance, step.event);
  return true;
}

// The step whose act delivers an error event of class `error` with a code that
// is not reserved: the event of k:id `<s>` of `<s>/err/<c>` in the same graph,
// where it is a call or an `activity`; undefined where there is no such step
// the search can check (no form errorName reads, no event `<s>` in the graph,
// a sub-process, or another class). Not for a reserved code.
function deliveringStep(index: RunIndex, event: string): { event: string; call: boolean } | undefined {
  const name = errorName(ownValue(index.graph.kumbuka.events, event)!.kumbukaId);
  if (name === null) return undefined;
  const step = index.ids.get(index.container.get(event)!)!.get(name.step);
  if (step === undefined || isSubProcess(index, step)) return undefined;
  if (index.graph.kumbuka.calls.some((c) => c.event === step)) return { event: step, call: true };
  if (ownValue(index.graph.kumbuka.events, step)!.class === "activity") return { event: step, call: false };
  return undefined;
}

// Whether an atomic event is an unchecked error event (docs/facts/search.md
// S7): of class `error`, its code not reserved, and no step deliveringStep can
// check. `performable` lets such an event happen while it is executable; the
// verdict reads this same function (verdict.ts).
export function uncheckedError(index: RunIndex, event: string): boolean {
  const info = ownValue(index.graph.kumbuka.events, event);
  if (info === undefined || info.class !== "error") return false;
  const name = errorName(info.kumbukaId);
  if (name !== null && RESERVED_CODES.has(name.code)) return false;
  return deliveringStep(index, event) === undefined;
}

// the executable addresses that may be performed, sorted
export function performableAddresses(index: RunIndex, state: RunState): string[] {
  return executableAddresses(index, state).filter((address) => performable(index, state, address));
}
