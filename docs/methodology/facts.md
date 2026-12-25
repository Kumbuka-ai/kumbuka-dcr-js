<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Methodology: extensions, deviations and abstractions

This file records every extension of DCR graphs the fork carries, every named
deviation from upstream dcr-js or from the published DCR semantics, and every
abstraction the validator makes, each with the published source it builds on
or departs from (paper, section, definition) and the place in the code and the
test that implements it.

An entry has these fields:

- **Kind** - extension, deviation or abstraction.
- **Statement** - what the fork does differently from, or on top of, the source.
- **Published source** - the publication and the section or definition it
  builds on or departs from.
- **Source** - file and test in this repository.
- **Commit** - the full commit hash at which the entry was written.

## Entries

### E1.1 Relations with a sub-process as source

- **Kind:** extension, and a deviation from the upstream import.
- **Statement:** In a Kumbuka model a relation of any type may have a sub-process
  as its source; the fork imports it and holds it in the graph like a relation
  from an event (the sub-process is an event of `DCRGraphS`, as upstream holds
  it). The upstream portal converter refuses such a relation
  (`TypeError ... reading 'sourceId'` for the fixture of the test). A run of the
  fork (stage V2) gives a condition and a milestone from a sub-process the
  meaning of M 4.4: the sub-process counts as executed once one of its instances
  accepts, and as pending while an instance that is not excluded does not
  accept (E3.1, `docs/facts/execution.md` X4, X6). M gives a sub-process as the
  source of a response, include, exclude or spawn no meaning; the import takes
  such a relation, the start of a run refuses it (`start-subprocess-source`,
  `docs/facts/execution.md` X13).
- **Published source:** Hildebrandt, Mukkamala, Slaats: Nested Dynamic Condition
  Response Graphs, FSEN 2011, LNCS 7141 (nesting: a relation to or from a nest
  stands for the relations to or from its members, and the milestone relation);
  Debois, Hildebrandt, Slaats: Hierarchical Declarative Modelling with Refinement
  and Sub-processes, BPM 2014, LNCS 8659 (sub-processes spawned with their own
  marking). The meaning of a sub-process as the source of a relation is the model
  concept's (M 4.4), built on these.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `place`; test
  `dcr-engine/test/kumbuka/import-graph.test.ts`, "imports a relation whose source
  is a sub-process" (red on the upstream path, see `docs/facts/import.md`); for
  the run `dcr-engine/src/kumbuka/runEnabled.ts`, `sourceState`, and
  `runInstances.ts`, `subOpen`, `markExecutedSubProcesses`; tests
  `dcr-engine/test/kumbuka/run-instances.test.ts`, `run-loop.test.ts`,
  `run-start.test.ts`.
- **Commit:** `8c006e06f32060b95a133afc467a01cb0f8fd923`; the meaning in a run
  `dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`.

### E1.2 Variables with finite domains and their writing events

- **Kind:** extension.
- **Statement:** A Kumbuka model declares its data as variables with a finite
  domain (`bool`, `enum` with keys, `int` with bounds) and the events that write
  them; the fork holds them in the graph (`docs/facts/variables.md`). This departs
  from the data of portal DCR graphs and of upstream dcr-js, where the value is
  the value of an event (`eventData`): an event of the catalogue may write several
  variables (FORMAT choice F15). Guards over these variables: E1.5.
