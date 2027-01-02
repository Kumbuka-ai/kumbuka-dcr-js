<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Search: the model checker as a library

Facts about the search over the runs of an imported Kumbuka model (stage V4,
first part; fork specification section 3, E5). Format: `docs/facts/README.md`.
**Commit** of every fact, unless the fact names its own: `7828971ca1657a8bbd61affaf15d7fd09366d614`.

"M" is the model concept `concept-process-model-on-hierarchical-dcr.md`, "C" the
catalogue of templates, "FORMAT" the format of the process model file, "the
fork specification" `concept-validator-fork-kumbuka-dcr-js.md`, all of the
specification at commit `27f049268be8e7ed3ae7c0257843bd09b930e6e6`, except where a
fact names another commit (S6, changed in the acceptance of stage V2 after the
corpus stage C2, against M, C and FORMAT at commit `6a845a8b2ed2fccdeead6558083c7fe3284304b2`); "the order"
is the build order of this stage, whose readings u to z and aa are decisions of
its commissioner (reading y in the wording of its correction, S7). Code under
`dcr-engine/src/kumbuka/` (`search.ts`, `searchModel.ts`, `searchPerformable.ts`,
`searchWitness.ts`, `searchTypes.ts`), tests under
`dcr-engine/test/kumbuka/` (`search-*.test.ts`, fixtures `search-*.xml`).

## S1 The states are the runs of the fork

- **Statement:** `searchKumbukaModel(graph, options?)` searches an imported
  Kumbuka graph breadth first. A state is the state of a run of the fork
  (`docs/facts/execution.md` X1); the steps from a state are the acts
  `actKumbukaRun` accepts on the performable addresses there (S7: those of the
  addresses `executableAddresses` gives that someone may perform), with the
  values of S3. The runs the search explores are therefore some of the runs of
  the fork, except where a counter of a distribution is read freely (S4): there
  the guard reads a shadow instead, and a trace that rests on such a reading
  carries its assumptions and is marked not replayable (S8). Executability, the effects of an act, the end of a run and the
  bounds of instances and counters are those of the run; the search evaluates
  no relation and no guard itself. It reads the run through
  `startKumbukaRun`, `actKumbukaRun`, `executableAddresses`, `parseAddress`,
  `holder`, `cloneState` and `leavesSection`; `leavesSection` of
  `runExecute.ts` was exported for it without a change of its body. Two states
  are one where every instance has the same marking, children and variables
  (`stateKey`), the shadows of S4 left out. A graph is searched as the import
  gives it, called models in their sections included.
- **Source:** `search.ts` `searchKumbukaModel`, `stateKey`; `searchPerformable.ts`
  `performableAddresses`. Tests: every test of
  `search-*.test.ts`; `search-answers.test.ts` "searches the section with the
  graph of the called model: its events reachable, the traces replay".
- **Spec:** M 11.1; the order, point 1 and reading u.

## S2 A graph the start refuses is not searched

- **Statement:** Where `startKumbukaRun` without start values refuses the graph,
  the result is `{ searched: false, findings }` with the findings of the start
  (`docs/facts/execution.md` X13); nothing is searched and nothing is thrown.
- **Source:** `search.ts` `searchKumbukaModel`. Test: `search-answers.test.ts`
  "is not searched and gives the findings of the start".
- **Spec:** the order, point 1.

## S3 The values of an act and the start values

- **Statement:** An act gives a value for every variable its event writes that
  the run does not count (`docs/facts/execution.md` X9), never a gap: a `bool`
  `false` and `true`, an `enum` each of its keys in the order of `k:values`, an
  `int` the values of S5, the `length` of a distribution those of S4. Every
  combination of them is one act. Start values: every declared variable of the
  main graph of the main model whose name is no system name and which no event
  writes gets each value of the same choice; every other variable starts as a
  gap, as the run starts it. Each combination of start values is an initial
  state.
