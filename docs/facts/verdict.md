<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Verdict: the judgement over a model and `kumbuka-dcr validate`

Facts about the verdict over a model file and its command line (stage V4,
second part; fork specification section 3, E6). Format: `docs/facts/README.md`.
**Commit** of every fact: `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a`.

"M" is the model concept `concept-process-model-on-hierarchical-dcr.md`, "C" the
catalogue of templates, "FORMAT" the format of the process model file, "BK" the
build concept `concept-process-kernel-build.md`, "the engine concept"
`concept-the-process-engine-of-kumbuka.md`, "the fork specification"
`concept-validator-fork-kumbuka-dcr-js.md`, all of the specification at commit
`27f049268be8e7ed3ae7c0257843bd09b930e6e6`; "the order" is the build order of
this stage, whose readings bb to ff are decisions of its commissioner. Code
under `dcr-engine/src/kumbuka/` (`verdict.ts`, `deadCalls.ts`, `caseCli.ts`,
`searchPerformable.ts` `uncheckedError`), tests under `dcr-engine/test/kumbuka/`
(`verdict-*.test.ts`, fixtures `verdict-base.xml`, `verdict-call.xml`). The
answers it reads are those of `docs/facts/search.md`, the findings those of
`docs/facts/import.md`, `docs/facts/execution.md` X13 and `docs/facts/rules.md`.

## V1 The verdict reads import, rules and search side by side

- **Statement:** `validateKumbukaModel(bytes, options?)` takes the bytes (or
  the text) of a model file and the limits of the search (`stateLimit`,
  `instanceLimit`, by default `DEFAULT_STATE_LIMIT` 50000 and
  `DEFAULT_INSTANCE_LIMIT` 3). It calls `importProcessModel`; where the import
  gives a Kumbuka graph, `checkRules` and `searchKumbukaModel` with those limits
  on it, and the dead calls of V2 on the result of the search. A rule finding
  does not suppress the search: both stand side by side (reading n of stage
  V3). The verdict evaluates no relation and no guard and decides no
  executability itself; what is dead, reachable, a deadlock or an accepting
  marking is the answer of the search, what is wrong with the graph the finding
  of the import, the start or the rules. `checkRules`, the import, the run and
  the search are unchanged; the condition that names an unchecked error event
  was drawn out of `performable` into `deliveringStep` and `uncheckedError`
  (`searchPerformable.ts`) without a change of behaviour (V4).
- **Source:** `verdict.ts` `validateKumbukaModel`. Tests:
  `verdict-defects.test.ts` "a rule finding and a deadlock are both reported:
  the rule does not suppress the search"; every test of the search
  (`search-*.test.ts`) unchanged and green on `performable`.
- **Spec:** fork specification 3 (E6); BK 8 (V4); the order, points 1 and 2.

## V2 Dead calls (reading bb)

- **Statement:** `callEvents(graph, search)` lists, per call of
  `graph.kumbuka.calls` (the calls in called models included, in their order
  there), the call event `<b>` and the event of `k:id` `<b>/return` in the same
  graph as the call event (looked up through the index of the run, `ids` of its
  container), each with the model it is in, the `k:id` of the call, its portal
  identifier and its answer `reachable` from the search; `deadCallEvents` gives
  those whose answer is `false`. The search answers `false` only where it is
  complete (`docs/facts/search.md` S10). Each such event is one defect
  `rule-call-dead` (V3) with `model`, `call` and `event`. An error at the call
  `<b>/err/<c>` is not checked: whether a declared error happens is decided by
  the called model. A `<b>/return` the graph does not hold is not listed and
  gives no finding: this check reads relations, not the completeness of the
  template. Where the search was not complete, an undetermined call event gives
  no defect; it is named among the answers of the point `limit` (V4). Where
  the graph was not searched, the list is empty.
- **Source:** `deadCalls.ts` `callEvents`, `deadCallEvents`, `CALL_DEAD`;
  `verdict.ts`. Tests: `verdict-calls.test.ts` "a relation that makes <b> dead:
  ...", "a relation that makes only <b>/return dead: one defect, for c/return",
  "a call in a call: a relation in the called model that makes d/return dead is
  a defect there", "accepts the graph without such a relation: valid, and the
  traces replay", "a dead <b>/err/<c> is no defect: the called model handles
  s/err/e1 itself", "an incomplete search gives no defect for a call it did not
  reach, but a point not proven that names its answer", "a <b>/return the graph
  does not hold is not checked".
- **Spec:** FORMAT 16.1 T6 ("relations that make a call or its return dead:
  refused when a version is put into force"); C 8 (call `b`, return
  `b/return`, error at the call `b/err/<c>`); the order, point 1 and reading
  bb.

## V3 The defects (reading cc)

