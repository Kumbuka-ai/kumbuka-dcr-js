// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Replaying a witness trace of the search in the fork (order of stage V4,
// point 3), and the open test `+` with an empty trace answered by the search
// for a Kumbuka model (point 4, reading aa; fork specification 2). The open
// tests of upstream (`runTest`, `alignTrace`) are not touched. Facts:
// docs/facts/search.md S8, S9.

import { ownRecord, ownValue } from "./guards";
import { actKumbukaRun, startKumbukaRun, viewKumbukaRun } from "./run";
import { leavesSection } from "./runExecute";
import { parseAddress } from "./runInstances";
import type { KumbukaRun, RunAct, RunValue } from "./runTypes";
import type { KumbukaGraph } from "./types";
import { searchKumbukaModel } from "./search";
import { combinations, searchModel } from "./searchModel";
import { performableAddresses } from "./searchPerformable";
import type { OpenTestResult, ReplayResult, SearchOptions, Witness, WitnessClaim } from "./searchTypes";

const eventOf = (run: KumbukaRun, address: string) => {
  const parsed = parseAddress(run.index, address);
  return parsed.ok ? parsed.event : undefined;
};

// the events an act on `address` executes in `run`: its own, and each error at
// a call it executes with it where an error leaves a section (M 5.2)
function executedBy(run: KumbukaRun, address: string): string[] {
  const parsed = parseAddress(run.index, address);
  if (!parsed.ok) return [];
  const events = [parsed.event];
  for (let next = leavesSection(run.index, run.state, parsed.instance, parsed.event); next; next = leavesSection(run.index, run.state, next.key, next.event))
    events.push(next.event);
  return events;
}

// Plays the trace with startKumbukaRun and actKumbukaRun: every act must be
// accepted, and the state reached must be the one claimed, read through the
// performable addresses the search reads (searchPerformable.ts): a deadlock not
// ended with no performable address; accepting ended; an event with its last
// act on an address of the event, or executing the event with it where an
// error leaves a section, read in the state before that act (acted), or a
// performable address of it; stuck
// not ended, a performable address, and no act the search gives on one
// accepted. A trace with assumptions is not played.
export function replayWitness(graph: KumbukaGraph, witness: Witness, claim: WitnessClaim): ReplayResult {
  if (witness.assumptions.length > 0)
    return { replayed: false, reason: "assumptions", message: "the trace rests on free readings of a distribution and does not replay" };
  const start = startKumbukaRun(graph, witness.start);
  if (!start.ok) return { replayed: false, reason: "start-refused", message: start.findings.map((f) => f.message).join("; ") };
  let run = start.run;
  let before = run;
  for (const [at, act] of witness.acts.entries()) {
    const result = actKumbukaRun(run, act);
    if (result.result !== "accepted")
      return { replayed: false, reason: "act-not-accepted", at, message: `${act.event}: ${result.message}` };
    before = run;
    run = result.run;
  }
  const view = viewKumbukaRun(run);
  const performing = performableAddresses(run.index, run.state);
  const endState = (message: string): ReplayResult => ({ replayed: false, reason: "end-state", message });
  switch (claim.kind) {
    case "deadlock":
      return !view.ended && performing.length === 0 ? { replayed: true } : endState("the run reached is no deadlock");
    case "accepting":
      return view.ended ? { replayed: true } : endState("the run reached has not ended");
    case "event": {
      if (claim.acted) {
        const last = witness.acts[witness.acts.length - 1];
        return last !== undefined && executedBy(before, last.event).includes(claim.event)
          ? { replayed: true }
          : endState(`the last act does not execute ${claim.event}`);
      }
      return performing.some((a) => eventOf(run, a) === claim.event) ? { replayed: true } : endState(`${claim.event} is not performable`);
    }
    case "stuck": {
      if (view.ended || performing.length === 0) return endState("the run reached is not stuck");
      const model = searchModel(graph);
      for (const address of performing) {
        const event = eventOf(run, address)!;
        const writes = [...(ownValue(graph.kumbuka.writes, event) ?? [])].filter((v) => !run.index.counter.has(v));
        for (const values of combinations(writes, model.choices)) {
          const act: RunAct = { event: address };
          if (values.size) act.values = ownRecord([...values].map(([id, v]): [string, RunValue] => [ownValue(graph.kumbuka.variables, id)!.name, v]));
          if (actKumbukaRun(run, act).result === "accepted") return endState(`${address} is accepted`);
        }
      }
      return { replayed: true };
    }
  }
}

// The open test `+` with an empty trace of a Kumbuka model: passed exactly when
// an accepting marking is reachable, with the trace to it; undetermined where
// the search is not complete and has found none.
export function openTestEmptyPositive(graph: KumbukaGraph, options?: SearchOptions): OpenTestResult {
  const result = searchKumbukaModel(graph, options);
  if (!result.searched) return result;
  return {
    searched: true,
    passed: result.accepting.reachable,
    ...(result.accepting.witness ? { witness: result.accepting.witness } : {}),
    limits: result.limits,
  };
}