- **Source:** `searchModel.ts` `searchModel` (`choices`, `inputs`),
  `combinations`; `search.ts`. Tests: `search-free-write.test.ts` "reports both
  deadlocks, through p.wahl = 1 and through p.wahl = 2, with traces that
  replay"; `search-answers.test.ts` "is not brought down by events and variables
  named constructor, toString or valueOf" (the start values `false` and `true`
  of the variable `toString`).
- **Spec:** M 4.3, 11.1, 11.3; FORMAT 5.3 (no default values); the order,
  reading v.

## S4 Distributions

- **Statement:** A distribution is a sub-process with
  `k:multiplicity="distribution"` and `k:over`; the ballots of a quorum carry the
  same multiplicity without `k:over` (FORMAT 5.1) and are no distribution here:
  they are unfolded up to `k:max` like every spawn and their counters read as
  they are. The block of a distribution is what stands before `/body` in its
  `k:id` (its whole `k:id` where it does not end in `/body`); its counters are
  `sys.<block>.started`, `completed` and `length` of the same model.
  - `length` is given by an act only as 0, 1 or 2, those within its domain.
  - The search holds at most two instances of a distribution per enclosing
    instance. With `length` at most 2, the next-element guard and `<block>/spawn`
    performed only when pending (S7), no third instance arises; where a state
    with a third is reached, something else drives the spawning and M 11.3 no
    longer grounds zero, one and two instances: the state is not explored and
    the result is incomplete with the limit `instances` (S10). The instance
    limit of S6 does not apply to a distribution.
  - The next-element guard, a guard of exactly the form
    `sys.<block>.started < sys.<block>.length` of one distribution, reads the
    counters as they are.
  - Every other guard that reads one of these counters reads, per declared
    relation and counter, a shadow variable with the domain of the counter
    instead. The shadows are variables of the main graph that no event writes;
    the search sets them before each act and in each state. A shadow of an
    effect of the event acted on, or of a condition or milestone into it, takes
    every value of S5 for that act; the shadows of all conditions and milestones
    take every combination of values when the search asks a state for its
    performable addresses and for a deadlock.
  - A reading whose value differs from the value the run holds there (in a
    condition or milestone before the act, in an effect after the act has
    written) is an assumption of the witness trace: act, `k:name` of the counter,
    the instance that holds it, the relation, the value assumed and the value
    held (S8).
  - One shadow serves every instance that reads it in a state. Where a guard of
    a condition or milestone into an event of a sub-process reads a shadow beside
    another variable, instances could need different values; the search then
    reports the limit `free-reading` (S10).
- **Source:** `searchModel.ts` `distributionCounters`, `isNextElement`,
  `searchModel` (`shadows`, `conditionShadows`, `eventShadows`),
  `DISTRIBUTION_LENGTHS`, `DISTRIBUTION_INSTANCES`; `search.ts` `withShadows`,
  `deviations`, `third`. Tests: `search-distribution.test.ts` "reaches the end
  with zero, one and two instances, never holds a third, and gives sys.v.length
  0, 1 and 2 only" (k:max 3, domain of `length` 0 to 3); "explores a
  distribution without k:max with zero, one and two instances, completely,
  whatever the instance limit"; "makes the result incomplete where something
  other than the next element spawns it"; "reports both
  deadlocks, w1 through sys.v.length = 3 and w2 through sys.v.length = 2, with
  the readings as assumptions"; "reads a counter in a condition and a milestone
  freely as well, before the opening has written it", "reports the limit
  free-reading where a condition into the body reads a counter beside another
  variable".
- **Spec:** M 11.1, 11.3 ("Distributions", rules 1 and 2); C 7, C 9, R9;
  FORMAT 5.1 (the table row `subProcess`); the order, reading w.

## S5 Representatives of an int domain

