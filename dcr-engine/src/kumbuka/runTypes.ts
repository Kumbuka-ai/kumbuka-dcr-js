// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The types of a run of a Kumbuka model in the profile `graph` (build concept
// 5, `startGraph`): every event happens only as an act of the caller, with the
// values the act gives; refusals are `not_executable` and `run_ended` alone.

import type { RunIndex } from "./runIndex";
import type { RunState } from "./runInstances";

// a value as an act gives it and the view shows it: a bool a boolean, an int a
// number, an enum the key of its value (FORMAT 5.3)
export type RunValue = boolean | number | string;

export type RunValues = { [name: string]: RunValue };

// An act names one event by its instance address (M 4.4) and the values it
// gives: `x` for the variable `<k:id of the event>.x`, else the full k:name.
export interface RunAct {
  event: string;
  values?: RunValues;
}

export type RefusalCode = "not_executable" | "run_ended";

// A mistake of the caller, not a refusal: the run is unchanged.
export type CallerError =
  | "event-unknown"
  | "address-invalid"
  | "value-not-written"
  | "value-twice"
  | "value-counted"
  | "value-domain";

// What refuses a start, each with its own identifier (docs/facts/execution.md).
export type StartRule =
  | "start-subprocess-source"
  | "start-subprocess-target"
  | "start-spawn-target"
  | "start-condition-scope"
  | "start-effect-scope"
  | "start-system-variable"
  | "start-value-unknown"
  | "start-value-domain";

export interface StartFinding {
  rule: StartRule;
  message: string;
  // a relation finding: the relation as the model document declares it,
  // "<kind> <source> -> <target>", and the resolved ends it is about
  relation?: string;
  source?: string;
  target?: string;
  // a variable finding: the k:name, or the name the start values give
  variable?: string;
}

// A run is a value: an act returns a new run and never changes the one it is
// given, and no run changes the graph it was started from.
export interface KumbukaRun {
  readonly index: RunIndex;
  readonly state: RunState;
}

export type StartResult = { ok: true; run: KumbukaRun } | { ok: false; findings: StartFinding[] };

export type ActResult =
  | { result: "accepted"; run: KumbukaRun }
  // `gaps` names, by k:name, the variables an undecided guard read (M 5.5)
  | { result: "refused"; code: RefusalCode; message: string; gaps?: string[]; run: KumbukaRun }
  | { result: "error"; error: CallerError; message: string; run: KumbukaRun };

export interface MarkingEntry {
  executed: boolean;
  included: boolean;
  pending: boolean;
}

export interface RunView {
  // per instance address of an atomic event
  events: { [address: string]: MarkingEntry };
  // per instance address of a sub-process (the path of its enclosing instance
  // and its k:id); pending is derived from its instances
  subProcesses: { [address: string]: MarkingEntry };
  // per instance, by its address ("l/body[1]"); the main graph is ""
  instances: { [address: string]: { excluded: boolean; accepting: boolean } };
  // the instance addresses of the executable events, sorted
  executable: string[];
  // per instance, the variables it holds by k:name; a gap is null
  variables: { [instance: string]: { [name: string]: RunValue | null } };
  accepting: boolean;
  ended: boolean;
}
