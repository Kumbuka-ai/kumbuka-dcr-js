<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Rules: the checks of an imported model that need no search

Facts about the rules the fork checks on an imported Kumbuka model without a
search (stage V3; fork specification section 3, E4). Format:
`docs/facts/README.md`. Unless a fact names another, **Commit** is
`142ce0ab25dce80aab915b34d1675c317b2a2f37`.

"M" is the model concept `concept-process-model-on-hierarchical-dcr.md`, "C" the
catalogue of templates, "FORMAT" the format of the process model file, "BK" the
build concept, all of the specification at commit
`27f049268be8e7ed3ae7c0257843bd09b930e6e6`; "the order" is the build order of
this stage, whose readings n to s are decisions of its commissioner. Code under
`dcr-engine/src/kumbuka/`, tests under `dcr-engine/test/kumbuka/`, fixtures
`rules-*.xml` under `dcr-engine/test/kumbuka/fixtures/`.

## R-F1 The check stands beside the import (reading n)

- **Statement:** `checkRules(graph)` takes the `KumbukaGraph` of
  `importProcessModel` and returns the list of all findings, empty when no rule
  is broken. A finding carries a stable `rule` (`rule-r9`, `rule-r11`,
  `rule-imported-platform-event`, `rule-error-region`, `rule-error-unhandled`,
  the list `RULES`), an English `message` that starts with `<rule>: `, the
  `model` it is in (`""` for the main model, else the prefix of the called model
  at its call, as `EventInfo.model`) and the identifiers involved: `event` and
  `subProcess` by `k:id`, `relation` as `<kind> <sourceId> -> <targetId>` with
  the portal ids the model document declares, `variable` by `k:name`. Each model
  of the document is checked on its own: the main model and every called model
  at each place the import put it, in the order the import placed them; per
  model the rules in the order of `RULES`; for R9, the imported graph, the
  error region and the unhandled error the declared relations and the events
  in the order of the import, for R11 the blocks in the order of their first
  reading relation and per block the sub-conditions in their order (R-F3).
  Relations are read with their nests
  resolved onto their members, and a declared relation gives at most one finding
  per rule. Two checks of one graph, and checks of two imports of one document,
  give the same list; the graph is only read. `importProcessModel` refuses
  nothing new and `startKumbukaRun` does not call the check: a graph with
  findings imports and starts. The verdict of `kumbuka-dcr validate` counts
  every finding of this list as a defect of kind `rule`
  (`docs/facts/verdict.md` V3; corrected at commit
  `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a`, before: "The verdict "refused" is V4's").
- **Source:** `rules.ts` `checkRules`, `RULES`, `RuleFinding`; export in
  `dcr-engine/index.ts`. Tests: `rules-check.test.ts` "collects every finding,
  the rules in a fixed order, and two checks give the same list", "leaves the
  import and the start of a run as they are: a graph with findings imports and
  starts", "only reads the graph"; `rules-helpers.ts` `expectFindings` (the
  message prefix).
- **Spec:** FORMAT 16.1 T6, M 8.2 (refusal at putting into force); fork
  specification 3 (E4); the order, point 1 and reading n.

## R-F2 R9: no relation between a sub-process and what stands in it (reading o)

- **Statement:** A declared relation is refused when, after its nests are
  resolved, one end is a sub-process S and the other stands in S or deeper (in
  the graph of S, or in the graph of a sub-process in S, at any depth), in
  either direction and of any kind. The one exception is an exclude whose source
  stands in S and whose target is S. A relation between two elements of the
  same graph and a relation from S to an element outside it (a collector, a
  count, the next element) are no case. The finding names the declared
  relation, S and the other end (the first pair found, sources and targets in
  their order).
- **Source:** `rules.ts` `checkRules`, section R9. Tests: `rules-r9.test.ts`
  (refused: a milestone of S onto an event in S, a spawn of S from an event in
  S, both one level deeper, a milestone onto a nest in S, one finding for a
  nest with two members in S, an include of S from inside, an exclude from S
  onto an event in it; accepted: rules-base.xml with an exclude of `l/body` by
  the error event of its body and a milestone of `l/body` onto `l/done`).
- **Spec:** C 0 (R9), C 7 ("Between instances"); M 5.4, 11.3; the order, point
  2 and reading o.