- **Statement:** An `int` variable is searched with representatives where every
  comparison that reads it reads it alone: both sides sums of the variable and
  integers, so that the comparison is `a*x op p`. Such a comparison changes its
  truth only at `x = p/a`; the representatives are the bounds of the domain and,
  for each such point, `floor(p/a) - 1` to `floor(p/a) + 2`, within the domain.
  Every maximal interval of the domain on which every such comparison is
  constant begins at a bound or next to such a point, so it holds a
  representative. A guard reads the variable only through these comparisons,
  and the run reads the value of a variable that is not counted only for a
  guard (`runVariables.ts` `assignment`; `raisedCounters` reads the counters and
  the `enum` `<k:id>.value` of a vote, `resolveValues` checks the domain), so
  every value of an interval gives the same acts, the same executability and the
  same end, and the answers of S7 are those of the whole domain. Values of one
  interval that the search does not take give states it does not hold; the number of states is smaller than with
  the whole domain. A variable no guard reads is searched with its two bounds.
  Where a comparison reads the variable beside another one, the whole domain up
  to 64 values (`FULL_DOMAIN_LIMIT`) is searched, and a larger one with the
  representatives and the limit `values` (S10).
- **Source:** `searchModel.ts` `intChoices`, `linear`, `FULL_DOMAIN_LIMIT`.
  Tests: `search-free-write.test.ts` "runs the domain 0 to 1000 through its
  representatives: the bounds and the integers next to 1 and 2";
  `search-limits.test.ts` "runs a domain of 1001 values read beside another
  variable through its representatives, incomplete with the limit values".
- **Spec:** the order, point 2.

## S6 Spawns and the instance limit

- **Statement:** A spawn acts as the run makes it act, so a sub-process with
  `k:max` is unfolded up to `k:max` (`docs/facts/execution.md` X8). A
  sub-process without `k:max` outside a distribution, a section included (a
  section has no bound of its own since the acceptance of stage V2 after C2,
  X8), is unfolded up to the instance limit per enclosing instance, by
  default 3
  (`DEFAULT_INSTANCE_LIMIT`, option `instanceLimit`); a state beyond it is not
  explored and the result is incomplete with the limit `instances`. A
  distribution is bounded by S4, not by this limit. The limit applies to a
  section where its instances arise; the search performs a call of class
  `platform` only while it is pending (S7), so an executed call that is not
  pending again spawns no further instance of its section in the search (at
  the corpus commit `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6` and again at
  `37ec9da96ed04312f0ee603e44372f4125410740` on the fork at `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`, `measure-search.ts` prints the same bytes with
  and without the bound of a section, `docs/facts/execution.md` X8).
- **Source:** `search.ts` `beyond`, `DEFAULT_INSTANCE_LIMIT`. Tests:
  `search-spawn.test.ts` "reports the deadlock of two instances of s with k:max
  2", "reports no deadlock with k:max 1"; `search-limits.test.ts` "ends for a
  sub-process without k:max, incomplete with the instance limit, z
  undetermined", "holds as many instances of it as the limit says, 3 by
  default"; `search-distribution.test.ts` "explores a distribution without
  k:max with zero, one and two instances, completely, whatever the instance
  limit".
- **Spec:** M 11.1; C R8; the order, reading x; for the section without a
  bound of its own, M 4.4, C 8 and FORMAT 5.1 at commit `6a845a8b2ed2fccdeead6558083c7fe3284304b2` and the order of
  the acceptance after C2, point 5 (`docs/facts/execution.md` X8); M 11.1 and
  C R8 as read at `27f049268be8e7ed3ae7c0257843bd09b930e6e6`.
- **Commit:** `e7eb4cd2ebba73c15fa2206d09ded9039c21a51b` (the section without a bound of its own, unfolded up to
  the instance limit); `c750da7f1cb6205a9d5fa34458876c202e9efe5c` (the sentences on how the limit meets a section
  and on the unchanged output of `measure-search.ts`); the code at
  `5cd0a8547712c3db868069bf6c135b624678c453`; `0f8ba39ae50e5a2c7a55dfd46fb9deddfb6e54c3` (the measurement again at
  `37ec9da96ed04312f0ee603e44372f4125410740`), measured on the fork at `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`; the rest of the fact as measured at
  `7828971ca1657a8bbd61affaf15d7fd09366d614`.

