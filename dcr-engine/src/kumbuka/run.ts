// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A run of an imported Kumbuka model in the profile `graph` (build concept 5,
// `startGraph`): start, act, view. There is no fixpoint, no task, no clock and
// no check of the actor; the imported graph is only read, so any number of
// runs over one graph do not disturb each other. Facts:
// docs/facts/execution.md.

import { buildIndex } from "./runIndex";
import { markExecutedSubProcesses, newInstance, runEnded } from "./runInstances";
import { checkStart, startValue, startVariable } from "./runStartCheck";
import type { KumbukaGraph } from "./types";
import type { RunValues, StartResult } from "./runTypes";
import type { RunState } from "./runInstances";

export { act as actKumbukaRun } from "./runExecute";
export { view as viewKumbukaRun } from "./runView";

// Starts a run in the initial marking of the main graph, with start values for
// declared variables of the main graph that are no system variables, by k:name.
export function startKumbukaRun(graph: KumbukaGraph, startValues?: RunValues): StartResult {
  const index = buildIndex(graph);
  const findings = checkStart(index, startValues);
  if (findings.length) return { ok: false, findings };
  const state: RunState = { instances: new Map(), ended: false };
  const root = newInstance(index, state, null, null);
  for (const name of Object.keys(startValues ?? {})) root.values.set(startVariable(index, name)!, startValue(startValues, name));
  markExecutedSubProcesses(index, state);
  state.ended = runEnded(index, state);
  return { ok: true, run: { index, state } };
}
