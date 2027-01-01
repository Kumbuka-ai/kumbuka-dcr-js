<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Execution: runs, instances, counters, variables, gaps

Facts about how the fork executes an imported Kumbuka model (stage V2, part 1;
fork specification section 3, E3). Format: `docs/facts/README.md`. **Commit**
of every fact, unless the fact names its own: `df164c5395c5b9008d80413bf38b04d5e7c66822`.

"M" is the model concept `concept-process-model-on-hierarchical-dcr.md`, "C" the
catalogue of templates, "FORMAT" the format of the process model file, all of the
specification at commit `27f049268be8e7ed3ae7c0257843bd09b930e6e6`, except where
a fact names another commit: X8 and X11 were corrected in the acceptance of
stage V2 after the corpus stage C2 against M, C and FORMAT at commit
`6a845a8b2ed2fccdeead6558083c7fe3284304b2` and the corpus at commit `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`, and
measured again at the corpus commit `37ec9da96ed04312f0ee603e44372f4125410740`, and name
these commits. "The order" is the build
order of this stage. Code under `dcr-engine/src/kumbuka/`, tests
under `dcr-engine/test/kumbuka/`.

## X1 The run is a value, in the profile `graph`

- **Statement:** `startKumbukaRun(graph, startValues?)` starts a run of an imported
  Kumbuka graph and gives `{ ok: true, run }` or `{ ok: false, findings }` (X13);
  `actKumbukaRun(run, { event, values? })` executes one act and gives
  `accepted` with a new run, `refused` with a code, or `error` (a mistake of the
  caller, X3, X11), each with the run to go on with; `viewKumbukaRun(run)` reads
  the view (X16). The run is the profile `graph` of the build concept: every event,
  platform, clock and error events included, happens only as an act of the
  caller with the values the act gives; there is no fixpoint, no task, no clock
  and no check of the actor, and the only refusals are `not_executable` and
  `run_ended`. An act works on a copy of the state and returns it only when it
  is accepted: a refused act and an error return the run they were given, and
  the view of that run is unchanged; an accepted act leaves the run it was given
  unchanged as well. The imported graph is only read, so two runs over one graph
  do not disturb each other. `executeS`, `isEnabledS`, `isAcceptingS` and every
  other upstream function are not used; a graph without the root declaration
  runs in `src/executionEngine.ts` as before.