- **Published source:** Slaats: Flexible Process Notations for Cross-organizational
  Case Management Systems, PhD thesis, IT University of Copenhagen, 2015 (DCR
  graphs with data: guarded relations over data values); the model concept names it
  "DCR with data (Slaats 2015)".
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel`, `place`; test
  `dcr-engine/test/kumbuka/variables.test.ts`.
- **Commit:** `8c006e06f32060b95a133afc467a01cb0f8fd923`.

### E1.3 A call as a spawned section holding the graph of the called model

- **Kind:** extension (import only).
- **Statement:** A call is an event `b` that spawns the sub-process `b/section`; in
  the model document the section has no graph of its own, and the fork puts the
  graph of the called model, embedded in the same document, in its place, with its
  identifiers prefixed, transitively. The import holds the spawn relation
  (`kumbuka.spawnsTo`) and the placed graph; a run spawns the section as an
  instance (at most one per enclosing instance) and lets a business error leave
  it through the error event at the call (`docs/facts/execution.md` X8, X14).
- **Published source:** Debois, Hildebrandt, Slaats: Hierarchical Declarative
  Modelling with Refinement and Sub-processes, BPM 2014, LNCS 8659 (spawn of a
  sub-process instance by an event); FORMAT 10a of the Kumbuka specification for
  the call as a reference with the called model embedded.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `place`; test
  `dcr-engine/test/kumbuka/calls.test.ts`; for the run
  `dcr-engine/test/kumbuka/run-call.test.ts`.
- **Commit:** `8c006e06f32060b95a133afc467a01cb0f8fd923`; the run `dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`.

### E1.4 Guards outside the engine of dcr-js

- **Kind:** deviation from upstream (the place of the evaluation).
- **Statement:** In a Kumbuka model the guard of a relation is kept as the text of
  its portal expression at the declared relation and, since stage V1.2, parsed
  and checked (E1.5). The engine of dcr-js still sees the relation unguarded
  (`guardMap` unset); the guards act in a run of the fork (stage V2, E3.2), which
  replaces the engine of dcr-js for a Kumbuka model. Until stage V2 this was a
  temporary abstraction: the guards had no effect on any relation. A graph
  without the root declaration keeps the upstream behaviour, which drops guards;
  the import warns and names them.
- **Published source:** Slaats 2015 as in E1.2 (guarded relations).
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel`; test
  `dcr-engine/test/kumbuka/import-graph.test.ts`, "keeps the guard text ...";
  `dcr-engine/test/kumbuka/mode.test.ts`; the run: E3.2.
- **Commit:** `8c006e06f32060b95a133afc467a01cb0f8fd923`; rewritten at `dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`.

### E1.5 Guards over declared variables with finite domains

- **Kind:** extension, and a restriction of the guards of DCR graphs with data.
- **Statement:** A guard of a Kumbuka model is a boolean expression in a fixed
  subset (FORMAT 10b, M 4.3): the constants `true` and `false`, declared
  variables (E1.2), integer literals, the comparisons `=`, `!=`, `<`, `<=`, `>`,
  `>=` of integer sums with `+` and `-`, and `&&`, `||`, `!`. A `bool` variable
  stands alone, an `int` variable only in a comparison, an `enum` variable only in
  a comparison, alone, against integer literals (its value is the ordinal of its
  key). A guard reads only the variables of its own graph and of the graphs
  enclosing it in the same model. Outside this subset a guard refuses the model;
  inside it the fork evaluates it exactly over an assignment of its variables and
  reports, instead of evaluating, a variable without a value. This restricts the
  data of DCR graphs with data, where a guard is an expression over the values of
  events in an expression language of the tool, to a subset whose state space is
  finite and whose meaning is the same in every reader; a run of the fork gives
  it the published guarded relation, a relation that is active only while its
  guard holds (E3.2), with the undecided guard of E3.3.
- **Published source:** Slaats: Flexible Process Notations for Cross-organizational
  Case Management Systems, PhD thesis, IT University of Copenhagen, 2015 (DCR
  graphs with data: relations guarded by expressions over data values); the model
  concept names it "DCR with data (Slaats 2015)" and fixes the subset (M 4.3).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `parseKumbukaGuard`,
  `evaluateKumbukaGuard`; `dcr-engine/src/kumbuka/model.ts`, `checkGuards`;
  tests `dcr-engine/test/kumbuka/guards-import.test.ts`,
  `dcr-engine/test/kumbuka/guards-evaluate.test.ts`; facts
  `docs/facts/guards.md`.
- **Commit:** `827298bcaf620f20fa97ed3fbd18fd1c23a3f400`; the reference to the run
  `dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`.

### E3.1 Instances of sub-processes up to a declared maximum