- **Statement:** A defect is one of these, with its `kind` and its identifier
  `id`:
  - `import`: each finding of a refused import, `id` its `rule`;
  - `start`: each finding of a refused start (no run can begin), `id` its
    `rule` (`start-*`);
  - `rule`: each finding of `checkRules`, `id` its `rule`;
  - `call-dead`: each dead call event of V2, `id` `rule-call-dead`;
  - `deadlock`: each deadlock of the search whose witness trace rests on
    nothing (V5): no assumption and no act on an unchecked error event, `id`
    `deadlock`;
  - `never-accepting`: the search is complete and answers that no accepting
    marking is reachable, `id` `never-accepting`.

  A dead call and `never-accepting` are not defects where a finding `rule-r9`
  stands in a document with a distribution (V4). No defect, but an answer: an
  event the search answers dead that is neither a call event nor a return of
  V2 (templates of the catalogue give such events, for example the end of a
  strand that ends the run), and a `stuck` state (M 5.5: it halts visibly). The
  defects stand in this order: import, start, rule (in the order of
  `checkRules`), dead calls (in the order of V2), deadlocks (in the order of the
  search), `never-accepting`.
- **Source:** `verdict.ts` `validateKumbukaModel`, `Defect`, `DefectKind`.
  Tests: `verdict-defects.test.ts` (one test per kind: "import: ...",
  "start: ...", "rule: ...", "deadlock: ...", "never accepting: ...", each beside
  "is valid, ..." for the model corrected, and "a dead event that is no call,
  and a stuck state, stand in the answers of a valid model");
  `verdict-calls.test.ts` (V2).
- **Spec:** the engine concept, requirement 7 "Verifiable structure" ("a
  version that can deadlock or never end must be refused when it is put into
  force"); FORMAT 16.1 T6; M 5.5, 8.2, 11.2; the order, reading cc.

## V4 The points not proven (reading dd)

- **Statement:** Where the graph was searched, `unproven` lists every statement
  the verdict depends on that the search does not prove, each with its
  `reason`, an English `message` that begins with the reason, and `answers`,
  the answers it concerns as JSON pointers into the verdict
  (`/answers/deadlockFree`, `/answers/accepting`, `/answers/deadlocks/<i>`,
  `/answers/events/<i>`):
  - `limit`: the search reached a limit (`limits`); it concerns every answer
    `"undetermined"`;
  - `deadlock-rests-on`: one per deadlock whose witness trace rests on an
    assumption or on an act on an unchecked error event (`restsOn`,
    `witness`); such a deadlock is no defect;
  - `accepting-rests-on`: the witness trace of the accepting marking rests on
    one of them;
  - `unchecked-error-event`: one per unchecked error event of the graph
    (`uncheckedError`, `docs/facts/search.md` S7), with `model` and `event`,
    concerning `/answers/deadlockFree`, while no deadlock is a defect: such an
    event may stand in the way of a deadlock the system has;
  - `rule-r9-distribution`: one per finding `rule-r9` where the graph has a
    distribution (`searchModel(graph).distributions`, any model of the
    document), with `model` and `relation`; it concerns every answer "never"
    (dead events, `deadlockFree` true, an accepting marking `false`). Zero, one
    and two instances stand for every number only under rule 1 of M 11.3.
    Whether the finding and the distribution are in the same model is not
    asked: the document is the unit, the safe side for this point.

  An answer "never" that is not proven gives no defect. A reachable event whose
  witness trace rests on an assumption or on an unchecked error event is marked
  at its answer (V5) and is no point of the verdict. Which events are unchecked
  is decided in one place: `deliveringStep` (`searchPerformable.ts`), which
  `performable` reads for the steps of the search and `uncheckedError` for the
  verdict. Where nothing was searched (import or start refused), `unproven` is
  `null`. The trace the search gives decides: a deadlock or an accepting
  marking the search reaches first through a trace with an assumption is a
  point not proven even where another trace without one exists, the safe side
  for `valid`.
- **Source:** `verdict.ts` `validateKumbukaModel`, `Unproven`, `UnprovenReason`;
  `searchPerformable.ts` `deliveringStep`, `uncheckedError`. Tests:
  `verdict-unproven.test.ts` (one per reason: "a sub-process without k:max:
  ...", "only through an assumption: ...", "in a model without deadlock: ...",
  "a deadlock reached only through an act on it: ...", "an accepting marking
  reached only through an act on it: ...", "makes every answer never unproven:
  ...", "gives no defect for a dead call and for no accepting marking there,
  which it gives without the finding", "gives no such point where the model
  has no distribution", and "one
  reached without an assumption beside ones with: a defect and points not
  proven at once").
- **Spec:** M 11.3 ("What it proves never happens does not happen in the
  system. What it proves reachable is reachable for some choice of times,
  inputs and values"; rules 1 and 2 of "Distributions"); the order, reading dd.

## V5 What a witness trace rests on

- **Statement:** Every witness trace in the answers carries `restsOn`, the list
  of what it rests on besides the runs of the fork: `assumption` where it holds
  an assumption (`docs/facts/search.md` S8), `unchecked-error-event` where one of
  its acts addresses an unchecked error event, or, for the answer about an
  unchecked error event itself, always. An empty list means it rests on
  neither. An answer without a witness trace carries no `restsOn`.
- **Source:** `verdict.ts` (`restsOn`, `VerdictAnswers`). Tests:
  `verdict-unproven.test.ts` "in a model without deadlock: unproven, and the
  answers that rest on it are marked"; `verdict-defects.test.ts` "deadlock:
  ...".
- **Spec:** M 11.3; the order, reading dd ("an unproven result must never look
  like a proven one").

## V6 The verdict and the exit (reading ee)

- **Statement:** `verdict` is `defect` where there is at least one defect, else
  `unproven` where there is at least one point not proven, else `valid`.
  `kumbuka-dcr validate` exits with 1 for `defect` and with 0 for `valid` and
  for `unproven`, then with a line per point on stderr; with 2 for a mistake of
  the input (V9), without a verdict on stdout. Whoever reads the verdict
  decides by `verdict`, not by the exit alone: exit 0 does not tell `valid`
  from `unproven`. The reason: BK 8 asks exit 0 for every valid corpus model,
  and `repetition-until` is valid (M 7.6, an end date instead of a maximum) and
  complete under no limit; a separate exit for `unproven` would make a valid
  corpus model red.
- **Source:** `verdict.ts` `decide`; `caseCli.ts` `validate`. Tests:
  `verdict-cli.test.ts` "a valid model: ...", "an unproven model: exit 0, with a
  line per point not proven on stderr", "a model with a defect: ...", "a model
  the import refuses: ...", and describe "exit 2, a mistake of the input".
- **Spec:** BK 8 (V4: "exit code 0 for a valid model and not 0 for a model with
  a defect"); fork specification 3 (E6); M 7.6; the order, reading ee.

## V7 No Kumbuka model (reading ff)

- **Statement:** A file the import takes in mode `upstream` (no root declaration
  of the Kumbuka namespace) gets no verdict: `validateKumbukaModel` returns
  `{ ok: false, message }`, and `kumbuka-dcr validate` exits with 2, nothing on
  stdout. A file the import refuses, in either mode, is `defect` with the
  findings of the import (kind `import`); `answers` and `unproven` are `null`.
- **Source:** `verdict.ts` `validateKumbukaModel`, `VerdictResult`. Tests:
  `verdict-cli.test.ts` "a file without the Kumbuka root gets no verdict", "a
  model the import refuses: a verdict with the findings of the import on
  stdout"; `verdict-defects.test.ts` "import: ...".
- **Spec:** fork specification 1 (a graph without the Kumbuka root behaves as
  in the original); the order, reading ff.

## V8 The form of the JSON

- **Statement:** `verdictJson(verdict)` writes the verdict with `sortedJson`
  (`caseFile.ts`, the writer of the trace of `kumbuka-dcr run`): keys sorted by
  code point, two spaces, a newline at the end, members whose value is
  undefined left out. The object `kumbuka.validator-verdict/1` has exactly
  these fields:
  - `format`: the string `kumbuka.validator-verdict/1`;
  - `verdict`: `valid`, `unproven` or `defect` (V6);
  - `options`: `stateLimit` and `instanceLimit`, the limits given to the search
    (the defaults where none is given); they stand there also where nothing
    was searched (import or start refused);
  - `defects`: a list, empty where there is none; each with `kind` (`import`,
    `start`, `rule`, `call-dead`, `deadlock`, `never-accepting`), `id`, and
    `message`, an English sentence that begins with `<id>: `; and what the
    finding carries: for `import` `line`, `column`, `element`, `limit`,
    `expression`, `relations`, `expressions` where the import gives them
    (`docs/facts/import.md`); for `start` `relation`, `source`, `target`,
    `variable` where given (`docs/facts/execution.md` X13); for `rule` `model`
    and `event`, `subProcess`, `relation`, `variable` where given
    (`docs/facts/rules.md` R-F1); for `call-dead` `model`, `call` and `event`
    (`k:id`s); for `deadlock` `witness`; `never-accepting` carries nothing more;
  - `unproven`: `null` where nothing was searched, else a list (V4); each with
    `reason`, `message`, `answers`, and `limits`, `witness`, `restsOn`, `model`,
    `event`, `relation` where the reason gives them;
  - `answers`: `null` where nothing was searched, never empty lists that look
    like a result; else `complete`, `limits`, `states`, `deadlockFree`
    (`true`, `false` or `"undetermined"`), `deadlocks` and `stuck` (lists of
    `{ witness, restsOn }`), `events` (per atomic event `event` its portal
    identifier, `model`, `id` its `k:id`, `reachable`, and where reachable
    `witness`, `acted` and `restsOn`), `deadEvents` (portal identifiers), and
    `accepting` (`reachable`, and where reachable `witness` and `restsOn`), as
    `docs/facts/search.md` S7, S8, S10 give them.

  A witness trace (`Witness` of `searchTypes.ts`, `docs/facts/search.md` S8
  for what it means) has exactly these fields:
  - `start`: an object from the name of a variable (its `k:name`) to its start
    value, a scalar: a `bool` a boolean, an `int` a number, an `enum` the key of
    its value as a string (`RunValues` of `runTypes.ts`); empty where the run
    starts without start values;
  - `acts`: a list, in the order played, of objects with `event`, the instance
    address of the event acted on (M 4.4), and `values` where the act gives
    values, an object of the same form as `start` (`RunAct` of `runTypes.ts`;
    `x` for the variable `<k:id of the event>.x`, else the full `k:name`);
  - `assumptions`: a list, empty where the trace rests on no free reading, of
    objects with `act` (the index of the act in `acts`, or the number of acts
    for the state the trace ends in), `variable` (the `k:name` of the counter
    read freely), `instance` (the address of the instance that holds it),
    `relation` (the relation whose guard reads it, as declared), `value` (the
    scalar assumed) and `actual` (the scalar the run holds there, or `null`
    for a gap) (`Assumption` of `searchTypes.ts`);
  - `replayable`: a boolean, `true` exactly where `assumptions` is empty.

  The verdict holds no file path, no time and no host name; the same bytes and
  limits give the same output on every run.

  The verdict over `verdict-base.xml` (exit 0):

  ```json
  {
    "answers": {
      "accepting": {
        "reachable": true,
        "restsOn": [],
        "witness": {
          "acts": [
            {
              "event": "a"
            }
          ],
          "assumptions": [],
          "replayable": true,
          "start": {}
        }
      },
      "complete": true,
      "deadEvents": [
        "m",
        "z"
      ],
      "deadlockFree": true,
      "deadlocks": [],
      "events": [
        {
          "acted": true,
          "event": "a",
          "id": "a",
          "model": "",
          "reachable": true,
          "restsOn": [],
          "witness": {
            "acts": [
              {
                "event": "a"
              }
            ],
            "assumptions": [],
            "replayable": true,
            "start": {}
          }
        },
        {
          "acted": true,
          "event": "k",
          "id": "k",
          "model": "",
          "reachable": true,
          "restsOn": [],
          "witness": {
            "acts": [
              {
                "event": "k"
              }
            ],
            "assumptions": [],
            "replayable": true,
            "start": {}
          }
        },
        {
          "event": "m",
          "id": "m",
          "model": "",
          "reachable": false
        },
        {
          "event": "z",
          "id": "z",
          "model": "",
          "reachable": false
        }
      ],
      "limits": [],
      "states": 4,
      "stuck": []
    },
    "defects": [],
    "format": "kumbuka.validator-verdict/1",
    "options": {
      "instanceLimit": 3,
      "stateLimit": 50000
    },
    "unproven": [],
    "verdict": "valid"
  }
  ```

  The verdict over `verdict-base.xml` with the response `k -> m` (exit 1; stderr
  `defect: deadlock: a run reaches a state ...`):

  ```json
  {
    "answers": {
      "accepting": {
        "reachable": true,
        "restsOn": [],
        "witness": {
          "acts": [
            {
              "event": "a"
            }
          ],
          "assumptions": [],
          "replayable": true,
          "start": {}
        }
      },
      "complete": true,
      "deadEvents": [
        "m",
        "z"
      ],
      "deadlockFree": false,
      "deadlocks": [
        {
          "restsOn": [],
          "witness": {
            "acts": [
              {
                "event": "k"
              }
            ],
            "assumptions": [],
            "replayable": true,
            "start": {}
          }
        }
      ],
      "events": [
        {
          "acted": true,
          "event": "a",
          "id": "a",
          "model": "",
          "reachable": true,
          "restsOn": [],
          "witness": {
            "acts": [
              {
                "event": "a"
              }
            ],
            "assumptions": [],
            "replayable": true,
            "start": {}
          }
        },
        {
          "acted": true,
          "event": "k",
          "id": "k",
          "model": "",
          "reachable": true,
          "restsOn": [],
          "witness": {
            "acts": [
              {
                "event": "k"
              }
            ],
            "assumptions": [],
            "replayable": true,
            "start": {}
          }
        },
        {
          "event": "m",
          "id": "m",
          "model": "",
          "reachable": false
        },
        {
          "event": "z",
          "id": "z",
          "model": "",
          "reachable": false
        }
      ],
      "limits": [],
      "states": 3,
      "stuck": []
    },
    "defects": [
      {
        "id": "deadlock",
        "kind": "deadlock",
        "message": "deadlock: a run reaches a state in which it has not ended and nothing may be performed, by a witness trace without assumption and without an act on an unchecked error event",
        "witness": {
          "acts": [
            {
              "event": "k"
            }
          ],
          "assumptions": [],
          "replayable": true,
          "start": {}
        }
      }
    ],
    "format": "kumbuka.validator-verdict/1",
    "options": {
      "instanceLimit": 3,
      "stateLimit": 50000
    },
    "unproven": [],
    "verdict": "defect"
  }
  ```
- **Source:** `verdict.ts` `Verdict`, `verdictJson`; `caseFile.ts` `sortedJson`.
  Tests: `verdict-cli.test.ts` "a valid model: the verdict on stdout, keys
  sorted, nothing on stderr", "prints the same bytes on two runs";
  `verdict-defects.test.ts` "import: ..." and "start: ..." (`answers` and
  `unproven` null); `verdict-unproven.test.ts` (the pointers).
- **Spec:** fork specification 3 (E6: "prints a JSON verdict (defects, answers,
  witness traces)"); the order, point 3.

## V9 The command line `kumbuka-dcr validate`

- **Statement:** `yarn workspace dcr-engine kumbuka-dcr validate <model.xml>
  [--state-limit <n>] [--instance-limit <n>]` (the same entry `kumbuka-dcr` of
  `dcr-engine/package.json` and the same function `kumbukaDcr` as `run`) reads
  the file, writes `verdictJson` on stdout and on stderr one line per defect
  (`defect: <message>`) and per point not proven (`unproven: <message>`), each
  followed by ` (model <prefix>)` where it names a called model. The options
  stand before or after the model, each at most once, its value the next
  argument, a positive integer in decimal digits without a leading zero and
  within the safe integers. A mistake of the input exits with 2, stdout empty,
  and a line `input: ...` on stderr: a file that cannot be read, a file without
  the Kumbuka root (V7), not exactly one argument that is no option, an
  argument beginning with `--` that is not one of the two options (also
  `--state-limit=<n>`), an option given twice, and a value that is no such
  integer or is missing; for the argument mistakes the usage follows. The usage
  names both commands. `kumbuka-dcr run` behaves as before
  (`docs/facts/cases.md` K9), except that its usage text has the second line.
- **Source:** `caseCli.ts` `kumbukaDcr`, `validate`, `USAGE`;
  `dcr-engine/scripts/kumbuka-dcr.ts`. Tests: `verdict-cli.test.ts` (exit 0,
  exit 1, each mistake of the input with exit 2, the limits it is given, the
  usage, and the script once as a process with exit 0, 1 and 2);
  `case-cli.test.ts` unchanged except the test of the usage.
- **Spec:** BK 8 (V4); fork specification 3 (E6); the order, point 4.

## V10 What a verdict means, and what it does not

- **Statement:** `valid` means: the import and the start accept the model, no
  rule finding, the search is complete, no deadlock, an accepting marking is
  reachable through a trace that rests on nothing, no call event and no return
  of V2 is dead, no unchecked error event, and no finding `rule-r9` in a
  document with a distribution. What the search proves never happens does not
  happen in the system; what it proves reachable is reachable for some choice
  of times, inputs and values (M 11.3). It does not mean:
  - that a run can end from every state it reaches: the search answers whether
    some run reaches an accepting marking, not whether one can be reached from
    every state; a run that from some state can never end without being in a
    deadlock (always something performable, never accepting) is not found
    (Grenze of the order; no answer of M 11.1);
  - that a guard is never undecided: a `stuck` state stands in the answers and
    is no defect (M 5.5);
  - that properties of concrete times hold: the search knows no time
    (`docs/facts/search.md` S13);
  - that the `search` expectations of the corpus are met: the verdict does not
    read them; `measure-verdict` compares them (V12).

  `unproven` means: no defect was found, and at least one statement of V4 is
  not proven; it is neither valid nor a defect. `defect` names what is wrong;
  a model with a defect may have further defects and points not proven beside
  it.
- **Source:** `verdict.ts`; `docs/methodology/facts.md` E5.1, E6.1. Tests: those
  of V3 and V4.
- **Spec:** M 11.1, 11.3, 5.5; the engine concept, requirement 7; the order,
  point 7 and Grenze.

## V11 Identifiers from the document

- **Statement:** Names such as `constructor` and `toString` as the name of a
  call, an event or a variable do not bring the verdict down: the verdict looks
  names up in `Map`s and through own properties (`ownValue`), and `sortedJson`
  writes the start values the search gives as an object without prototype.
- **Source:** `verdict.ts`, `deadCalls.ts`. Tests:
  `verdict-hostile-ids.test.ts` "as steps, codes, blocks and a variable written
  by no event: a verdict, the start value in the JSON", "as the name of a call
  in a call, whose return is dead".
- **Spec:** `docs/facts/import.md` I13; the order, point 6.

## V12 The measurement over the corpus

- **Statement:** `yarn measure-verdict <spec checkout>` (from `dcr-engine/`,
  `dcr-engine/scripts/measure-verdict.ts`) runs the command line
  `kumbuka-dcr validate` (`caseCli.ts` `kumbukaDcr`, called as a function) with
  the default limits on every `*.xml` that is no `*.canonical.xml` of
  `design/process-corpus/v2/models/` and `design/process-corpus/v2/measurement/`,
  read where it lies, takes the verdict from its stdout and the exit it gives,
  and prints one row per file (verdict, exit, the `id`s of the defects, the
  reasons of the points not proven, complete, states, the `k:id`s of the dead
  events, the number of witness traces, of those with assumptions, and of those
  whose replay with `replayWitness` failed; every trace without assumptions is
  replayed, and counted replayed only where `replayWitness` succeeds; a file
  whose second import, for the replay, is refused while it has traces without
  assumptions replays none, and its row is not as expected, with the error
  named; and the comparison with `search`), the failed replays, the replays
  not run, the witness
  traces with assumptions by file and answer, every entry of `search` not
  equal or not decided with file, entry, expectation, observation and limit,
  then the sums per folder. A file that cannot be read or is no Kumbuka model
  is a row with its reason.

  The comparison: each entry of the field `search` of the `.expected.json`
  beside a file is held against the answers of the verdict and is equal, not
  equal or not decided. `deadlock` `reachable` is equal where at least one
  deadlock is found (each with its witness trace), `deadlock` `none` where none
  is found and the search is complete; `accepting` `reachable` where an
  accepting marking (a state in which the run has ended) is reachable, with its
  witness trace, `accepting` `none` where it is not and the search is complete;
  `event` `reachable` where an atomic event is reachable, with its witness
  trace, whose instance address without ordinals (the `k:id`s of the
  sub-processes that hold it, from the outermost, then its own `k:id`, joined
  by `/`) is the `event` of the entry, `event` `dead` where no such event is
  reachable and the search is complete. An answer found against `none` or
  `dead` (with or without a witness trace), one found without a witness trace
  against `reachable`, and none found in a complete search against
  `reachable`, is not equal; an answer `reachable` asks for the witness trace
  (M 11.1; the order, point 2), so one reached without it is a deviation,
  complete search or not. Where the search is not complete and has not reached
  the answer at all, the entry is not decided, with the limits reached as the
  reason, for `reachable` as for `none` and `dead`: an answer "undetermined" is
  never counted equal (reading z). An entry of a file that is not searched, whose
  `event` names no atomic event of the model, or that has no known form, is not
  equal. The script translates no expectation and reads none otherwise. As
  expected: in `models/` exit 0 without a defect; in both folders a verdict, no
  failed replay, no import for the replay refused and no entry not equal. Exit
  1 when a row is not as expected or is an input error; else 3 when an entry is
  not decided; 2 when a folder is missing or empty, or the arguments are not
  `<spec checkout> [--state-limit <n>]`; else 0. That an entry `reachable`
  which the incomplete search has not reached at all is not decided, and the
  exit 3, are choices of this implementation: the order names the class "not
  decided" for `none` and `dead` and demands an exit other than 0 only for an
  entry not equal; an entry not decided is never counted equal and never
  gives exit 0. Corrected in the follow-up of the acceptance, against the
  script at commit `902bde717378c9443a54fa05541f6c7bdd030f39` (before: "That an entry `reachable` without a witness trace in an incomplete
  search is not decided (and not "not equal") ..."), which contradicted the
  script. Not part of CI and not a test; the comparison was shown red on two
  probes in a working copy of the corpus that are not committed (the order,
  red probes a and b): `accepting` of `models/call.expected.json` set to
  `none` gave `search not equal: models/call.xml: accepting expected none,
  observed accepting marking reachable with a witness trace` and exit 1;
  `event z` of `measurement/G0-dead.expected.json` set to `reachable` gave
  `search not equal: measurement/G0-dead.xml: event z expected reachable,
  observed event z not reachable, search complete` and exit 1.

  Measured at corpus commit `37ec9da96ed04312f0ee603e44372f4125410740`, with
  `measurement/G2.xml`, which is not checked in, written into the working copy
  by `python3 design/process-corpus/v2/measurement/make_measurement.py --out
  <dir>` and copied from `<dir>/measurement/` (276607 bytes, SHA-256
  `c08e1f2551cbc8323d36d545fe69162398cbde5ee25caf47d47d5de55660176b`, as its
  `.expected.json` names it); exit 3:
  - `models/`: 61 files (every `*.xml` that is no `*.canonical.xml` in the
    folder, each with its `.expected.json` carrying `search`; the order of the
    acceptance names 58, the folder holds 61 at this commit, and all 61 are
    measured), every one exit 0, no defect, no dead call; 56 `valid`;
    5 `unproven` with the limit `states` (50000 states:
    `catcher-aborting-checked-quorum.xml`,
    `catcher-non-aborting-checked-quorum.xml`, `checked-step-quorum.xml`,
    `checked-step-quorum-threshold.xml`) or `instances` (75 states:
    `repetition-until.xml`). 791 witness traces, 6 of them with assumptions
    (reading w), one each, at the answer for the event `v/more`:
    `catcher-aborting.xml`, `catcher-non-aborting-distribution.xml`,
    `distribution-call.xml`, `distribution-parallel.xml`,
    `distribution-sequential.xml`, `event-on-distribution.xml`; 785 replayed,
    0 failed. Dead events, no defect: `antwort` (`barrier-choice.xml`,
    `barrier-choice-time.xml`, `barrier-choice-extend-0.xml`),
    `verteilen/2/done` (`block-end.xml`), `verzweigen/2/done`,
    `verzweigen/done`, `ende` (`end-in-branch.xml`), `pruefen/o/o1/done`
    (`end-in-strand.xml`), `pruefen/o/o2/done` (`step-fail.xml`). `search`: 61
    files with the field, 239 entries, 236 equal, 0 not equal, 3 not decided:
    `event eskalieren` `reachable` in `catcher-aborting-checked-quorum.xml`,
    `catcher-non-aborting-checked-quorum.xml` and `checked-step-quorum.xml`,
    each undetermined with the limit `states`.
  - `measurement/`: 12 files; `G0.xml` and `G0-dead.xml` `valid` (exit 0), the
    other 10 `defect` (exit 1): `G0-deadlock.xml` with `deadlock` and
    `never-accepting`; every `G1*` and `G2*` with
    `rule-imported-platform-event`, the four flat graphs with `rule-r11` as
    well (their `<blk>/spawn` carries no spawn relation and `sys.<blk>.completed`
    is not declared, rule L8 of the corpus for flat graphs), and
    `G1-deadlock.xml` (2 deadlocks) and `G1-deadlock-flat.xml` (6 deadlocks)
    with `deadlock` and `never-accepting`. Every file is searched (the start
    refuses none); `G2.xml` and `G2-flat.xml` are not complete (limit
    `states`, 50000 states). 245 witness traces, 0 with assumptions, 245
    replayed, 0 failed. `search`: 12 files, 20 entries, 16 equal, 0 not equal,
    4 not decided: `deadlock` `none` and `accepting` `reachable` of `G2.xml`
    and `G2-flat.xml`, each undetermined with the limit `states`. The seven
    entries not decided were measured again with higher state limits (V15);
    they stay not decided.

  The 2 deadlocks of `G1-deadlock.xml` and the 6 of `G1-deadlock-flat.xml` are
  right, and they are the deadlocks of these graphs that BK 8, row V4, asks to
  be reported ("the deadlock ... graphs of the measurement ... are reported").
  A deadlock is a run that has not ended and in which no address is
  performable (reading y in its corrected wording, built into the search,
  `docs/facts/search.md` S7): an activity that is executed and not pending
  again does not count (M 2: "Due means executable and pending"; M 7.2), so
  after `s1` and `s1/done` nothing is performable. Decided so by the
  commissioner of this acceptance; the sentence of the order of this
  acceptance that read a deadlock as "nothing executable", with `s1` staying
  executable, is withdrawn, and the prose sentence of the README of the corpus
  is corrected apart from this change. The entries `search` of both graphs
  (`accepting` `none`, `event l/start` `dead`) are equal and stay; the code is
  unchanged. Source: `searchKumbukaModel` and `searchPerformable.ts`
  `performable` (S7); spec: M 2, 7.2.

  Stand of then, at corpus commit `27f049268be8e7ed3ae7c0257843bd09b930e6e6`
  (commit `e1d21f1a9c8d96f94bcad99bafb1ca42846a946a`, before the comparison was
  built): 44 files in `models/`, 41 `valid`, 3 `unproven`, 544 witness traces,
  4 with assumptions; in `measurement/` the 9 files `G1*` and `G2*` not
  searched, refused by the start with `start-system-variable`; no
  `.expected.json` of either folder carried a field `search`, and the script
  reported a field `search` as "not compared". The two quorum models did not
  become complete under any state limit that measurement could reach (above
  500000 and above 1000000 states, ended by memory). The default limits are
  unchanged.
- **Source:** `dcr-engine/scripts/measure-verdict.ts` (`compare`,
  `addressWithoutOrdinals`, `readSearch`); the entry `measure-verdict` in
  `dcr-engine/package.json`, unchanged. Guard: none; the corpus is read where it
  lies.
- **Spec:** BK 7 (rows `models/` and `measurement/`: `search`), 8 (V4: "the CLI
  prints a verdict for every corpus model of C1 and C2, with exit code 0 for a
  valid model and not 0 for a model with a defect, and its answers equal the
  `search` expectations of every model that names them"); M 4.4 (instance
  addresses), 11.1, 11.3; the order of the acceptance of V4 against C2, points
  2, 3 and 5.
- **Commit:** `e32b48f8ba894dc905cddd05372b0874500fd106` (the comparison) and `5ae182abf01981b211270c4cf423264ffa4a9469` (the witness trace required for `reachable`, any answer reached counted against `none` and `dead`, a refused import for the replay counted as a failed replay; measured again there with the same output), and `902bde717378c9443a54fa05541f6c7bdd030f39` (replayed counted by successful replays, a refused import for the replay an error of the row, the option `--state-limit`; the measurement with the default limits again, byte-equal).

## V13 What the verdict does not do

- **Statement:** The verdict does not read the `search` expectations of the
  corpus; `measure-verdict` compares its answers with them (V12). It does not
  refuse a version when it is put into force and runs in no container (that is
  the service's, M 11.2); it does not check whether a run can still end from
  every state it reaches (V10). It does not change the default limits.
  Corrected at commit `e32b48f8ba894dc905cddd05372b0874500fd106` (before: "The
  verdict does not compare the answers with `search` expectations of the
  corpus (no corpus model carries them at the measured commit, V12)").
- **Source:** the absence of these in `dcr-engine/src/kumbuka/`. No test.
- **Spec:** the order, section "Grenze".

## V14 The criteria of stage V4 that no corpus file measures

- **Statement:** Each statement of the acceptance of stage V4 (BK 8) that the
  measurement over the corpus (V12) does not carry is carried by a test of
  `dcr-engine/test/kumbuka/`, green at commit
  `5ae182abf01981b211270c4cf423264ffa4a9469` and again at
  `902bde717378c9443a54fa05541f6c7bdd030f39`; no test was added for this:
  - a distribution explored with zero, one and two instances:
    `search-distribution.test.ts` "reaches the end with zero, one and two
    instances, never holds a third, and gives sys.v.length 0, 1 and 2 only";
  - two deadlocks, each reachable only through a different value of the same
    write the checker cannot compute, both reported: `search-free-write.test.ts`
    "reports both deadlocks, through p.wahl = 1 and through p.wahl = 2, with
    traces that replay";
  - two deadlocks, each needing a different value read from a distribution,
    both reported: `search-distribution.test.ts` "reports both deadlocks, w1
    through sys.v.length = 3 and w2 through sys.v.length = 2, with the readings
    as assumptions";
  - a deadlock that needs two instances of a sub-process spawned by a spawn
    relation, not a distribution: `search-spawn.test.ts` "reports the deadlock
    of two instances of s with k:max 2", with its control "reports no deadlock
    with k:max 1";
  - for one graph each, reachability of an event and of an accepting marking:
    `search-answers.test.ts` "finds no deadlock in a, b with pre(a, b): a and b
    reachable, z dead, an accepting marking reachable" and "finds the deadlock
    the condition b -> a adds, in the initial state: a and b dead, no accepting
    marking"; on the corpus, V12;
  - relations that make a call or its return dead are refused (FORMAT 16.1 T6):
    `verdict-calls.test.ts` "a relation that makes <b> dead: a defect for c and
    for c/return, and for the call d in the section that never starts" and "a
    relation that makes only <b>/return dead: one defect, for c/return", with
    the exit 1 of a defect in `verdict-cli.test.ts` "a model with a defect: the
    verdict on stdout, a line per defect on stderr"; on a copy of
    `models/call.xml` outside the repository with the relation
    `exclude erfassen -> pruefung` added, `kumbuka-dcr validate` printed
    `defect: rule-call-dead: the call event pruefung of the call pruefung is
    dead: the search is complete and no run reaches it` and exited 1 (the
    unchanged model: exit 0);
  - an open test with an empty positive part searched and answered (fork
    specification 2): `search-open-test.test.ts` "passes where an accepting
    marking is reachable, with a trace that replays" and "fails where no
    accepting marking is reachable".
- **Source:** the tests named; `yarn workspace dcr-engine test` (564 tests, 0
  failed).
- **Spec:** BK 8 (V4); M 11.1, 11.3; FORMAT 16.1 (T6); fork specification 2;
  the order of the acceptance of V4 against C2, point 4.
- **Commit:** `e32b48f8ba894dc905cddd05372b0874500fd106` (the comparison) and `5ae182abf01981b211270c4cf423264ffa4a9469` (the witness trace required for `reachable`, any answer reached counted against `none` and `dead`, a refused import for the replay counted as a failed replay; measured again there with the same output).

## V15 The entries not decided, measured again with higher state limits

- **Statement:** The seven entries of `search` that the measurement with the
  default limits leaves not decided (V12) were measured again with the state
  limit raised explicitly, at 200000, 1000000 and 2000000 states, at most 15
  minutes per file and stage. The default limits and the main measurement of
  V12 are unchanged; the limit is handed to `kumbuka-dcr validate` as its
  option `--state-limit` by the option of the same name of `measure-verdict`,
  and nothing else changes (no search strategy, no semantics). Per file a tree
  outside the repository held the file with its `.expected.json`, copied from
  the corpus at `37ec9da96ed04312f0ee603e44372f4125410740` (`G2.xml` written
  by `make_measurement.py --out`), and, because the script measures two folders
  that must hold a file, `measurement/G0.xml` or `models/step-sequence.xml`
  beside it; those two are measured as in V12 and do not count here. One file
  at a time, from `dcr-engine/`:

      NODE_OPTIONS=--max-old-space-size=7000 timeout 900 ../node_modules/.bin/vite-node scripts/measure-verdict.ts <tree> --state-limit <n>

  The heap of 7000 MB is what the container the measurement ran in allows
  (8 GiB of memory in all); it is an option of Node, not of the fork. Results
  (wall time of the whole run; "not decided" with the reason "undetermined,
  search not complete (limit states)"):

  | file | entries | 200000 | 1000000 | 2000000 |
  |---|---|---|---|---|
  | `models/checked-step-quorum.xml` | `event eskalieren` `reachable` | 200000 states, 32 s, not decided | aborted, out of memory after 124 s | aborted, out of memory after 107 s |
  | `models/catcher-aborting-checked-quorum.xml` | `event eskalieren` `reachable` | 200000 states, 29 s, not decided | aborted, out of memory after 121 s | aborted, out of memory after 105 s |
  | `models/catcher-non-aborting-checked-quorum.xml` | `event eskalieren` `reachable` | 200000 states, 29 s, not decided | aborted, out of memory after 115 s | aborted, out of memory after 109 s |
  | `measurement/G2.xml` | `deadlock` `none`, `accepting` `reachable` | 200000 states, 65 s, both not decided | aborted, out of memory after 81 s | aborted, out of memory after 81 s |
  | `measurement/G2-flat.xml` | `deadlock` `none`, `accepting` `reachable` | 200000 states, 307 s, both not decided | aborted, out of memory after 139 s | aborted, out of memory after 149 s |

  At 200000 the script ended with exit 3 each time, its row of the file
  `no (states)`, 200000 states, no entry not equal, no failed replay (30, 30,
  23, 81 and 47 witness traces), and for each entry a line such as
  `search not decided: models/checked-step-quorum.xml: event eskalieren
  expected reachable, observed undetermined, search not complete (limit
  states)`. At 1000000 and 2000000 every run ended with exit 134 and
  `FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed -
  JavaScript heap out of memory` before the limit was reached and before a row
  was printed; no run reached the 15 minutes. So every one of the seven entries
  stays not decided, the highest state limit measured to the end being 200000;
  at 1000000 and 2000000 the search was ended by memory, not by the limit or
  the time. A first pass at 200000 that ran the five files side by side gave
  the same results with longer wall times (70 to 681 s); the times above are
  from a second pass, one file at a time.
- **Source:** `dcr-engine/scripts/measure-verdict.ts` (`--state-limit`, handed
  to `caseCli.ts` `kumbukaDcr`); no test; the corpus is read from copies
  outside the repository.
- **Spec:** M 11.3 (at a limit no "never", only undetermined); the order of
  the acceptance of V4 against C2, point 5, and its follow-up, point 4.
- **Commit:** `902bde717378c9443a54fa05541f6c7bdd030f39`.