- **Source:** `run.ts` `startKumbukaRun`; `runExecute.ts` `act` (the copy by
  `cloneState`); `runView.ts` `view`; `runTypes.ts`; export in
  `dcr-engine/index.ts`. Tests: `run-values.test.ts` "a refused act leaves the
  whole view as it was and hands back the same run", "an accepted act leaves the
  run it was given as it was", "two runs over one graph do not disturb each
  other, and the graph is not changed"; the refusals of the run tests through
  `refused` of `run-helpers.ts`, which checks the run handed back and the view;
  `run-values.test.ts` checks one refusal by hand ("a refused act leaves the
  whole view as it was and hands back the same run") and another through the
  shared helper `refused` (line 86, in "two runs over one graph do not disturb
  each other, and the graph is not changed"). Corrected in stage V2, part 2, at
  commit `78b9d3077d8665aa717163d535b9e80d6cd2037c`: the sentence said the
  file had one refusal, checked by hand.
- **Spec:** build concept 5 (`startGraph`, "the run is a value held by the
  caller"); the order, point 1.

## X2 Instances and their addresses

- **Statement:** The main graph is the instance `""`. A spawn adds an instance of
  the sub-process in the instance of the graph the sub-process stands in, with
  the ordinal 1, 2, ... per sub-process and enclosing instance, in the order of
  the spawns; ordinals are never reused, also after an exclude. The address of an
  instance is the path of `<k:id of the sub-process>[<ordinal>]` from the main
  graph down, joined by `/`; the address of an event is the address of its
  instance, `/`, and its unabridged `k:id`: `sp[1]/sp/w`,
  `l/body[1]/k/body[2]/k/body/end`, `c/section[1]/d/section[1]/t`. The prefix the
  import gives the identifiers of a called model (`docs/facts/import.md` I10)
  does not appear in an address. An instance starts in the initial marking of
  its graph (the part of the imported marking that names the atomic events of
  that graph) and holds the variables whose home is its graph (X10).
- **Source:** `runInstances.ts` `newInstance`, `eventAddress`, `parseAddress`;
  `runIndex.ts` `buildIndex` (`ids`, `events`, `subProcesses`, `container`).
  Tests: `run-instances.test.ts` "numbers them from 1, addresses their events by
  the path of instances, and keeps marking and variables apart", "excludes every
  instance ... and lets it be spawned again" (`v/body[3]` after two);
  `run-loop.test.ts` (nested); `run-call.test.ts` (sections, two stages);
  `run-relations.test.ts` "unguarded: a new instance of the sub-process in its
  initial marking".
- **Spec:** M 4.4 ("Instance address"), FORMAT 5.4; the order, point 4.

## X3 Addresses the run does not take

- **Statement:** An address is read along the structure: each `<k:id>[<n>]` must
  name a sub-process of the graph reached, with `n` a decimal number from 1
  without leading zero (`[0]` and `[01]` are malformed), followed by `/`; the last part must be the `k:id` of an
  atomic event of the graph reached. A `k:id` that no atomic event or
  sub-process of the run carries gives the error `event-unknown`; a `k:id` that
  exists in another graph (the ordinal missing), an ordinal at an atomic event, a
  sub-process or an instance as the last part, and a bracket that is no ordinal
  give `address-invalid`. A well-formed address of an instance that does not
  exist is refused with `not_executable`. An act is judged in this order:
  address, values (X11), end of the run (`run_ended`), existence of the
  instance, executability. Names from the document are looked up only in `Map`s
  and through own properties (`docs/facts/import.md` I13).
- **Source:** `runInstances.ts` `parseAddress`; `runExecute.ts` `act`. Tests:
  `run-instances.test.ts` "answers an event the model does not know with
  event-unknown", "answers an address that does not resolve along the structure
  with address-invalid", "refuses a known event in an instance that does not
  exist with not_executable".
- **Spec:** the order, point 10.

## X4 Executability

- **Statement:** An atomic event is executable in an instance that is not
  excluded when it is included there; no condition into it counts whose source
  is included and not executed; no milestone into it counts whose source is
  included and pending; and the bounds of X8 and X9 hold. A condition or
  milestone with a guard counts where the guard is true and where it is
  undecided (X12), not where it is false. The source is looked up in the
  instance of its graph at or above the target's instance. A sub-process as
  source is included as the initial marking of its graph says, executed as X6
  says and pending while it is open (X6). The list of executable events is
  empty after the end of the run (X15).
- **Source:** `runEnabled.ts` `executable`, `held`, `sourceState`. Tests:
  `run-relations.test.ts` "condition (M 2)" and "milestone (M 2)" (four tests);
  `run-loop.test.ts` (the check held by the milestones from `l/spawn` and
  `l/body`); `run-instances.test.ts` "is pending while an instance does not
  accept ..." (`fertig` held by the milestone from `v/body`).
- **Spec:** M 2, 4.3, 4.4, 5.5; the order, point 2 (the milestone with an
  undecided guard holds like the condition: decision of the order).

## X5 Executing an event

- **Statement:** An accepted act sets its event executed and not pending; then
  writes the variables the event writes (X9, X11); then evaluates the guards of
  all its outgoing excludes, includes, responses and spawns over the values just
  written, and applies those whose guard is true in the order excludes,
  includes, responses, spawns. A relation from and to a nest is applied to its
  members as the import resolves them (`kumbuka.nests`), so an include acts event
  by event. A relation acts in the instance of the graph its target stands in,
  found at or above the instance of the source. An exclude whose target is a
  sub-process excludes its instances (X7); a response or include of an atomic
  event makes it pending or included.
- **Source:** `runExecute.ts` `executeEvent`, `ORDER`; `runIndex.ts`
  `buildIndex` (`effects`, nest resolution). Tests: `run-relations.test.ts`
  "sets the event executed and not pending, and writes its variable", "applies
  excludes before includes ...", "guarded by the value the event has just
  written ..." (two tests), "response, include, exclude"; "bounded
  executability (M 4.3, C 0 R13)" (the counter written before the relations).
- **Spec:** M 5.4; the order, point 3.

## X6 A sub-process in its graph; an accepting instance

- **Statement:** An instance accepts when no included atomic event in it is
  pending and no included sub-process of its graph is open. A sub-process is
  open in an instance while one of its instances there is not excluded and does
  not accept; without such an instance it is not pending. It counts as executed
  in that instance once one of its instances there accepts, and stays so: after
  every accepted act (and after the start) every instance that is not excluded
  and accepts marks its sub-process executed; an instance excluded before it
  accepted never does. A sub-process is included as its graph's initial marking
  says, and nothing changes that (X7; the start refuses an include of a
  sub-process, X13).
- **Source:** `runInstances.ts` `accepting`, `subOpen`, `subIncluded`,
  `markExecutedSubProcesses`. Tests: `run-instances.test.ts` "is pending while an
  instance does not accept and executed once one has accepted, and stays so",
  "does not make the sub-process executed through an instance excluded before it
  accepted"; `run-call.test.ts` "spawns the section ... and returns once it
  accepts".
- **Spec:** M 2, 4.4; the order, point 4.

## X7 Excluding a sub-process

- **Statement:** An exclude whose target is a sub-process excludes every one of
  its instances in the instance the relation acts in, the ended ones too, and
  with each everything nested in it: an excluded instance and every instance
  below it is marked excluded and none of its atomic events stays included. The
  sub-process itself stays included and can be spawned again within its bound
  (X8, which counts the excluded instances too); the next instance continues the
  ordinals.
- **Source:** `runExecute.ts` `executeEvent` (exclude of a sub-process);
  `runInstances.ts` `excludeInstance`. Tests: `run-instances.test.ts` "excludes
  every instance, the ended one and the nested one included, leaves the
  sub-process included, and lets it be spawned again"; `run-call.test.ts` (the
  section excluded by the error at the call).
- **Spec:** M 4.4; C 0 R6 ("with every instance"); the order, point 4 (decision
  of the commissioner).

## X8 The bound of instances

- **Statement:** A sub-process with `k:max` has at most that many instances per
  enclosing instance, counted over every instance spawned there, excluded ones
  included (so the bound is the highest ordinal). A section
  (`k:multiplicity="section"`) has no bound of its own, only its `k:max` where
  it carries one, like any sub-process: FORMAT 5.1 (row
  `subProcess`) makes `k:max` optional and gives `section` no bound, C 8 says
  only `b =>> b/section`, and M 4.4 makes every retry of a section a new
  instance of a sub-process; so a call stays executable after its execution
  (M 2), and an execution of it spawns one more instance of its section, within
  the `k:max` of the section where it carries one. Corrected
  in the acceptance of stage V2 after C2, at commit
  `5cd0a8547712c3db868069bf6c135b624678c453`: until then a section had the bound 1, which
  left the call out of the list of executable events once it had run, against
  the expected traces of the corpus cases of calls (corpus commit
  `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`). In the search a section without
  `k:max` is since unfolded up to the instance limit (`docs/facts/search.md`
  S6); the search performs an event of class `platform`, such as a call, only
  while it is pending (`searchPerformable.ts` `performable`, S7), and at that
  corpus commit `measure-search.ts` and `measure-verdict.ts` print the same
  bytes with and without the bound. Measured again at the corpus commit
  `37ec9da96ed04312f0ee603e44372f4125410740`, on the fork at `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`: both print the same bytes with and without the
  bound, and the same bytes as at `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`;
  the 9 cases of a call stay green (`docs/facts/cases.md` K10). The spawns of one event are
  counted together, per target sub-process and the instance they spawn into: an
  event is not executable where the existing instances there plus all of its
  spawns into that sub-process go beyond the bound, also where each spawn alone
  would stay within it (two spawn relations of the event onto one sub-process,
  for example one declared from the event and one from a nest holding it). A
  sub-process without `k:max` has no bound.
  `k:max` is read with `Number`; the fork does not check its form (FORMAT 14 and
  the kernel do), and a value that is no number admits no spawn.
  In the list of executable events a spawn counts for the bound exactly when it
  has no guard or its guard is decided true by the evaluation with three
  results over the values the event will write: the counters every execution
  raises with their new value; every other variable it writes, whose value the
  act gives (approve and refuse included), as a gap; anything else with its
  value now. An undecided guard does not count there: the act decides it, or
  refuses the event for its gap (X12). This judgement changes nothing in the
  run; conditions and milestones are read over the values now (X4). An act
  judges the bound again, before it applies any relation, for the spawns whose
  guard holds over the values it has written, and is refused with
  `not_executable` where they go beyond. Both use the one count
  `spawnBeyondBound`. The two part only one way: an event the list leaves out
  for the bound is refused by every act, but an event in the list can be refused
  by an act whose values turn an undecided spawn guard true beyond the bound.
- **Source:** `runIndex.ts` `buildIndex` (`max`); `runEnabled.ts`
  `spawnBeyondBound`, `executable`; `runVariables.ts` `assignmentBeforeAct`;
  `runExecute.ts` `executeEvent`. Tests: `run-bound.test.ts` "k:max 1, a spawn of s directly and one through the nest
  holding the event: not executable, the act refused, nothing changed", "k:max 2,
  the same two spawns: executable, the act spawns s[1] and s[2]", "k:max 1
  without any counter: one spawn of t executable, the second not", "a k:max that
  is no number bounds every spawn: b not executable";
  "two spawns of s under a.go and !a.go, k:max 1: in the list, go true and go
  false each accepted with exactly one instance", "one spawn of sp under x.go at
  its bound: in the list, go false accepted without a new instance, go true
  refused and nothing changed", "a spawn whose guard reads the counter the same
  event raises: the new value decides" (fixture `run-bound-guarded.xml`);
  `run-loop.test.ts` "is at its bound after three passes ..." (bound and counter
  domain together); `run-section-repeat.test.ts` "stays executable after its
  execution", "spawns a second instance of the section on its second
  execution, the first one kept" (no bound for a section).
- **Spec:** M 2, M 4.3 ("bounded by the maximum the template declares"), M 4.4,
  C 0 R8, C 8; FORMAT 5.1; the order, point 4; the order of the acceptance
  after C2, point 5 (answer of the commissioner to the section). M, C and
  FORMAT at commit `6a845a8b2ed2fccdeead6558083c7fe3284304b2` (M 4.3 and C 0 R8 were read for the earlier bound at
  `27f049268be8e7ed3ae7c0257843bd09b930e6e6`); the corpus at commit `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`,
  and at `37ec9da96ed04312f0ee603e44372f4125410740` for the measurement again.
- **Commit:** `0f8ba39ae50e5a2c7a55dfd46fb9deddfb6e54c3` (the measurement again at `37ec9da96ed04312f0ee603e44372f4125410740`), measured on the fork at
  `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`; `e7eb4cd2ebba73c15fa2206d09ded9039c21a51b` (the correction: a section without a bound of its own);
  `4fe52a469726c162bb175e8a065ccb91ccbd57c5` (the `k:max` of a section and the sentences on the search); the code at
  `5cd0a8547712c3db868069bf6c135b624678c453`; measured on the code and tests at `f8d9e73912bf4a68ac7c138b5775ff09c44b7212`.

## X9 Counters

- **Statement:** The system variables `sys.<block>.<name>` with `<name>` one of
  `started`, `completed`, `extensions`, `lapses`, `approve`, `refuse` are counted
  by the run: each starts at 0 in the instance that holds it (X10), and every
  execution of an event that writes it raises it by 1; `approve` and `refuse`
  only where the value of the act for `<k:id of the event>.value` is the key
  `approve` or `refuse` respectively (with no such value neither is raised). An
  event whose execution would take a counter out of its `int` domain is not
  executable. The list of executable events judges the counters raised whatever
  the act gives; `approve` and `refuse` depend on the act and are judged when it
  executes. An act that gives a value for a counted counter is a mistake of the
  caller (`value-counted`). `<block>` is what stands between `sys.` and the last
  dot.
- **Source:** `runIndex.ts` `COUNTERS`, `systemName`; `runVariables.ts`
  `raisedCounters`, `writeValues`; `runInstances.ts` `newInstance` (0 at the
  start). Tests: `run-loop.test.ts` "counts started and completed row by row as
  the table of M 4.4"; `run-quorum.test.ts` "approve, refuse, approve ...",
  "refuse, refuse ...", "takes no value for a counted counter from an act";
  `run-relations.test.ts` "is not executable where its execution would take a
  counter out of its domain", "excludes an event by the guard of its own
  relation over the count it has just written".
- **Spec:** M 4.3 ("System variables", "Bounded executability"), 4.4 ("Counting
  instances"); C 6, 7, 9, 11; the order, points 4 and 5.

## X10 Which instance holds a variable

- **Statement:** A variable belongs to the instance of the graph that declares it
  (`scope`), the variable of a called model's main graph to the instance of its
  section. The supported system variables `sys.<block>.<name>` (X9 and `length`)
  belong instead to the instance of the outermost graph of the same model that
  holds an atomic event or sub-process whose `k:id` is `<block>` or begins with
  `<block>/`, also where they are declared and written inside a sub-process of
  the block: `sys.l.completed` of a loop in the main graph is held once per run
  and counts over all passes, the counters of a quorum are held by the round and
  start at 0 in every round, the counters of a loop nested in a loop are held by
  the instance of the outer body. Where no such event or sub-process exists the
  variable stays with its declaring graph. A guard and a write find the holder by
  walking up from the instance of the event; a variable whose holder is not
  above that instance reads as a gap and is not written.
- **Source:** `runIndex.ts` `buildIndex` (`home`, `homeVariables`);
  `runVariables.ts` `holder`, `assignment`, `writeValues`. Tests:
  `run-loop.test.ts` "starts the counters of the inner loop at 0 in every
  instance of the outer loop; completed of the outer loop counts over all
  passes"; `run-quorum.test.ts` "starts the counters at 0 in the next round";
  `run-instances.test.ts` "numbers them from 1, ..." (`sys.v.completed` in the main
  graph, `v/body/s.ok` per instance).
- **Spec:** M 4.3 ("Scope of a variable"); FORMAT 5.3; the order, point 5.

## X11 The values of an act; gaps

- **Statement:** A name `x` of the values of an act stands for the variable
  `<k:id of the event>.x` the event writes; any other name for the variable of
  that full `k:name` the event writes. A `bool` is a boolean, an `int` a safe
  integer within its bounds, an `enum` the key of its value (a guard reads its
  ordinal, FORMAT 5.3). A variable without a value is a gap, shown as `null`;
  nothing is given a default. Executing an event writes every variable it writes
  that is not counted: the value of the act, or a gap where the act gives none,
  also over an earlier value. `length` is such a variable: the act gives it under
  its full name (`sys.v.length`), and before that it is a gap. A name without a
  dot for which the event writes no variable is passed over: nothing is
  written and the act is no mistake of the caller. Such a name may be an output
  of the activity in `k:admission` (M 5.4: the data written by an event
  includes the outputs of an activity), which the fork does not read (fork
  specification 1), so the fork can neither confirm nor refuse it; it is not
  measured, and the case runner does not report it. A name with a dot for a
  variable the event does not write (`value-not-written`), a name for a counted
  counter (`value-counted`), a value outside the domain (`value-domain`), or two
  names for one variable (`value-twice`) are mistakes of the caller: typed
  result, run unchanged. Start values name declared variables of the main graph
  that are no system variables, by `k:name`. Corrected in the acceptance of
  stage V2 after C2, at commit `5cd0a8547712c3db868069bf6c135b624678c453`: until then every
  name without a variable was `value-not-written`, which refused the acts of
  `branching-optional-written` (step 2, `skonto`) and
  `event-on-distribution-nachtrag` (step 11, `ergebnis`) at corpus commit
  `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`. At the corpus commit
  `37ec9da96ed04312f0ee603e44372f4125410740`, on the fork at `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`, both cases stay green
  (`docs/facts/cases.md` K10).
- **Source:** `runVariables.ts` `resolveValues`, `writeValues`, `inDomain`;
  `runStartCheck.ts` `startVariable`. Tests: `run-values.test.ts` "variables (M
  4.3, order point 5)" (three tests), "mistakes of the caller" (five tests; the
  row of a name that is no variable gives `x.weit`, a name with a dot, since
  the acceptance after C2); `run-values-unwritten.test.ts` (a name without a
  dot passed over, alone and beside a written variable; a name with a dot and a
  value outside the domain beside it stay mistakes);
  `run-instances.test.ts` "is a gap until the act of its writing event gives it
  under its full name ..."; `run-start.test.ts` "sets a declared variable of the
  main graph by its k:name ...".
- **Spec:** M 4.3, 5.4; FORMAT 5.3 (F15, no default declared); the fork
  specification 1 (`k:admission` passed over); the order, point 5; the order of
  the acceptance after C2, point 5 (answer of the commissioner to the values
  without a variable). M 5.4 and the fork specification 1 for the names passed
  over at commit `6a845a8b2ed2fccdeead6558083c7fe3284304b2`, the rest as read at `27f049268be8e7ed3ae7c0257843bd09b930e6e6`;
  the corpus at commit `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`, and at `37ec9da96ed04312f0ee603e44372f4125410740`
  for the measurement again.
- **Commit:** `0f8ba39ae50e5a2c7a55dfd46fb9deddfb6e54c3` (the two cases green at `37ec9da96ed04312f0ee603e44372f4125410740`), measured on the fork at
  `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`; `e7eb4cd2ebba73c15fa2206d09ded9039c21a51b` (the correction: names without a variable passed over);
  the code at `5cd0a8547712c3db868069bf6c135b624678c453`; measured on the code and tests at `f8d9e73912bf4a68ac7c138b5775ff09c44b7212`.

## X12 Undecided guards in a run

- **Statement:** A guard is decided over the values the run holds, a gap as no
  value (`evaluateKumbukaGuardOverGaps`, `docs/facts/guards.md` G-F13); for the
  bound of instances in the list of executable events a spawn guard is decided
  over the values the event will write instead (X8). A guard
  of a condition or milestone is read from the instance of its target, a guard of
  an effect from the instance of its source. An undecided guard on a condition
  or milestone holds the target (X4). An undecided guard on an exclude, include,
  response or spawn of the executed event halts it: the act is refused with
  `not_executable`, nothing is written, and the result names the gaps read by
  their `k:name` (`gaps`). Because that depends on the values the act gives,
  the event stays in the list of executable events. A guard fixed without the
  gap (`false && x`, `true || x`) is decided and applied.
- **Source:** `runEnabled.ts` `guardValue`, `held`; `runExecute.ts`
  `executeEvent`. Tests: `run-guards.test.ts` "an undecided guard on an effect
  halts the event before it is executed" (seven tests); `run-relations.test.ts`
  "with a guard: undecided over a gap it holds the target ...", "with a guard:
  undecided it holds like a condition ...".
- **Spec:** M 5.5, 14.1; engine concept 10.3 (O7.9); the order, points 2 and 6.

## X13 What refuses the start

- **Statement:** The start refuses a graph with a finding per relation (resolved
  onto members) and per variable, all collected, each with a stable `rule`:

  | Rule | Refuses |
  |---|---|
  | `start-subprocess-source` | a response, include, exclude or spawn with a sub-process as source |
  | `start-subprocess-target` | a condition, milestone, response or include with a sub-process as target |
  | `start-spawn-target` | a spawn of something that is no sub-process |
  | `start-condition-scope` | a condition or milestone whose source stands neither in the graph of its target nor in a graph enclosing it |
  | `start-effect-scope` | an exclude, include, response or spawn whose target stands neither in the graph of its source nor in a graph enclosing it |
  | `start-system-variable` | a system variable other than `started`, `completed`, `extensions`, `lapses`, `approve`, `refuse`, `length` (`runs`, `asked` and every other) |
  | `start-value-unknown` | a start value for a name that is no declared variable of the main graph, or for a system variable |
  | `start-value-domain` | a start value outside its domain, or start values that are no object |

  A relation finding carries `relation` (as declared), `source` and `target`; a
  variable finding `variable`. The import accepts such graphs: the templates of
  the catalogue write none of these relations and M gives them no meaning in an
  execution. Measured at specification commit
  `27f049268be8e7ed3ae7c0257843bd09b930e6e6` with a script that is no part of
  the repository: all 88 files of `design/process-corpus/v2/models/` (44 models
  and their canonical files) import and start; all 24 files of
  `v2/measurement/` import, 6 start (`G0*`), and the 18 files `G1*` and `G2*` are
  refused with `start-system-variable` alone, for `sys.l.passes` and
  `sys.c.reworks` (in `G2*` for each prefix `c00/` to `c09/`). This refusal is the
  intended result: the run supports the counters of M 4.3 and no other system
  variable, and mapping these two variables onto the counters of M 4.4 belongs
  to the corpus, not to the fork.
- **Source:** `runStartCheck.ts` `checkStart`; `runTypes.ts` `StartRule`. Tests:
  `run-start.test.ts`, one test per rule and "collects every finding",
  "accepts an exclude of a sub-process and a condition or milestone from one".
- **Spec:** M 4.4, 4.3 ("System variables"); the order, point 7.

## X14 An error that leaves a section

- **Statement:** An act on an atomic event of class `error` named
  `<s>/err/<c>`, or `<b>/forced` with the code `forced_exit` (the forced exit
  thrown as error, C 12 "Reserved codes"), in a called model, with no include
  and no spawn among its
  outgoing relations, whose call `b` has the atomic event `<b>/err/<c>` in its
  graph, executes in the same act directly after it `<b>/err/<c>` in the instance
  the call stands in; where that event leaves the section of its own call in the
  same way, the next one follows, stage by stage. Every event of the chain must be
  executable in the marking before the act, otherwise the act is refused with
  `not_executable` and nothing happens; the events after the first are executed
  without values. An error event with an include (error tab) or a spawn
  (catcher) is handled in its model and leaves nothing. Step and code come from
  `errorName` (`errorEvent.ts`), which the rules use too (`docs/facts/rules.md`
  R-F5). Extended in stage V3 at commit
  `91c8c586508f66859d79bd5cb3d813064267ec9a`: before, `<b>/forced` left no
  section.
- **Source:** `runExecute.ts` `leavesSection`, `act`; `errorEvent.ts`
  `errorName`. Tests: `run-call-forced.test.ts` "executes c/err/forced_exit at
  the call in the same act as s/forced", "refuses s/forced when
  c/err/forced_exit is not executable, and changes nothing"; `run-call.test.ts`
  "executes the error at the call in the same act when an error leaves the
  section", "refuses the error in the section when its error at the call is not
  executable, and changes nothing", "does not leave the section with an error the
  called model handles with an error tab ...", "executes the error at each call
  in the same act".
- **Spec:** M 5.2 steps 1 and 3; C 8 "Errors", C 12 (with "Reserved codes":
  "Otherwise both are error events like any other ...: the handling below
  applies to them unchanged"); the order, point 8; the order of stage V3, point 3.

## X15 The end of a run

- **Statement:** A run has ended when every instance that is not excluded, the
  main graph included, accepts; this is checked after the start and after every
  accepted act, and stays so. After the end every act whose address and values
  are well formed is refused with `run_ended`, also on an event that is not
  included (a malformed address or value is still a mistake of the caller,
  judged first, X3), and the list of executable events is empty. An end event reaches the end through its excludes (FORMAT
  6.1). End labels are not read (`k:blocks`).
- **Source:** `runInstances.ts` `runEnded`; `runExecute.ts` `act`; `run.ts`
  `startKumbukaRun`; `runEnabled.ts` `executableAddresses`. Tests:
  `run-loop.test.ts` "ends with the end node: an act on an event refused with
  run_ended, also on one not included, nothing executable"; `run-call.test.ts`
  (both files end).
- **Spec:** M 5.6; C 2; FORMAT 6.1; the order, point 9.

## X16 The view

- **Statement:** `viewKumbukaRun` gives the marking `{ executed, included,
  pending }` per address of an atomic event (`events`) and, apart, per address of
  a sub-process in each instance (`subProcesses`, pending derived as X6); per
  instance address whether it is excluded and accepts (`instances`); the
  addresses of the executable events sorted by `Array.prototype.sort` (UTF-16
  code units); per instance address the variables it holds by `k:name`, a gap as
  `null`, an `enum` by its key (`variables`); whether the main graph accepts and
  whether the run has ended. Excluded instances stay in the view.
- **Source:** `runView.ts` `view`; `runTypes.ts` `RunView`. Tests: the run tests
  read the view, except the guard table of `run-guards.test.ts` and the
  findings tests of `run-start.test.ts`; `run-instances.test.ts` (`instances`,
  `executable`).
- **Spec:** build concept 5 (`view`), 7 (trace format); the order, point 1.