## R-F3 R11: the counters of a repeated sub-process (reading p)

- **Statement:** For every block `b` whose counter `sys.<b>.started` or
  `sys.<b>.completed` a guard of a relation of the model reads, the check
  demands, each sub-condition a finding of its own: an event `<b>/spawn` in the
  model, of class `platform`; `sys.<b>.started` declared and written by
  `<b>/spawn` alone; `<b>/spawn` carrying exactly one spawn relation (counted
  after the resolution of nests, so a spawn from a nest holding `<b>/spawn`
  counts), without guard, onto a sub-process S in which `<b>/spawn` does not
  stand; no other declared spawn relation onto S; in the graph of S (directly or
  in a nest of that graph) the event `<k:id of S>/end`, of class `platform`,
  initially included and pending; `sys.<b>.completed` declared and written by
  that event alone. Both counters must be declared, also where only one is read.
  A counter is found by its `k:name` among the variables of the model, in
  whichever graph of the model it is declared. A sub-condition that needs what
  an earlier one did not find is not judged: without `<b>/spawn` neither its
  writer nor its spawn relation; without S nothing of `<S>/end`; without
  `<S>/end` not the writer of `sys.<b>.completed`. A spawn relation of
  `<b>/spawn` that carries a guard and targets no sub-process is one finding
  naming both, and a declared relation is named in at most one finding of R11,
  the first that reaches it, also where two blocks reach it; the blocks are
  taken in the order of their first reading relation (commit
  `1c80222b98545884e10ed7c6a5d53ba5ff71123f`). Other relations of
  `<b>/spawn` may carry a guard (C 13). A counter that no guard reads is not
  checked; "read" means read by a guard: `k:admission`, `k:schedule` (except
  `k:call`) and `k:process` are read past by the fork (fork specification 1), so
  a reader there is invisible to it.
- **Source:** `rules.ts` `checkRules`, section R11. Tests: `rules-r11.test.ts`,
  one test per sub-condition (no `<b>/spawn`, another class, a second writer of
  `started`, no and two spawn relations, a guard on it, a spawn onto an event,
  `<b>/spawn` in S, a second spawner of S, no `<S>/end`, another class, not
  initially pending, not initially included, a second writer of `completed`,
  `completed` not declared), and "names a relation in one finding of R11 only"
  (twice: a guarded spawn onto an event, a relation two blocks reach); accepted: the loop of rules-base.xml, the quorum
  of rules-quorum.xml (ballots counted in a round), the catchers of
  rules-base.xml and the repetition of rules-repetition.xml (no counters), a
  guarded exclude of `<b>/spawn`, and no check where no guard reads a counter.
- **Spec:** C 0 (R11), C 6, C 7, C 9, C 13; M 4.4 ("Counting instances"); the
  order, point 2 and reading p.

## R-F4 No platform events in an imported graph (reading q)

- **Statement:** A model whose root holds no `k:blocks`, or a `k:blocks`
  without an element, is an imported graph and holds no event of class
  `platform`; each such event is one finding. The import records per model, in
  `kumbuka.blocks` by the model's prefix, only whether `k:blocks` holds at
  least one element (of any name); its content is not read
  (`docs/facts/import.md` I7, I8). A called model is judged by its own
  `k:blocks`, not by its caller's.
- **Source:** `model.ts` `readModel` (`blocks`), `place`; `types.ts`
  `KumbukaData.blocks`; `rules.ts`, section "no platform events". Tests:
  `rules-imported.test.ts` (with a block accepted; without `k:blocks` and with an
  empty `k:blocks` each platform event refused; any element counts; a called
  model without `k:blocks` refused there and only there).