- **Kind:** extension, and a restriction of spawning in DCR.
- **Statement:** A run of the fork spawns instances of a sub-process: each spawn
  relation of an executed event adds an instance in the initial marking of the
  sub-process, with a marking and variables of its own, addressed by the path of
  instances and its ordinal. Relations act inside the instance of their source
  unless their target stands in an enclosing graph. A sub-process counts as
  executed once one of its instances accepts and as pending while one that is
  not excluded does not accept; excluding it excludes every instance with
  everything nested in it, and it can be spawned again. Unlike DCR with spawning,
  where the number of instances is unbounded, a sub-process with `k:max` has at
  most that many instances per enclosing instance, and an event whose spawns in
  one act, counted together, would go beyond it is not executable (M 14.1: every
  repetition is bounded); the counters
  of a repeated sub-process, `started` (post) and `completed` (gap), are written
  by the events of the template and held by the instance in which the block
  stands (M 4.4, "Counting instances").
- **Published source:** Debois, Hildebrandt, Slaats: Hierarchical Declarative
  Modelling with Refinement and Sub-processes, BPM 2014, LNCS 8659 (sub-processes
  spawned by an event, each instance with its own marking); the model concept
  cites the family as "DCR* (Debois, Hildebrandt, Slaats 2014, 2015)" (M 2; the
  publication of 2015 is not named here beyond that citation) and fixes the
  maximum, the addresses and the counters (M 4.3, 4.4, 14.1).
- **Source:** `dcr-engine/src/kumbuka/runInstances.ts`, `runEnabled.ts`,
  `runExecute.ts`, `runIndex.ts`; tests `dcr-engine/test/kumbuka/run-loop.test.ts`,
  `run-instances.test.ts`, `run-quorum.test.ts`, `run-bound.test.ts`; facts
  `docs/facts/execution.md` X2, X6 to X10.
- **Commit:** `dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`; the count over all spawns of an act
  `a59c91f2047ebaa3946ab086d0b9823ecaebdafc`.

### E3.2 Guarded relations in a run

- **Kind:** extension.
- **Statement:** In a run of the fork every relation of a Kumbuka model may carry
  a guard of the subset of E1.5: a condition or milestone counts for the
  executability of its target while its guard holds or is undecided (E3.3), not
  while it is false, and an exclude,
  include, response or spawn of an executed event is applied only where its guard
  holds over the values the event has just written (data before relations, M
  5.4). The relations are applied in the order excludes, includes, responses,
  spawns.
- **Published source:** Slaats: Flexible Process Notations for Cross-organizational
  Case Management Systems, PhD thesis, IT University of Copenhagen, 2015 (DCR
  graphs with data: relations guarded by expressions over data values); the model
  concept names it "DCR with data (Slaats 2015)" (M 2, 4.3, 5.4).
- **Source:** `dcr-engine/src/kumbuka/runEnabled.ts`, `guardValue`, `held`;
  `runExecute.ts`, `executeEvent`; tests
  `dcr-engine/test/kumbuka/run-relations.test.ts`; facts
  `docs/facts/execution.md` X4, X5.
- **Commit:** `dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`.

### E3.3 The undecided guard

- **Kind:** deviation (named in M 14.1).
- **Statement:** A guard that reads a variable without a value is undecided,
  unless its result is fixed without that variable (`false && x`, `true || x`):
  there is no default and no silent two-valued reading. An undecided guard on a
  condition keeps its target from being executable, and so does one on a
  milestone (decision of the order: `pre` is the pair of both); an undecided
  guard on an exclude, include, response or spawn halts the event before it is
  executed: the act is refused with `not_executable`, nothing is written, and the
  gap is named. DCR with data evaluates a guard to true or false only.
- **Published source:** Slaats 2015 as in E3.2, from which it departs; the model
  concept, M 5.5 and 14.1 ("A guard that reads a gap is undecided ..."), and the
  engine concept 10.3 (O7.9).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `evaluateKumbukaGuardOverGaps`;
  `runEnabled.ts`, `held`; `runExecute.ts`, `executeEvent`; tests
  `dcr-engine/test/kumbuka/run-guards.test.ts`, `run-relations.test.ts`; facts
  `docs/facts/guards.md` G-F13, `docs/facts/execution.md` X12.
- **Commit:** `dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`.

### E4.1 Rules of the model that are no rules of DCR

