<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Cases: the case format, the case runner, the trace, the command line

Facts about how the fork reads and plays the cases of the process corpus and
prints their trace (stage V2, part 2). Format: `docs/facts/README.md`.
**Commit** of every fact, unless the fact names its own: `78b9d3077d8665aa717163d535b9e80d6cd2037c`.

"BK" is the build concept `concept-process-kernel-build.md`, "M" the model
concept `concept-process-model-on-hierarchical-dcr.md`, "the schema"
`design/process-corpus/v2/case-2.schema.json`, "the fork specification"
`concept-validator-fork-kumbuka-dcr-js.md`, all of the specification at commit
`27f049268be8e7ed3ae7c0257843bd09b930e6e6`, except for K10 to K12 (below); "the
order" is the build order of this stage. K10 to K12 were measured in the acceptance of stage V2 after the
corpus stage C2, on the corpus at commit
`7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6` of the specification ("the corpus
commit"), with M, C and FORMAT at commit
`6a845a8b2ed2fccdeead6558083c7fe3284304b2` and the build concept and the schema
at the corpus commit; "the acceptance order" is the order
of that acceptance. K10 to K12 were measured again on the corpus at commit
`37ec9da96ed04312f0ee603e44372f4125410740` ("the corrected corpus"), where the corpus stage corrected the field
`trace` of the four cases of K12 (commits
`b205fda85befa7160941eacfd67ebe30309f7552`,
`a39620d3475c6bde2d910992431b06a065ef6a2e` and `37ec9da96ed04312f0ee603e44372f4125410740`), with M, C and
FORMAT still at `6a845a8b2ed2fccdeead6558083c7fe3284304b2`; "the order of the
measurement again" is the order of that measurement. Their commit is named in
each entry. Code under `dcr-engine/src/kumbuka/`, tests under
`dcr-engine/test/kumbuka/`, case fixtures under
`dcr-engine/test/kumbuka/fixtures/cases/`. The execution the cases run on is
`docs/facts/execution.md`.

## K1 The case format the fork reads: the layer `A`

- **Statement:** `readCase(input)` reads a case file (text or UTF-8 bytes) of
  the format `kumbuka.process-case/2` and gives `{ ok: true, case }` only for a
  case with `layers` `A`. It reads `format`, `id`, `model`, `source`, `layers`,
  `start.values`, `start.expect`, `steps[].act` with `actor`, `event` and
  `values`, `steps[].expect` with `result`, `code`, `variables` and `marking`,
  `end.accepting`, `end.label`, `end.journalContains` and `trace`, each in the
  form and with the patterns of the schema; `fixtures` with its `tenant` is read
  and not used, since the profile `graph` checks no actor. Name-keyed parts
  (start values, values of an act, `variables`, `marking`) become `Map`s, and
  every key of the document is read as an own property only (I13 of
  `docs/facts/import.md`). No test guards the own lookups: no field name of the
  format is a property of `Object.prototype`, so a lookup through the prototype
  would give the same result for every case file. The checks stand in code;
  there is no JSON Schema library.
- **Source:** `caseRead.ts` `readCase`, `onlyKeys`, `own`; `caseTypes.ts`
  `KumbukaCase`. Tests: `case-read.test.ts` "reads every field the order names
  into a typed case", "reads a trace with its entries", "takes bytes as well as
  text", "reads the tenant data of fixtures and does not use them".
- **Spec:** BK 7 (case format, table of fields, field `layers`); the schema; the
  order, point 1.

## K2 Not layer `A`

- **Statement:** A case whose `layers` is `A+B` or `A+B+C`, or that has no field
  `layers` (which counts as `A+B+C`), is not played: `readCase` gives
  `{ ok: false, kind: "not-layer-a", layers, id? }`, after checking only that the
  document is a JSON object of the format `kumbuka.process-case/2`. A value of
  `layers` the schema does not name is a mistake of the input (K3).
- **Source:** `caseRead.ts` `readCase`. Tests: `case-read.test.ts` "reports
  layers A+B as not layer A, with its own result", "reports A+B+C as not layer
  A", "counts a case without the field layers as A+B+C", "refuses a value of
  layers the schema does not name"; `case-cli.test.ts` "a case that is invalid,
  and one that is not of the layer A" (exit 2).
- **Spec:** BK 7, field `layers` ("a case without the field counts as `A+B+C`";
  "A stage before K4 runs only the cases with `layers` `A`"); the order, point 1.

## K3 Mistakes of the input, and the size limit

- **Statement:** A case file that is no valid case of the layer `A` gives
  `{ ok: false, kind: "invalid", rule, path, message }`; the reader throws only
  on a defect of its own, which it does not catch.
  The rules: `case-size` (more than `MAX_CASE_BYTES`, 1 MiB = 1048576 bytes,
  checked before parsing), `case-encoding` (no UTF-8), `case-json` (no JSON, or
  no object), `case-format` (`format` other than `kumbuka.process-case/2`),
  `case-step-kind` (a step `tick`, `ask`, `fault`, `resolve`, `pause` or
  `resume`), `case-task` (an `act.task` or an `expect.tasks`), `case-question`
  (an `act.question`: the layer `A` has no `ask` that could open a question),
  `case-code` (a `code` of M 6.2 other than `not_executable` and `run_ended`, in
  an `expect` or a trace entry), `case-unknown-field` (a field the layer `A`
  does not have, at any level), `case-field` (a field missing, of the wrong type
  or outside its pattern, a `code` without the result `refused`, a trace entry
  whose `code` does not go with its result or whose marking lacks one of the
  three fields). The limit of 1 MiB is a choice of the fork: the largest case of
  the corpus at the commit above, `checked-step-quorum-early-rework.json`, has
  40934 bytes. Duplicate keys in a case file are not detected: `JSON.parse`
  keeps the last value (no test).
- **Source:** `caseRead.ts` `readCase`, `step`, `expectation`, `trace`, `code`;
  `caseTypes.ts` `CaseRule`, `MAX_CASE_BYTES`. Tests: `case-read.test.ts`, the
  sections "the rules of the layer A (build concept 7)" (one test per kind of
  step, `act.task`, `expect.tasks`, `act.question`, the codes, the unknown
  fields) and "the form of the fields" (size, encoding, JSON, format, field
  form).
- **Spec:** BK 7, field `layers` (no `task`, no `ask`, `fault`, `resolve`,
  `pause` or `resume`, codes only `not_executable` and `run_ended`); the schema
  (`additionalProperties: false`, `expectLayerA`, `stepLayerA`); the order,
  point 1.

## K4 The case runner

- **Statement:** `runCase(graph, case)` starts a run with `start.values`
  (`startKumbukaRun`); a refused start gives `{ ok: false, kind:
  "start-refused", findings }`. Otherwise it checks `start.expect` against the
  view after the start, where a named `result` is held against `accepted` (the
  start was taken) and a named `code` against none; then per step the act on
  `act.event` with `act.values` (the actor is read and not checked), the trace
  entry (K6), and the step's `expect` against the result and the view after the
  act; after the last step `end.accepting` against the view. An `expect` checks
  only what it names: `result`; `code`; of `marking` per named address only the
  named of the three fields, the address looked up among the atomic events and
  the sub-processes of the view, and an address the view does not hold is a
  deviation, observed as the typed result of the address of part 1 or as "no
  such instance in the run"; of `variables` per name the value in the instance
  that holds the variable by the view (part 1, X10): the main graph where it
  holds the name, else the one instance that holds it, and a name held by no
  instance or by several is a deviation; a gap is unequal to every value a case
  names. An act that is a mistake of the caller (an address that does not
  resolve along the structure, a value the event does not take, X3, X11) is a
  deviation of its step in `result`, also where the step names no `expect`.
  Every deviation carries the step (its index from 0, `start` or `end`), the
  field, the expected and the observed value; a case without a deviation is
  green.
- **Source:** `caseRun.ts` `runCase`, `check`, `absent`; `caseTypes.ts`
  `Deviation`, `CaseRunResult`. Tests: `case-run.test.ts` "plays start values,
  start.expect, result, code, variables, marking and end.accepting without a
  deviation", "checks of a marking only the fields the expect names (open test,
  M 12)", "reads the actor and does not check it (profile graph)", "names a variable of
  an instance where exactly one instance holds it", the section "exactly one
  deviation per field" and "gives the refused start with the findings of part 1,
  not a crash".
- **Spec:** BK 5 (`startGraph`), 7 ("an `expect` checks only what it names");
  M 4.3, 4.4, 12 (open test); the order, point 2.

## K5 Not measured: `end.label` and `end.journalContains`

- **Statement:** Where a case names `end.label` or `end.journalContains`, the
  runner reports the field under `notMeasured`, never as a deviation and never
  as met, whatever it names: the end label stands in `k:blocks`, which the fork
  passes over, and a journal comes with the layer B. The command line names each
  on stderr as `not measured: <field>: <reason>`.
- **Source:** `caseRun.ts` `runCase`; `caseTypes.ts` `NotMeasured`;
  `caseCli.ts` `kumbukaDcr`. Tests: `case-run.test.ts` "reports both as not
  measured, never as a deviation and never as met", "reports them so whatever
  they name: a label the run cannot have reached changes nothing", "reports
  nothing when the case names neither"; `case-cli.test.ts` "prints the trace
  with its two fields, sorted keys, and names the fields not measured on
  stderr".
- **Spec:** the fork specification 1 (the fork passes over `k:blocks`); BK 5
  (journal, layer B); the order, point 2 and Frame.

## K6 The trace and reading k

- **Statement:** After every step the runner writes one trace entry:
  `step` (the index from 0), `result` (`accepted` or `refused`), `code` for a
  refusal, `executable` (the list of the view of part 1, copied, never
  recomputed) and `marking` with all three fields per instance address. The
  marking follows reading k: every event the graph declares, atomic events and
  sub-processes, at its instance address in every instance the run holds, the
  main graph and every spawned instance, ended and excluded ones included; a
  sub-process appears at its address without an ordinal with its marking as an
  event of its graph as part 1 keeps it (executed once an instance accepted,
  pending while one does not, included as its initial marking says, X6, X7).
  Example, `instances-trace.json` on `run-instances.xml` after `v/stop`: the
  keys are `fertig`, `v`, `v/body`, `v/spawn`, `v/stop`, the events
  `s`, `deep`, `end` and the sub-process `sub` of `v/body[1]` (ended) and of
  `v/body[2]` (as `v/body[2]/v/body/s` ... `v/body[2]/v/body/sub`), and
  `v/body[2]/v/body/sub[1]/v/body/sub/x` of the nested instance, all three
  instances excluded. The view of part 1 already holds every instance and the
  sub-processes per instance (X16), so `runView.ts` is unchanged. An act that is
  a mistake of the caller gets an entry with `result` `error` and the field
  `error` (its typed result of part 1); the trace format knows no such entry, so
  it stands only in a case that has a deviation in that step (K4).
- **Source:** `caseRun.ts` `traceEntry`, `traceMarking`; `caseTypes.ts`
  `ProcessTraceEntry`. Tests: `case-trace.test.ts` "holds an excluded instance,
  an ended one and a nested one with all their events and sub-processes", "gives
  a sub-process its marking as an event of its graph, at its address without an
  ordinal", "takes the executable events from the view: none after the end,
  though events stay included", "writes an entry per step from 0, and a code
  only for a refusal", "equal: the observed trace is the expected one, entry for
  entry".
- **Spec:** BK 7 (trace format `kumbuka.process-trace/1`, "the executable events
  as the kernel decides them, never recomputed"); the schema, `$defs/trace`,
  `fullMarking`; M 4.4; reading k, decision of the commissioner in the order;
  the order, point 3.

## K7 An expected trace is compared whole

- **Statement:** Where a case has a field `trace`, the observed trace is compared
  with it whole: the number of entries (an entry on one side only is a deviation
  `trace.entries`), and per entry `step`, `result`, `code`, `executable` as an
  ordered list, and `marking` as a map whose key order is of no account (an
  address on one side only, and every differing field, is a deviation). Each
  deviation names the entry and the field with the address.
- **Source:** `caseRun.ts` `compareTraces`. Tests: `case-trace.test.ts`
  section "trace: compared whole" (equal; a difference in `result`, `code`,
  `executable`, `marking`; an address too few and too many and an entry too
  few).
- **Spec:** BK 7 ("a trace is a complete observation and is compared whole");
  the order, point 3.

## K8 The order of `executable` and of the keys

- **Statement:** `executable` is the list of the view, in its order: sorted by
  `Array.prototype.sort`, by UTF-16 code units (X16). The command line writes
  the trace with the keys of every object sorted by code point (`byCodePoint`)
  by a writer of its own, indented by two spaces, ending in a newline, so that
  two runs print the same bytes; JSON.stringify is not used for objects because
  it puts keys that look like array indices first. For the instance addresses
  of the schema's pattern, which hold ASCII only, both orders are the same.
- **Source:** `runEnabled.ts` `executableAddresses`; `caseFile.ts`
  `sortedJson`, `byCodePoint`, `traceJson`. Tests: `case-cli.test.ts` "prints
  the trace with its two fields, sorted keys, and names the fields not measured
  on stderr", "prints the same bytes on two runs".
- **Spec:** BK 7 ("the sorted list of the instance addresses"); the order,
  point 4.

## K9 The command line `kumbuka-dcr run`

- **Statement:** `yarn workspace dcr-engine kumbuka-dcr run <model.xml>
  <case.json>` (the entry `kumbuka-dcr` of `dcr-engine/package.json`, vite-node;
  relative paths are taken from `dcr-engine/`) reads the model file with the
  import of V1 and the case with `readCase`, plays it with `runCase` and writes
  the trace as JSON with the two fields `format` and `entries` on stdout;
  deviations, the fields not measured and notes go to stderr. Exit 0: the case
  ran without a deviation; 1: a deviation (the trace is still printed); 2: a
  mistake of the input - a file not readable, the model refused (also a model
  without the Kumbuka root, which the run cannot take), the start refused, the
  case invalid or not of the layer `A`, or other arguments than `run`, a model
  and a case where the first is not `validate` (the second command,
  `docs/facts/verdict.md` V9); with exit 2 stdout is empty, and for other
  arguments the usage on stderr names both commands. The argument decides the model; the
  case's field `model` is named on stderr only where its file name differs from
  the argument's. yarn itself writes a line `Done in ...` on stdout unless it
  runs with `YARN_SILENT=1` (or `yarn --silent` in `dcr-engine/`).
- **Source:** `caseCli.ts` `kumbukaDcr`; `caseFile.ts` `playCaseFiles`;
  `dcr-engine/scripts/kumbuka-dcr.ts`. Tests: `case-cli.test.ts` (exit 0, exit
  1, each mistake of the input with exit 2, the model of the argument, and the
  script once as a process with exit 0 and 2). Corrected at commit
  `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a`: the usage has a second line
  for `validate`, and the test of the usage gives `check` instead of
  `validate` as the wrong command.
- **Spec:** BK 8, stage V2 ("CLI `kumbuka-dcr run <model.xml> <case.json>`
  printing the trace of section 7"); the order, point 4.

## K10 The measurement over the cases of the corpus

- **Statement:** `dcr-engine/scripts/measure-cases.ts`, a script of its own
  beside `measure-corpus.ts` (which measures the import, file by file, with
  expectations of another kind), reads every file of
  `design/process-corpus/v2/cases/` of a checkout of the specification, plays
  each case of the layer `A` on its model (`model` relative to
  `design/process-corpus/v2/`), prints a line per case (green; a deviation with
  its first place; not layer A; an input error) with the number of fields not
  measured, and the sums, with the number of cases played that carry a field
  `trace` and the fields not measured per field (since the acceptance after
  C2); it exits with 1 on a deviation or an input error. A
  case file or a model file that cannot be read (rights, a directory in its
  place) is a row `input error` with the reason, and the other cases run on
  (since stage V3, commit `bc94f48d4d12aa7ace62d2580fe46da3e2f5735d`; before,
  the script ended without a row). It
  is no test and not part of CI, since the corpus is not copied into the fork.
  Measured at the corrected corpus `37ec9da96ed04312f0ee603e44372f4125410740`, on the fork at commit
  `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc` (main): 166 cases, 152 read as of the layer `A`, all 152 with a
  field `trace`; 152 green, the trace compared whole in each, the four cases
  of K12 included; 0 deviations; 14 not layer A, all with `layers` `A+B+C`; 0
  input errors; 293 fields not measured (150 `end.label`, 143
  `end.journalContains`); exit 0. The cases of the two corrections (X8, X11)
  stay green: the 9 cases of a call and `branching-optional-written` and
  `event-on-distribution-nachtrag`.
  Stand at the corpus commit `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`, on
  the fork at commit `f8d9e73912bf4a68ac7c138b5775ff09c44b7212`: 166 cases, 152 read as of the layer `A`, all
  152 with a field `trace`; 148 green, the trace compared whole in each; 4
  deviations, all four of the corpus (K12); 14 not layer A, all with `layers`
  `A+B+C`; 0 input errors; 293 fields not measured (150 `end.label`, 143
  `end.journalContains`); exit 1, for the four deviations. Before the two
  corrections of this acceptance (X8 and X11 of `docs/facts/execution.md`) the
  same measurement gave 137 green and 15 deviations: 9 cases of a call
  (`call-*`, `distribution-call-two`), which expected the call executable after
  its execution, and `branching-optional-written` (step 2) and
  `event-on-distribution-nachtrag` (step 11), refused with `value-not-written`,
  besides the four of K12.
  Stand of stages V2 part 2 and V3, no longer the corpus of this acceptance: at
  corpus commit `27f049268be8e7ed3ae7c0257843bd09b930e6e6`, 123 cases, 123 of
  the layer `A`, 123 green, 0 deviations, 0 not layer A, 0 input errors, 236
  fields not measured (122 `end.label`, 114 `end.journalContains`), no case
  with a field `trace`.
- **Source:** `dcr-engine/scripts/measure-cases.ts`, run as
  `yarn vite-node scripts/measure-cases.ts <spec checkout>` in `dcr-engine/`.
  Guard of the measurement: none, the corpus is read where it lies. Its red
  probes in the acceptance after C2, each on the checkout of the corpus commit
  and not committed: an entry `executable` of the trace of
  `step-sequence-normal.json` (entry 0, `erfassen` made `pruefen`) gave a
  deviation `step 0 trace.executable` in that case, 147 green and 5
  deviations; the expectation of its step 0 changed from `refused` with
  `not_executable` to `accepted` gave a deviation `step 0 result`, 147 green
  and 5 deviations; both exit 1 (exit 1 also without a probe, for K12). Guard of the
  unreadable file: `measure-cases.test.ts` "is a row input error with its
  reason, the other cases run on, the exit is 1" (the script as a process on a
  corpus in a temporary folder).
- **Spec:** BK 7 (field `layers`, trace "compared whole"), BK 8, stage V2 ("the
  corpus cases with `layers` `A` execute in the fork with their predicted
  results"); the schema (`fault` and `resolve` never in a case of the layer
  `A`); the order, point 6; the order of stage V3, point 4; the acceptance
  order, point 2.
- **Commit:** `0f8ba39ae50e5a2c7a55dfd46fb9deddfb6e54c3` (the measurement at the corrected corpus), measured on
  the fork at `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`; `e7eb4cd2ebba73c15fa2206d09ded9039c21a51b` (the entry and
  the stand at the corpus commit `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`),
  measured on the code and scripts at `f8d9e73912bf4a68ac7c138b5775ff09c44b7212`.

## K11 The command line over every case with a trace

- **Statement:** `dcr-engine/scripts/measure-cli.ts`, a script of its own
  beside `measure-cases.ts` (which plays the cases in its own process), starts
  the command line `kumbuka-dcr run <model.xml> <case.json>` as a process for
  every case of `design/process-corpus/v2/cases/` that the reader takes as of
  the layer `A` and that carries a field `trace`, directly through the
  `vite-node` of the workspace (`node_modules/.bin/vite-node
  scripts/kumbuka-dcr.ts`), not through yarn, which writes lines of its own on
  stdout. It reads stdout as JSON and holds it against the field `trace` of
  the case with `compareTraces` of the case runner (K7: the same number of
  entries, per entry the same fields, `executable` as an ordered list,
  `marking` as a map); stdout that is no JSON or no trace of the format
  `kumbuka.process-trace/1` counts as different. It prints a line per case
  with the exit status of the command line, then the sums, then runs the first
  two equal cases a second time and says whether stdout is the same bytes.
  Exit 1 when a trace is different or a second run gives other bytes, else 0.
  Measured at the corrected corpus, on the fork at commit `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc` (main):
  166 cases, 14 not read as of the layer `A`, 152 of the layer `A` with a
  trace, 152 printed equal, 0 different, the second run of
  `admission-controls-sequence.json` and of `at-date-reached.json` the same
  bytes; exit 0.
  Stand at the corpus commit, on the fork at commit `f8d9e73912bf4a68ac7c138b5775ff09c44b7212`: 166 cases,
  14 not read as of the layer `A` (no case of the layer `A` without a trace),
  152 of the layer `A` with a trace, 148 printed equal, 4 different (the cases
  of K12, each with exit status 1 of the command line), the second run of
  `admission-controls-sequence.json` and of `at-date-reached.json` the same
  bytes; exit 1, for the four.
- **Source:** `dcr-engine/scripts/measure-cli.ts`, run as
  `yarn --silent vite-node scripts/measure-cli.ts <spec checkout>` in
  `dcr-engine/`; `caseRun.ts` `compareTraces`. Guard: none, a measurement. Its
  red probe: the changed entry `executable` of `step-sequence-normal.json` of
  K10 gave that case `different` with `step 0 trace.executable`, 147 equal and
  5 different, exit 1.
- **Spec:** BK 7 (trace format, "compared whole"), BK 8, stage V2 ("for every
  case with an expected `trace` the CLI prints it"); the acceptance order,
  point 3.
- **Commit:** `0f8ba39ae50e5a2c7a55dfd46fb9deddfb6e54c3` (the measurement at the corrected corpus), measured on
  the fork at `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`; `e7eb4cd2ebba73c15fa2206d09ded9039c21a51b` (the entry and
  the stand at the corpus commit), measured on the code and scripts at
  `f8d9e73912bf4a68ac7c138b5775ff09c44b7212`.

## K12 Four cases of the corpus deviated: `executable` without `buchen`

- **Statement:** Four cases of the layer `A` deviated at the corpus commit
  `7a9ff337041e2fe021e0742a7bf1c6745f0ef9d6`; at the corrected corpus their
  field `trace` is corrected and all four are green (K10, K11). At the corpus
  commit, the cause was the corpus, not the fork: after the act on `mahnen/done` (in
  `models/repetition-until.xml`) or `erinnern/done` (in
  `models/repetition-max.xml`) the expected entry `executable` of the trace
  lacks `buchen`, which the condition and the milestone from that event no
  longer hold (M 2), while the next step of each case acts on `buchen` and
  expects it accepted, with no act between (profile `graph`, M 5.2). Per case,
  entry (step index from 0), expected and observed:
  `repetition-until-no-pass`, entry 5: expected
  `["erfassen","mahnen","mahnen/done","mahnen/spawn"]`, observed
  `["buchen","erfassen","mahnen","mahnen/done","mahnen/spawn"]`;
  `repetition-until-one-pass`, entry 12: expected
  `["erfassen","mahnen","mahnen/body[1]/mahnen/body/end","mahnen/body[1]/mahnung","mahnen/done","mahnen/spawn"]`,
  observed the same list with `buchen` first;
  `repetition-max-tick-during-pass`, entry 16: expected
  `["erfassen","erinnern","erinnern/body[1]/mahnung","erinnern/body[2]/mahnung","erinnern/done"]`,
  observed the same list with `buchen` first;
  `repetition-max-two-passes`, entries 22 and 23: expected as in the case
  before, observed the same list with `buchen` first. These are the only
  deviations the runner reported for the four cases there. The commissioner confirmed
  the cause; the corpus stage corrected the cases (the corrected corpus), and
  the measurement again finds them green on the fork at
  `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`: `repetition-until-no-pass`, `repetition-until-one-pass`,
  `repetition-max-tick-during-pass` and `repetition-max-two-passes` each
  green in `measure-cases.ts` and printed equal by `measure-cli.ts`. The fork
  was not changed for them, and the runner reads them as they stand.
- **Source:** `measure-cases.ts` and `measure-cli.ts` (K10, K11); the
  deviations as `kumbuka-dcr run` names them on stderr. Guard: none; the corpus
  is read where it lies.
- **Spec:** M 2, M 5.2; BK 7 (trace "compared whole"); the acceptance order,
  point 5 (answer of the commissioner to the repetition cases); the order of
  the measurement again, point 1.
- **Commit:** `0f8ba39ae50e5a2c7a55dfd46fb9deddfb6e54c3` (the four cases green at the corrected corpus), measured
  on the fork at `c25a1ab6f34c7b466008e8518fa1bd98dec1ffdc`; `e7eb4cd2ebba73c15fa2206d09ded9039c21a51b` (the
  deviations at the corpus commit), measured on the code and scripts at
  `f8d9e73912bf4a68ac7c138b5775ff09c44b7212`.