## S7 The performable addresses and the answers

- **Statement:** The search considers, of the executable addresses of a state,
  only the performable ones, decided by the `k:class` of the event in
  `searchPerformable.ts` `performable`:
  - `platform`: only where the event is pending in its instance (M 2: "Due
    means executable and pending"; M 5.3: the engine performs it when due; M
    7.1);
  - `error` with a reserved code, `forced_exit` or `deadline_expired` as
    `errorName` (`errorEvent.ts`) reads it from the `k:id` (`<b>/forced`,
    `<b>/err/deadline_expired`, and an error at a call `<b>/err/forced_exit`):
    likewise only where pending (M 5.3, 7.1: these count as platform events; C
    12 "Reserved codes");
  - `activity`: where pending (a task), or not yet executed in its instance
    (offered as optional); not where it is executed and not pending again (M
    7.2: "gets no task");
  - `error` with another code, of the form `<s>/err/<c>` (`errorName`):
    delivered by the act on its step (M 5.3, row `error`: "the
    act that delivers the declared business error of its step"; C 12: the
    error event is "performed only by the act that delivers the declared
    business error"). The step is the event of `k:id` `<s>` in the same graph
    (`index.ids` of the container), so in the same instance. Where the step is
    a call (an event a called model hangs on, `kumbuka.calls`): never as an act
    of its own; it happens only in the act on the error in the section that
    leaves it (M 5.2; C 8 "Errors": "one execution"). Where the step is an
    `activity`: only while the step may be performed itself, executable and
    pending or not yet executed (M 7.2);
  - an unchecked error event, of class `error` whose code is not reserved and
    whose step the search cannot check: the `k:id` has none of the forms
    `errorName` reads; or the step `<s>` stands in no event of its graph; or
    that event is a sub-process; or it is neither a call nor an `activity`:
    while executable, although in the system only the act on its step delivers
    it (M 5.3, row `error`; C 12). This is the safe side for an event reported
    dead and an accepting marking reported unreachable: the search explores
    more runs, never fewer. It is not for the other answers: such an event
    counts as performable and can stand in the way of a deadlock the system
    has, so "no deadlock" does not carry over to the system for a model with
    one; and an event or an accepting marking reported reachable through a
    trace that rests on an act on such an event (the event itself and
    everything after it) may be reachable in the abstraction alone;
  - every other class (`clock`, `external`, `control`, `call`) and an event
    without a class: while executable (M 5.3; M 11.3: clock and external events
    happen at any time while executable).

  This one set is used everywhere: the steps from a state (S1); a deadlock is a
  state found in which the run has not ended (`docs/facts/execution.md` X15)
  and no address is performable, and every one found is reported with its
  trace; an event of the model document (an atomic event, by its portal
  identifier, with the prefix of its model and its `k:id`) is reachable where an
  instance address of it is performable in a state found, or where an accepted
  act executes it with the event acted on because an error leaves a section
  (`leavesSection`, `docs/facts/execution.md` X14; the error at the call is
  reached with that act as the last of its trace), and dead where the search is
  complete and it is reachable in none; a state that is no deadlock,
  in which addresses are performable but every act the search gives on them is
  refused (an undecided guard on an effect, `docs/facts/execution.md` X12), is
  reported as `stuck` with its trace, and `deadlockFree` says nothing of such
  states. An accepting marking is reachable where a state found has ended. The
  run itself is
  unchanged: an address the search does not perform is still executable and
  accepted by `actKumbukaRun`. The search does not call `checkRules`: its rule
  findings stand beside the answers, and none of them suppresses the search.
- **Source:** `searchPerformable.ts` `performable`, `performableAddresses`,
  `RESERVED_CODES`, and `deliveringStep` and `uncheckedError`, into which the
  conditions on the step of an error event were drawn out of `performable`
  without a change of behaviour in the second part of stage V4 (commit
  `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a`; every test named here unchanged and green); the verdict reads
  `uncheckedError` (`docs/facts/verdict.md` V4); `search.ts` `searchKumbukaModel`; `searchTypes.ts`
  `SearchAnswers`. Tests: `search-classes.test.ts` (one test per class: a
  platform event not pending and pending, the two reserved codes, an error whose
  step stands in no event of its graph, an optional and an executed activity,
  clock, external, control, call and an event without a class; "is performed
  although no act of the system delivers it: reported reachable, accepting and
  free of deadlock" for an unchecked error event); `search-errors.test.ts` (the
  error at a call reached through the section, dead where the section handles
  it, a section that can never end; the error of an activity while the step is
  open, again once it is pending again; an error that leaves two sections);
  `search-distribution.test.ts` "reports the deadlock of a body that can never
  end, with a trace that replays", "reports no deadlock for the same graph whose
  body can end"; `search-answers.test.ts` "finds no deadlock in a, b with pre(a,
  b): a and b reachable, z dead, an accepting marking reachable", "finds the
  deadlock the condition b -> a adds, in the initial state: a and b dead, no
  accepting marking", "is no deadlock where an address is executable, and is
  reported as stuck".
- **Spec:** M 2, 5.2, 5.3, 5.5, 5.6, 7.1, 7.2, 11.1, 11.3; C 8 "Errors", C 12;
  the order, reading y
  as its commissioner corrected it, and reading n.

## S8 Witness traces and their replay

- **Statement:** A witness trace holds the start values and the acts (instance
  address and values, as `actKumbukaRun` takes them) from the start to the state
  an answer is about; for an event up to the first state in which it is
  performable (S7), with the first accepted act on it there as the last act
  where one is accepted (`acted`); for an event an accepted act executes with
  it where an error leaves a section, up to and including that act (`acted`). A trace whose path rests on a free reading of S4 holds
  the assumptions and is marked `replayable: false`; every other trace is
  marked `replayable: true`. `replayWitness(graph, witness, claim)` plays a
  trace with `startKumbukaRun` and `actKumbukaRun`: each act must be accepted,
  and the end state must be the one claimed, read through the performable
  addresses of S7 (a deadlock: not ended and no performable address; accepting:
  ended; an event: the last act on it, or the last act executing it with the
  event acted on where an error leaves a section, read in the state before
  that act (`leavesSection`), or a performable address of it; stuck:
  not ended, a performable address, and no act the search gives on one
  accepted). It does not play a trace with assumptions.
- **Source:** `search.ts` `witness`; `searchWitness.ts` `replayWitness`. Tests:
  `search-answers.test.ts` "checks the state the trace ends in, not only that
  every act is accepted"; `search-classes.test.ts` "the replay rejects a
  deadlock claimed where an address may still be performed, and takes it after
  the act"; `search-errors.test.ts` "the replay rejects the claim where the
  last act does not execute the error at the call", "the replay rejects the
  claim on the error at the outer call where the last act does not execute
  it"; every trace of every
  search test through `replaysAll` of `search-helpers.ts`.
- **Spec:** M 11.1, 11.3; the order, point 3.

## S9 The open test with an empty positive part

- **Statement:** `openTestEmptyPositive(graph, options?)` answers the open test
  `+` with an empty trace for a Kumbuka model by the search: passed exactly where
  an accepting marking is reachable, with the trace to it; failed where the
  search is complete and finds none; undetermined otherwise; not searched where
  the start refuses the graph. `runTest` (`src/tdm.ts`) and `alignTrace`
  (`src/align.ts`), whose search is bounded by the optimum it computes first so
  that the empty positive test always fails, are unchanged.
- **Source:** `searchWitness.ts` `openTestEmptyPositive`. Tests:
  `search-open-test.test.ts` "passes where an accepting marking is reachable,
  with a trace that replays", "fails where no accepting marking is reachable".
- **Spec:** the fork specification, section 2; the order, point 4 and reading aa.

## S10 Completeness and the limits

- **Statement:** The search holds at most the state limit of states, by default
  50000 (`DEFAULT_STATE_LIMIT`, option `stateLimit`); a new state beyond it is
  dropped, the states held are still expanded, and the result has the limit
  `states`. The other limits are `instances` (S6, and a third instance of a
  distribution, S4), `values` (S5) and
  `free-reading` (S4). `complete` is true exactly where no limit was reached.
  Where it is false, the deadlocks, the reachable events and an accepting
  marking that were found are reported with their traces; `deadlockFree`,
  `reachable` of an event not found and of an accepting marking not found are
  `"undetermined"`, and `deadEvents` is empty.
- **Source:** `search.ts` `admit`, `DEFAULT_STATE_LIMIT`; `searchTypes.ts`
  `SearchLimit`. Tests: `search-limits.test.ts` "keeps the deadlock found before
  the limit, and claims no dead event and no unreachable one", "gives an
  accepting marking it has not found as undetermined".
- **Spec:** M 11.3 ("What it proves never happens does not happen in the
  system"); the order, reading z.

## S11 A fixed order and shortest traces

- **Statement:** The initial states are taken in the order of the declared
  input variables and of their values; a state is expanded in the order the
  breadth-first search found it; its acts in the order of the sorted performable
  addresses, then of the values of the shadows, then of the values of the act.
  A state is taken from the first state that reaches it, and of the acts from
  there that reach it, from the one with the fewest assumptions, the first of
  those. So the same graph gives the same result and the same traces, and the
  trace to a state has the fewest acts any path to it has. Names from the
  document are looked up only in `Map`s and through own properties (`docs/facts/import.md` I13).
- **Source:** `search.ts` `searchKumbukaModel`, `byDeviations`. Tests:
  `search-answers.test.ts` "gives the same result and the same witness traces
  for the same model searched twice", "is not brought down by events and
  variables named constructor, toString or valueOf".
- **Spec:** the order, point 2.

## S12 The measurement over the measurement graphs

- **Statement:** `yarn measure-search <spec checkout>` (from `dcr-engine/`)
  imports every `*.xml` that is no `*.canonical.xml` of
  `design/process-corpus/v2/measurement/`, searches it with the default limits
  and prints one row per file, then the sums. The script is not part of CI and
  not a test. Measured at the specification commit
  `37ec9da96ed04312f0ee603e44372f4125410740`, with `G2.xml` written by
  `make_measurement.py --out` into the working copy (it is not checked in):
  12 files, every one searched, 10 complete; exit 0.
  - `G0.xml`: complete, 3 states, no deadlock, no dead event, accepting
    reachable;
  - `G0-dead.xml`: complete, 3 states, no deadlock, the dead event `z`,
    accepting reachable;
  - `G0-deadlock.xml`: complete, 1 state, 1 deadlock (in the initial state),
    the dead events `a` and `b`, no accepting marking;
  - `G1.xml`: complete, 378 states, no deadlock, no dead event, accepting
    reachable; `G1-nosubsource.xml`: complete, 11392 states, the same answers;
  - `G1-dead.xml`: complete, 378 states, no deadlock, the dead event `z`,
    accepting reachable;
  - `G1-flat.xml`: complete, 182 states, no deadlock, accepting reachable, the
    dead events `c/forced/done`, `c/spawn`, `l/forced/done`, `l/spawn` (in the
    flat graphs the counter never rises and `<blk>/spawn` has no relation,
    README of the corpus, rule L8); `G1-dead-flat.xml`: the same with `z` dead
    as well;
  - `G1-deadlock.xml`: complete, 8 states, 2 deadlocks, no accepting marking,
    16 dead events among them `l/start`; `G1-deadlock-flat.xml`: complete, 96
    states, 6 deadlocks, no accepting marking, 10 dead events among them
    `l/start`;
  - `G2.xml` and `G2-flat.xml`: not complete (limit `states`, 50000 states), no
    deadlock found, no dead event, accepting undetermined.

  Against the README of the corpus: `G0-deadlock` has its deadlock; `G0-dead`,
  `G1-dead` and `G1-dead-flat` the dead event `z`; `G1-deadlock` and
  `G1-deadlock-flat` no accepting marking and `l/start` dead; `G0`, `G1`,
  `G1-nosubsource` and `G1-flat` no deadlock and an accepting marking reachable.
  `G1-deadlock` and `G1-deadlock-flat` have deadlocks as well (2 and 6): after
  `s1` and `s1/done` no address is performable, and the run has not ended.
  They are right: a deadlock is a run not ended in which nothing is
  performable (reading y as corrected, S7; M 2 "Due means executable and
  pending", M 7.2: an activity executed and not pending again does not count),
  as the commissioner of the acceptance decided; the README sentence that
  reads these graphs as no deadlock, since `s1` stays executable, is corrected
  by the specification apart from this change (`docs/facts/verdict.md` V12).
  Not as the README reads them: `G2` and `G2-flat` are not decided under the
  default limits (limit `states`; measured again with higher state limits,
  `docs/facts/verdict.md` V15).

  Stand of then, at the specification commit
  `27f049268be8e7ed3ae7c0257843bd09b930e6e6`: `G0*` as above; the 9 files
  `G1*` and `G2*` not searched, refused by the start with
  `start-system-variable` (`docs/facts/execution.md` X13).
- **Source:** `dcr-engine/scripts/measure-search.ts`, unchanged; the entry
  `measure-search` in `dcr-engine/package.json`. No test.
- **Spec:** the order of the acceptance of V4 against C2, point 3; README of the
  corpus, section "Measurement graphs in FORMAT v3";
  `design/process-corpus/measurement/validator-2026-12/README.md` (rows `G0`,
  `G0-deadlock`, `G0-dead`, `G1-deadlock`, `G1-dead`).
- **Commit:** `c7dfe6a2a62e93c1eb48a86d67c668181cd9d08a` (measured on the fork there; `measure-search.ts` and the search are unchanged since).

## S13 What the search does not do

- **Statement:** The search builds no verdict: it gives its answers and
  nothing else. The command line `kumbuka-dcr validate`, the JSON verdict and
  the refusal of dead calls (FORMAT 16.1 T6) are built on top of it in the
  second part of stage V4 (`docs/facts/verdict.md`); they read its answers and
  change nothing in it. The search does not read the `search` expectations of
  the corpus; `measure-verdict` compares the answers of the verdict with them
  (`docs/facts/verdict.md` V12; corrected at commit
  `e32b48f8ba894dc905cddd05372b0874500fd106`, before: "No measurement compares
  its answers with `search` expectations of the corpus"). The search
  knows no time, no clock
  and no concrete deadline, no admission and no scheduling: a clock or external
  event happens at any time while executable, a platform event whenever it is
  due, in any order with the other performable addresses, not in the fixpoint
  of M 7.1 (M 11.3).
- **Source:** the absence of these in `search.ts`, `searchModel.ts`,
  `searchPerformable.ts`, `searchWitness.ts`; `verdict.ts` calls
  `searchKumbukaModel` and reads its result, and passes it to `deadCalls.ts`,
  which reads it. No test. Corrected in stage V4,
  second part, at commit `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a` (before: "This stage builds no command line
  `kumbuka-dcr validate`, no JSON verdict, no refusal of dead calls ...").
- **Spec:** M 11.3; the order, section "Grenze".