- **Kind:** extension (rules of well-formedness on top of DCR graphs).
- **Statement:** The fork checks rules of an imported Kumbuka model that DCR
  graphs do not have (`docs/facts/rules.md`): R9, no relation between a
  sub-process and an element in it except an exclude from inside onto it,
  which M 11.3 names as the first of the two rules under which a search with
  zero, one and two instances of a distribution stands for every number of
  instances (the search is stage V4); R11, for a block whose counter a guard
  reads, the counters `started` and `completed` of the repeated sub-process
  written by `<b>/spawn` and `<S>/end` alone, part of the form M 4.4 gives the
  counting of instances (what R11 does not check: `docs/facts/rules.md` R-F8);
  the handling of a business error by an error tab, a catcher or its error at
  the call, and the error event in the region of its step (M 8.2, C 12); and no
  platform events in an imported graph, which M 7.1 names as the ground of the
  termination of the fixpoint in a graph without templates (M 4.7). The check
  stands beside the import and the run and refuses nothing there (reading n of
  the order of stage V3).
- **Published source:** Debois, Hildebrandt, Slaats: Hierarchical Declarative
  Modelling with Refinement and Sub-processes, BPM 2014, LNCS 8659 (sub-processes
  spawned by an event, each instance with its own marking), on which R9 and R11
  build; Slaats 2015 as in E3.2 (data written by events), on which the counters
  build; Hildebrandt, Mukkamala, Slaats, FSEN 2011, as in E1.1 (nests resolved
  onto their members), by which the rules read relations. The rules themselves
  are those of the model concept (M 4.4, 4.7, 7.1, 8.2, 11.3) and the catalogue
  (C 0 R9, R11; C 8, C 12); FORMAT 16.1 T6.
- **Source:** `dcr-engine/src/kumbuka/rules.ts`, `checkRules`;
  `errorEvent.ts`, `errorName`; tests `dcr-engine/test/kumbuka/rules-r9.test.ts`,
  `rules-r11.test.ts`, `rules-imported.test.ts`, `rules-errors.test.ts`,
  `rules-check.test.ts`.
- **Commit:** `142ce0ab25dce80aab915b34d1675c317b2a2f37`.

### E5.1 The abstractions of the search and what they mean for a verdict

- **Kind:** abstraction.
- **Statement:** The search (`docs/facts/search.md`) explores the reachable
  markings of the runs of the fork (DCR graphs with nesting, spawned
  sub-processes and data) with these abstractions: of the executable events only
  those someone may perform happen (a platform event and an error event of a
  reserved code when pending; an activity when pending or not yet executed; the
  error event of another code of an activity while that activity may be
  performed, and that of a call only in the act on the error in the section; a
  clock, external, control or call event, an event without a class, and an
  unchecked error event, while executable), in any order and at any time, so
  that times, the fixpoint of the platform events, admission and scheduling are
  absent; a value an act writes and a start value are a free choice within the
  domain of the variable; a distribution is explored with zero, one and two
  instances, and every counter of a distribution read outside the next-element
  guard is a free choice within its domain; a sub-process without `k:max`
  outside a distribution is unfolded up to an instance limit, and the states up
  to a state limit. An unchecked error event is one of class `error` whose code
  is not reserved and whose step the search cannot check: the `k:id` has none of
  the forms `errorName` reads; or the step `<s>` of `<s>/err/<c>` stands in no
  event of its graph; or that event is a sub-process; or it is neither a call
  nor an `activity` (`docs/facts/search.md` S7). The search lets it happen while
  it is executable, although in the system only the act on its step delivers it
  (M 5.3, row `error`; C 12).

  For a verdict this means, as M 11.3 states it under its two rules for
  distributions, where the search is complete:
  - What it reports as never happening does not happen in any run of the
    model: a dead event and an accepting marking reported unreachable, for every
    model. "No deadlock" holds this way only for a model without an unchecked
    error event: such an event counts as performable and can stand in the way of
    a deadlock the system has. A deadlock is a state in which the run has not
    ended and no address is performable (a state in which addresses are
    performable but every act is refused for an undecided guard is no deadlock
    and is reported apart, as `stuck`).
  - What it reports as reachable is reachable for some choice of times, inputs
    and values within their domains, except where its witness trace rests on an
    act on an unchecked error event (that event itself, everything after it,
    and an accepting marking reached through it), and except where the trace
    rests on a free reading of a distribution (after the collector), where it
    may report as reachable what no real list produces; such a trace carries the
    assumptions it rests on.

  The reduction of an `int` domain to representatives is exact for the answers
  where every comparison reads the variable alone, or the domain has at most 64
  values; otherwise the search reports the limit `values`
  (`docs/facts/search.md` S5). Two further departures from what a model check
  of the whole state space would give: the search holds at most two instances
  of a distribution, which M 11.3 grounds in rule R9 and the free readings, and
  reports the limit `instances` where a third would arise; and one free value of
  a counter serves every instance that reads it in a state, which the search
  reports as the limit `free-reading` where a condition or milestone into an
  event of a sub-process reads such a value beside another variable
  (`docs/facts/search.md` S4). Where a limit is reached, nothing is claimed
  dead, unreachable or free of deadlock.
