// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The addresses the search considers (reading y of the order of stage V4, as
// its commissioner corrected it): of the executable addresses of a run, those
// someone may perform (M 2 "Due", 5.3, 7.1, 7.2, 11.3). The run itself is not
// changed; this is the one place the search and the replay of its traces read.
// Facts: docs/facts/search.md S7.

import { errorName } from "./errorEvent";
import { ownValue } from "./guards";
import type { RunIndex } from "./runIndex";
import type { RunState } from "./runInstances";
import { parseAddress } from "./runInstances";
import { executableAddresses } from "./runEnabled";

// the codes whose error event the engine performs when it is due (M 5.3; C 12 "Reserved codes")
export const RESERVED_CODES: ReadonlySet<string> = new Set(["forced_exit", "deadline_expired"]);

// Whether an executable address may be performed: an event of class
// `platform`, and one of class `error` with a reserved code, only where it is
// pending in its instance (the engine performs it when due); an `activity`
// where it is pending (a task) or not yet executed in its instance (offered as
// optional), not where it is executed and not pending again; any other class,
// and an event without one, while it is executable.
export function performable(index: RunIndex, state: RunState, address: string): boolean {
  const parsed = parseAddress(index, address);
  if (!parsed.ok) throw new Error(`executable address ${address} does not resolve`);
  const info = ownValue(index.graph.kumbuka.events, parsed.event)!;
  const instance = state.instances.get(parsed.instance)!;
  const pending = instance.pending.has(parsed.event);
  const name = errorName(info.kumbukaId);
  if (info.class === "platform" || (info.class === "error" && name !== null && RESERVED_CODES.has(name.code))) return pending;
  if (info.class === "activity") return pending || !instance.executed.has(parsed.event);
  return true;
}

// the executable addresses that may be performed, sorted
export function performableAddresses(index: RunIndex, state: RunState): string[] {
  return executableAddresses(index, state).filter((address) => performable(index, state, address));
}