- **Spec:** M 4.7 ("An imported graph has no platform events"), 7.1; FORMAT 10
  ("A model document without `k:blocks` is an imported graph", "An empty ...
  `k:blocks` is not written, because it says nothing an absent one does not");
  the order, point 2 and reading q.

## R-F5 The step and code of an error event, and its region (reading r)

- **Statement:** One function, `errorName`, reads the step and the code of an
  error event from its `k:id`: `<s>/err/<c>` gives step `s` and code `c`,
  `<b>/forced` gives step `b` and code `forced_exit`. The step is never empty:
  a `k:id` such as `/err/c` matches neither form, since FORMAT 10b admits a
  `k:id` only with an identifier as its first segment; the import does not check
  that pattern (`docs/facts/import.md` I13), and the rules report such an event
  as wrongly named. The run
  (`docs/facts/execution.md` X14) and the rules use it both. An event of class
  `error` with another name is a finding of `rule-error-region`. Where the model
  holds a nest whose `k:id` is `<s>/region`, the error event stands in it,
  directly or in a nest within it. Where it holds none, the error event stands in
  the same graph and the same direct nest as the main event `<s>` (or both in
  no nest); `<s>` is looked up as an atomic event of the model, and where it is
  missing too that is a finding.
- **Source:** `errorEvent.ts` `errorName` (commit
  `91c8c586508f66859d79bd5cb3d813064267ec9a`); `rules.ts`, section "the error
  event in the region of its step". Tests: `rules-errors.test.ts`, describe
  "the error event in the region of its step" (accepted: rules-base.xml; refused:
  outside the region, outside the nest of the main event, in a foreign nest, the
  error of the body step in the outer graph in a foreign nest, `<b>/forced`
  outside the graph and nest of `b`, no region and no main event, a wrong name,
  and in a called model).
- **Spec:** C 0 ("Region", R7), C 12 ("Error event", "Reserved codes"); FORMAT
  16.1 T6; corpus v2 README, "a step has a region nest only where it has
  companions"; the order, point 2 and reading r.

## R-F6 The unhandled business error (readings s and t)

- **Statement:** An event of class `error` is handled when at least one include
  (error tab) or spawn (catcher) without guard has it among its sources after
  the resolution of nests, or when it stands in a called model, carries no
  include and no spawn at all (guarded or not, after the resolution of nests),
  and its call `b` has, in the graph of the call event, an event `<b>/err/<c>`
  of class `error` with the code `errorName` gives (reading t, a decision of
  the commissioner in the first round of review, beside the readings n to s
  of the order). Otherwise it is a finding. Reason of reading t: the section
  passes on only an error it does not handle itself (C 8), and the run leaves
  the section only from an error event without include and spawn (X14); an
  error event with guarded handlings alone stays in the section when the
  guards are false, the error at the call is not executed, and the error is
  unhandled. The finding names this reason (commit
  `758f33d64dcedb19b456eb276823adc9ddf2bb1d`). The event at the
  call is an error event of the calling model and is checked there in its turn.
  A called model is checked at each place of its call. An include or spawn with
  a guard is no handling. The run is not touched by this reading: it leaves a
  section wherever an error event has no include and no spawn, with a guard or
  without (X14).
- **Source:** `rules.ts`, section "the unhandled business error". Tests:
  `rules-errors.test.ts`, describe "the unhandled business error" (accepted:
  rules-base.xml, rules-call.xml; refused: in the main model, only an include
  with a guard, a spawn with a guard, `<b>/forced` unhandled, a called error
  without its error at the call, a called error whose only handling is an
  include or a spawn with a guard although its call has the error, `s/forced` without `c/err/forced_exit`, an
  event of another class at the call, the error at the call unhandled).
- **Spec:** C 8 ("Errors"), C 12 ("Unhandled: refused at putting into force");
  M 8.2; FORMAT 10a (S15x), 16.1 T6; the order, point 2 and reading s; reading
  t (the first round of review).

## R-F7 No duplicate spawn

- **Statement:** The check has no rule of its own for a duplicate spawn: the
  import refuses two spawn relations between one declared pair already
  (`relation-duplicate`, `docs/facts/import.md` I9), also with two different
  guards. A direct spawn beside a spawn over a nest onto the same sub-process
  are two declared relations; the import and the check accept them, and their
  number bounds the run (`docs/facts/execution.md` X8).
- **Source:** `model.ts` `readModel`. Tests: `rules-check.test.ts`, describe
  "no duplicate spawn (M 4.6), refused by the import".
- **Spec:** M 4.6; FORMAT 5.2, 14; the order, point 2.

## R-F8 What the check does not check

- **Statement:** Not checked: the termination of template graphs (M 7.1, a
  property of the templates); everything that needs a search (deadlock, dead
  events, and the third case of FORMAT 16.1 T6, relations that make a call or
  its return dead), which the verdict of stage V4 judges from the answers of the
  search, not `checkRules` (`docs/facts/verdict.md` V2, V3; corrected at commit
  `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a`); under R11 whether the response onto
  `<b>/spawn` carries a guard (the first pass has none, C 6) and whether
  `<S>/end` waits for the exit of its instance; the other rules of the
  catalogue (R1 to R8, R10, R12 to R15) and the rules of FORMAT 14, which
  `check.py` and the kernel check.
- **Source:** `rules.ts` (no code for these). Guard: none; a test cannot show
  the absence of a check beyond the cases above.
- **Spec:** BK 8 (V3, V4); M 7.1; C 0, C 6; FORMAT 14, 16.1 T6; the order,
  point 2 and Grenze.

## R-F9 Identifiers from the document

- **Statement:** Identifiers such as `constructor`, `toString` and `valueOf` as
  step, code or block bring no rule down: the check keys by `k:id` in `Map`s and
  reads the records of the graph, which have no prototype (I13), only under keys
  they hold.
- **Source:** `rules.ts`. Tests: `rules-errors.test.ts`, describe "identifiers
  that are names of members of Object.prototype (I13)" (rules-hostile-ids.xml
  without finding; refused where it is changed to be wrong).