- **Published source:** Hildebrandt, Mukkamala: Declarative Event-Based Workflow
  as Distributed Dynamic Condition Response Graphs, PLACES 2010, EPTCS 69
  (markings, enabledness and acceptance of DCR graphs, the ground of the
  reachable markings); Hildebrandt, Mukkamala, Slaats, FSEN 2011, as in E1.1
  (nests); Debois, Hildebrandt, Slaats, BPM 2014, as in E1.1 (spawned
  sub-processes, which make the state space unbounded without a maximum); Slaats
  2015 as in E1.2 (data, whose values the search chooses freely); the model
  concept M 11.1 and 11.3 for the abstractions themselves.
- **Source:** `dcr-engine/src/kumbuka/search.ts`, `searchModel.ts`,
  `searchPerformable.ts`, `searchWitness.ts`; tests
  `dcr-engine/test/kumbuka/search-answers.test.ts`, `search-classes.test.ts`,
  `search-errors.test.ts`,
  `search-distribution.test.ts`, `search-free-write.test.ts`,
  `search-spawn.test.ts`, `search-limits.test.ts`, `search-open-test.test.ts`.
- **Commit:** `7828971ca1657a8bbd61affaf15d7fd09366d614`.

### E6.1 The verdict: what a defect is, and what stays unproven

- **Kind:** abstraction (a judgement over the answers of E5.1).
- **Statement:** The verdict over a model file (`docs/facts/verdict.md`) is
  `defect`, `unproven` or `valid`. A defect is a fault the fork shows in the
  model itself or in the runs the search explores: the import or the start
  refuses it, a rule of E4.1 is broken, the search is
  complete and finds a call event or its return dead, or no accepting marking;
  or it finds a deadlock through a witness trace that rests on no assumption
  and on no act on an unchecked error event, and so replays in the fork. What
  the search does not prove stays unproven and is named with the answers it
  concerns, never counted as valid and never as a defect: a limit reached; a
  deadlock or an accepting marking whose trace rests on an assumption or on an
  unchecked error event (E5.1: such a trace may hold in the abstraction alone);
  "no deadlock" in a model with an unchecked error event; and every answer
  "never" in a document where rule R9 is broken and a distribution stands, as
  zero, one and two instances then no longer stand for every number. A dead
  event that is no call, and a state where every act is refused for an
  undecided guard, are answers, not defects (M 5.5). The verdict does not
  answer whether a run can still end from every state it reaches, only whether
  some run reaches an accepting marking.
- **Published source:** the model concept M 11.3 ("What it proves never happens
  does not happen in the system. What it proves reachable is reachable for some
  choice of times, inputs and values"; rules 1 and 2 of "Distributions"); the
  engine concept, requirement 7 "Verifiable structure"; FORMAT 16.1 T6; the
  build concept 8 (V4). DCR graphs as in E5.1 for deadlock and acceptance.
- **Source:** `dcr-engine/src/kumbuka/verdict.ts`, `deadCalls.ts`,
  `searchPerformable.ts` `uncheckedError`; tests
  `dcr-engine/test/kumbuka/verdict-defects.test.ts`,
  `verdict-unproven.test.ts`, `verdict-calls.test.ts`, `verdict-cli.test.ts`.
- **Commit:** `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a`.
