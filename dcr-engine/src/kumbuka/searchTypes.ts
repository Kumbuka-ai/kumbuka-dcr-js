// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The types of the search over the runs of a Kumbuka model (M 11.1, 11.3; fork
// specification E5): options, witness traces, answers. Facts:
// docs/facts/search.md.

import type { KumbukaRun, RunAct, RunValue, RunValues, StartFinding } from "./runTypes";

export interface SearchOptions {
  // the most states the search holds; the default is DEFAULT_STATE_LIMIT
  stateLimit?: number;
  // the most instances per enclosing instance of a sub-process without k:max
  // outside a distribution (reading x); the default is DEFAULT_INSTANCE_LIMIT
  instanceLimit?: number;
  // called once for every state the search holds, in the order it finds them
  onState?: (run: KumbukaRun) => void;
}

// A limit the search reached: `states` the state limit, `instances` the
// instance limit of a sub-process without k:max outside a distribution, or a
// third instance of a distribution, `values` a domain too large to
// be run through whole where no representatives are shown to suffice,
// `free-reading` a free reading of a distribution counter in a condition or
// milestone the search cannot give one value per instance (search.md).
export type SearchLimit = "states" | "instances" | "values" | "free-reading";

// A value read freely from a distribution (reading w) that is not the value the
// run holds there: in the act `act` (an index into `acts`), or, with `act`
// equal to the number of acts, in the state the trace ends in.
export interface Assumption {
  act: number;
  // the k:name of the counter, the instance that holds it, the relation whose
  // guard reads it as declared, the value assumed and the value the run holds
  variable: string;
  instance: string;
  relation: string;
  value: RunValue;
  actual: RunValue | null;
}

// The start values and the acts from the start up to the state an answer is
// about. A trace without assumptions replays with startKumbukaRun and
// actKumbukaRun; one with assumptions is marked not replayable.
export interface Witness {
  start: RunValues;
  acts: RunAct[];
  assumptions: Assumption[];
  replayable: boolean;
}

export type Answer = true | false | "undetermined";

export interface EventAnswer {
  // the portal identifier, the prefix of its model ("" for the main model) and its k:id
  event: string;
  model: string;
  id: string;
  reachable: Answer;
  // where reachable: the trace to the first state in which an instance address
  // of the event is performable, with the first accepted act on it in that
  // state as its last act where one is accepted (`acted`); for an event an
  // accepted act executes with it where an error leaves a section, up to and
  // including that act (`acted`)
  witness?: Witness;
  acted?: boolean;
}

export interface SearchAnswers {
  complete: boolean;
  limits: SearchLimit[];
  states: number;
  // every state found in which the run has not ended and no address is
  // performable (searchPerformable.ts)
  deadlocks: Witness[];
  deadlockFree: Answer;
  events: EventAnswer[];
  // the portal identifiers of the events whose reachability is false; empty
  // where the search is not complete
  deadEvents: string[];
  accepting: { reachable: Answer; witness?: Witness };
  // states that are no deadlock, where addresses are performable but every act
  // the search gives them is refused (an undecided guard on an effect, M 5.5)
  stuck: Witness[];
}

export type SearchResult = ({ searched: true } & SearchAnswers) | { searched: false; findings: StartFinding[] };

// What a witness trace is claimed to reach.
export type WitnessClaim =
  | { kind: "deadlock" }
  | { kind: "accepting" }
  | { kind: "stuck" }
  | { kind: "event"; event: string; acted: boolean };

export type ReplayResult =
  | { replayed: true }
  | {
      replayed: false;
      reason: "assumptions" | "start-refused" | "act-not-accepted" | "end-state";
      // the index of the act that was not accepted
      at?: number;
      message: string;
    };

// The open test `+` with an empty trace (fork specification 2), answered by the search.
export type OpenTestResult =
  | { searched: false; findings: StartFinding[] }
  | { searched: true; passed: Answer; witness?: Witness; limits: SearchLimit[] };
