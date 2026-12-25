// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The view of a run: the marking per instance address, atomic events and
// sub-processes apart, the executable events, the variables per instance, and
// whether the run accepts and whether it has ended.

import { ownRecord } from "./guards";
import { accepting, eventAddress, subIncluded, subOpen } from "./runInstances";
import { kumbukaId } from "./runIndex";
import { executableAddresses } from "./runEnabled";
import { variable } from "./runVariables";
import type { KumbukaRun, MarkingEntry, RunValue, RunView } from "./runTypes";

export function view(run: KumbukaRun): RunView {
  const { index, state } = run;
  const events: Array<[string, MarkingEntry]> = [];
  const subProcesses: Array<[string, MarkingEntry]> = [];
  const instances: Array<[string, { excluded: boolean; accepting: boolean }]> = [];
  const variables: Array<[string, { [name: string]: RunValue | null }]> = [];
  for (const i of state.instances.values()) {
    for (const e of index.events.get(i.sub)!)
      events.push([
        eventAddress(i.key, kumbukaId(index, e)),
        { executed: i.executed.has(e), included: i.included.has(e), pending: i.pending.has(e) },
      ]);
    for (const s of index.subProcesses.get(i.sub)!)
      subProcesses.push([
        eventAddress(i.key, kumbukaId(index, s)),
        { executed: i.subExecuted.has(s), included: subIncluded(index, s), pending: subOpen(index, state, i, s) },
      ]);
    instances.push([i.key, { excluded: i.excluded, accepting: accepting(index, state, i) }]);
    variables.push([i.key, ownRecord([...i.values].map(([id, value]): [string, RunValue | null] => [variable(index, id).name, value]))]);
  }
  return {
    events: ownRecord(events),
    subProcesses: ownRecord(subProcesses),
    instances: ownRecord(instances),
    executable: executableAddresses(index, state),
    variables: ownRecord(variables),
    accepting: accepting(index, state, state.instances.get("")!),
    ended: state.ended,
  };
}