- **Spec:** `docs/facts/import.md` I13; the order, point 6.

## R-F10 The measurement over the corpus

- **Statement:** `dcr-engine/scripts/measure-rules.ts`, a script of its own
  beside `measure-corpus.ts` and `measure-cases.ts` (which measure the import
  and the cases), imports every model document `*.xml` that is no
  `*.canonical.xml` of `design/process-corpus/v2/models/` and
  `design/process-corpus/v2/measurement/` of a checkout of the specification,
  checks the rules and prints a line per file with the rules found and their
  numbers, then the sums per folder and per rule. Expected: no finding in
  `models/`; in `measurement/`, whose graphs have no `k:blocks`, findings of
  `rule-imported-platform-event` alone. Exit 1 when a file is not as expected
  or cannot be read or imported, 2 when a folder is missing or empty. Measured
  at corpus commit `27f049268be8e7ed3ae7c0257843bd09b930e6e6`: `models/` 44
  files, none with a finding; `measurement/` 12 files, 3 without finding
  (`G0*.xml`), 9 with 378 findings of `rule-imported-platform-event`, and 5 of
  them (`G1.xml`, `G1-dead.xml`, `G1-deadlock.xml`, `G1-nosubsource.xml`,
  `G2.xml`) with 14 findings of `rule-r9`: in each the guarded spawn
  `c/check/1 =>> c/round` (in `G2.xml` ten times, `c00` to `c09`), whose source
  stands in the round it spawns (the round of a checked step in the earlier
  measurement graphs, written before the counters of M 4.4 and their own spawn
  event); exit 1. These findings are right, and exit 1 is the right result at
  this corpus commit: the rule stays as it is and `rule-r9` is not expected in
  `measurement/`. They fall away when the specification rewrites these graphs to
  the counters of M 4.4, with a spawn event outside the round. `measure-corpus` (with the output of `make_large.py`) and
  `measure-cases` measure as before: 561 rows, 544 equal, 0 not equal, 17 not
  measured; 123 cases, 123 green, 0 deviations.
  This is the stand of then, at corpus commit
  `27f049268be8e7ed3ae7c0257843bd09b930e6e6`; the expectation "in
  `measurement/` findings of `rule-imported-platform-event` alone" no longer
  holds at corpus commit `37ec9da96ed04312f0ee603e44372f4125410740`, where
  the graphs `G1*` and `G2*` follow rule L8 of the corpus: the verdict over
  them (`docs/facts/verdict.md` V12) names `rule-imported-platform-event` for
  every `G1*` and `G2*`, no `rule-r9`, and `rule-r11` for the four flat graphs
  as well, whose `<blk>/spawn` carries no spawn relation and which declare no
  `sys.<blk>.completed`. The rule is unchanged; `measure-rules` was not run
  again at that commit.
- **Source:** `dcr-engine/scripts/measure-rules.ts`, run as
  `yarn measure-rules <spec checkout>` in `dcr-engine/` (commit
  `bc94f48d4d12aa7ace62d2580fe46da3e2f5735d`). Guard: no test; the corpus is
  read where it lies.
- **Spec:** fork specification 3 (E4); the order, point 5.
