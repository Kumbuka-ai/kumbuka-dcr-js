<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Guards: grammar, rules, evaluation

Facts about how the fork reads and evaluates the guards of a Kumbuka model
(FORMAT 5.2, 5.3, 10b, 14 step 4; M 4.3). Format: `docs/facts/README.md`.
**Commit** of every fact:
`52a758064a34770150ffb450afcf495cc5b3c9f6` (first written at
`827298bcaf620f20fa97ed3fbd18fd1c23a3f400`); of G-F6, G-F7, G-F9 and G-F13:
`dbf393de3b655ba0d9bc6d4f955552bcc0e2b21d`.

The reference for meaning and message is `design/process-corpus/format/check.py`
of the specification at commit `e14acaa91e45094675aabe2419b71480ea13bf4e` (class
`Guard`, `check_guards`), read, not copied.

## G-F1 Grammar and tokens

- **Statement:** A guard is parsed by recursive descent over the grammar of
  FORMAT 10b: `guard = disjunction`, `disjunction = conjunction { "||"
  conjunction }`, `conjunction = unary { "&&" unary }`, `unary = "!" unary |
  comparison | "(" guard ")" | "true" | "false" | variable`, `comparison = sum
  relop sum` with `relop` one of `=`, `!=`, `<`, `<=`, `>`, `>=`, `sum = term {
  ("+" | "-") term }`, `term = integer | variable | "(" sum ")"`. A token is one
  of `||`, `&&`, `!=`, `<=`, `>=`, `=`, `<`, `>`, `!`, `(`, `)`, `+`, `-`, a run of
  digits, or a name `[a-z][a-z0-9_]*`; tokens may be separated by any number of
  spaces U+0020 and by nothing else, trailing spaces are dropped. A tab, a line
  break or any other character refuses the guard (`G1`). The descent follows
  check.py step for step, including where it tries a parenthesised guard first
  and falls back to a comparison over a parenthesised sum, so that a guard is
  refused under the same rule with the same message. Measured: 23,473 guard
  strings (random token sequences and generated nested guards over one
  variable of each domain), run through both parsers: rule and message equal
  for all 23,473 (1,658 accepted, 18,752 `G1`, 1,142 `G1v`, 781 `G1b`, 711
  `G1e`, 429 `G1i`); the measurement script is no part of the repository.
  A name is `[a-z][a-z0-9_]*`: of the members of `Object.prototype` only
  `constructor` is one, and it is a variable like any other (G-F12); `toString`,
  `valueOf`, `hasOwnProperty` (upper-case letter) and `__proto__` (leading `_`)
  are no token and refuse the guard (`G1`), as in check.py.
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `LEXEME` (line 50), `Parser`
  (line 93), `parseKumbukaGuard` (line 267). Tests:
  `test/kumbuka/guards-import.test.ts` "G1 refuses a tab ..." (line 79), "G1
  refuses a line break ..." (line 83), "G1 refuses syntax outside the grammar"
  (line 103); `test/kumbuka/guards-evaluate.test.ts` "accepts trailing spaces
  ..." (line 156), "refuses the other names when lexed (G1), declared or not"
  (line 182); `guards-import.test.ts` "refuses toString, __proto__,
  hasOwnProperty and valueOf when lexed (G1)" (line 275).
- **Spec:** FORMAT 10b; M 4.3.

## G-F2 Depth and negation

- **Statement:** A guard nests at most 32 parentheses deep (`MAX_GUARD_DEPTH`);
  parentheses around a guard and around a sum both count; 33 refuse (`G1`,
  "nested deeper than 32 parentheses"). Any number of `!` is allowed; negations
  are counted, not recursed into.
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `MAX_GUARD_DEPTH` (line 45),
  `Parser.deeper`, `Parser.unary`. Tests: `guards-import.test.ts` "G1 accepts 32
  parentheses and refuses 33" (line 89), "G1 accepts any number of negations"
  (line 98).
- **Spec:** FORMAT 10b.

## G-F3 The rules and their identifiers

- **Statement:** Each part of the guard rule is a rule of its own; its
  identifier is the first word of the message of check.py:

  | Rule | Refuses |
  |---|---|
  | `G1` | a guard outside the grammar, a separator other than a space, more than 32 parentheses |
  | `G1v` | a name that is no variable declared in the guard's own graph or a graph enclosing it within the same model (G-F4) |
  | `G1b` | a `bool` variable in a comparison or a sum; it stands alone, negated by `!` |
  | `G1i` | an `int` variable outside a comparison |
  | `G1e` | an `enum` variable outside a comparison, or not alone on its side (parentheses allowed), or compared with anything but integer literals |

  The message is `<rule>: guard <expression id> = <guard as a Python string
  literal>: <reason>`, as check.py writes it. The parser stops at the first
  violation of a guard, so a guard yields one finding.
  A name is declared only by an own entry of the variables in view: `constructor`
  undeclared is `G1v`, never a member of `Object.prototype` (G-F12).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, lines 157 (`G1v`), 205 (`G1i`),
  207 and 229 (`G1e`), 258 (`G1b`); `dcr-engine/src/kumbuka/model.ts`,
  `checkGuards` (line 306). Tests: `guards-import.test.ts` lines 65 to 166, one
  refused probe per rule in a Kumbuka model, and line 269 (`constructor`
  undeclared, `G1v`); `guards-evaluate.test.ts` "refuses with the rule and the
  message check.py gives" (line 141), "refuses constructor as an undeclared
  variable (G1v)" (line 171).
- **Spec:** FORMAT 10b (last paragraph), 14 step 4; check.py `GUARD_RULES`.

## G-F4 What a guard may read: its graph, the graphs around it, its own model

- **Statement:** A guard reads only variables declared in its own graph or in a
  graph enclosing it within the same model. The variable of a sub-process is
  not visible in the graph around it (it exists per instance). An embedded
  model is a model of its own: after its graph is placed at the section of the
  call, its guards see none of the caller's variables, and the caller's guards
  none of its variables. Each model is checked on its own, before placing.
  This is what FORMAT 10b ("within the same model") and 10a (an embedded model
  is a complete model) say, and what `check.py` does at specification commit
  `27f049268be8e7ed3ae7c0257843bd09b930e6e6`: `check_guards` (lines 291-300)
  collects the variables of the `dcrgraph` ancestors of an expression and stops
  at its `k:model`, so it too refuses a guard of an embedded model that reads a
  caller's variable; the corpus at that commit expects `G1v` for it
  (`v2/hostile/content-guard-caller-variable.xml`, measured equal, `import.md`
  I12). At `e14acaa91e45094675aabe2419b71480ea13bf4e`, the reference of this
  file, `check_guards` collected every `dcrgraph` above the expression, the
  caller's included, and accepted such a guard; that deviation is gone.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `checkGuards` (line 306), called
  per model in `buildGraph` (lines 566, 579). Tests: `guards-import.test.ts`
  "G1v refuses the variable of a sub-process read in the main graph" (line
  123), "G1v accepts the variable of the main graph read in a sub-process"
  (line 129), "G1v refuses a variable of the caller read in an embedded model"
  (line 135), "G1v refuses a variable of an embedded model read by its caller"
  (line 141).
- **Spec:** FORMAT 10b, 10a; M 4.3.

## G-F5 Every expression is a guard; findings are collected

- **Statement:** Every `expression` of every graph of a Kumbuka model, embedded
  models included and whether a relation names it or not, is parsed as a guard,
  as check.py checks every `expression`. A guard that breaks a rule refuses the
  model. All findings are collected, each with `rule`, `expression` (its id),
  `relations` (every relation that names it, as `<kind> <source> -> <target>`
  with the identifiers of the model document; empty when none names it) and its
  place (`line`, `column`, `element`). A guard that names a variable whose
  domain the reading refused (`variable-*`, `docs/facts/variables.md`) gets no
  `G1v` finding; the variable finding refuses the model already.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `checkGuards`;
  `dcr-engine/src/kumbuka/types.ts`, `Finding`. Tests: `guards-import.test.ts`
  "collects every guard that leaves the subset ..." (line 168), "checks an
  expression that no relation names" (line 178).
- **Spec:** FORMAT 14 step 4; fork specification section 1 and 3 (E2: a guard
  outside the subset refuses the import).

## G-F6 The parsed guard at its relation

- **Statement:** A relation with a guard carries, next to `expressionId` and the
  text `guard` (`docs/facts/import.md` I8), the parsed guard `parsedGuard`
  (`ParsedGuard`: `text`, the tree `root` of `GuardNode` and `SumNode`, and
  `variables`, every variable it names with its domain, in the order of first
  mention, a record without prototype, G-F12). For a relation of a model placed at a call the variables are
  renamed with the prefix of the placement, so they are the keys of
  `graph.kumbuka.variables`. The engine of dcr-js does not see the guard
  (`guardMap` stays unset); a run of the fork evaluates it at its relation
  (`docs/facts/execution.md` X4, X5, X12).
- **Source:** `dcr-engine/src/kumbuka/types.ts`, `DeclaredRelation`;
  `dcr-engine/src/kumbuka/guards.ts`, `ParsedGuard` (line 30),
  `renameGuardVariables` (line 279); `dcr-engine/src/kumbuka/model.ts`, `place`
  (line 481). Tests: `guards-import.test.ts` "hangs the parsed guard at every
  guarded relation ..." (line 190); `import-graph.test.ts` "keeps the guard text
  and its expression at the relation, and evaluates nothing".
- **Spec:** FORMAT 5.2 (choice F14); M 4.3.

## G-F7 Evaluation

- **Statement:** `evaluateKumbukaGuard(guard, assignment)` evaluates a parsed
  guard over an assignment that gives every variable the guard names a value of
  its domain: a `bool` a boolean, an `enum` the ordinal of its key counted from 1
  in the order of `k:values`, an `int` an integer (`number` or `bigint`). `=` is
  equality, `!=` inequality, `<`, `<=`, `>`, `>=` the integer order, `+` and `-`
  integer addition and subtraction (left-associative), `&&`, `||`, `!` the
  boolean operations, `true` and `false` the constants. The result is
  `{ ok: true, value }` with `value` `true` or `false`. The function is exported
  from `dcr-engine` and called by nothing in the engine. A value is read only
  as an own property of the assignment (G-F12). The operators are evaluated in
  one place, `evaluateNode`, which `evaluateKumbukaGuardOverGaps` (G-F13) uses as
  well; with every value present it gives the two-valued result.
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `evaluateNode` (line 348),
  `evaluateKumbukaGuard` (line 424); `dcr-engine/index.ts`. Tests: `guards-evaluate.test.ts`, the table
  `CASES` (one line per evaluation, every operator once true and once false,
  checked by "covers every operator with a true and a false evaluation", line
  81); "accepts constructor declared as bool ..." (line 192) and "... as int
  ..." (line 208); `guards-import.test.ts` "evaluates the guards of the imported graph ..."
  (line 209). Measured besides: 4,974 evaluations of 1,658 accepted guards over
  random assignments, against an independent translation into Python
  expressions: all equal; the measurement script is no part of the repository.
- **Spec:** M 4.3; FORMAT 5.3 (ordinals), 10b (`=` for equality).

## G-F8 Integers are exact

- **Statement:** Every integer of a guard, literal or value, is evaluated as a
  `bigint`; there is no floating point anywhere in the evaluation. Literals may
  have any number of digits. A sum above 2^53, where a double is no longer
  exact, compares exactly: `x + 9007199254740992 > 9007199254740992` is true for
  `x = 1`, where the same comparison in doubles is false.
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `SumNode` (`integer` as
  `bigint`), `evaluateKumbukaGuard`. Tests: `guards-evaluate.test.ts` "compares
  sums above 2^53 exactly" (line 95), "compares near 10^15 with a sum above it,
  exactly" (line 105), "takes an int as a number or a bigint" (line 111);
  `guards-import.test.ts` line 209 (guard `g4` of the fixture, bound 15 digits).
- **Spec:** FORMAT 5.3 (bounds of at most 15 digits, compared exactly).

## G-F9 A missing or invalid value is reported, not evaluated

- **Statement:** When the assignment has no value (or `undefined`) for a variable
  the guard names, the function evaluates nothing and returns
  `{ ok: false, reason: "missing", missing }` with every such variable, in the
  order of first mention; no default fills the gap and no short circuit hides
  it (`true || x` with `x` missing is reported missing; so for this function,
  not for `evaluateKumbukaGuardOverGaps`, G-F13). A value that is not of
  the domain of its variable (a non-boolean for `bool`, an ordinal outside 1 to
  the number of keys for `enum`, a non-integer or a value outside `k:min` to
  `k:max` for `int`) gives `{ ok: false, reason: "invalid", invalid }`. A value
  the assignment only inherits (from its prototype) counts as missing. What a
  guard that reads a gap means (M 5.5, undecided) is decided by
  `evaluateKumbukaGuardOverGaps` (G-F13).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `GuardEvaluation` (line 309),
  `evaluateKumbukaGuard`. Tests: `guards-evaluate.test.ts` "reports the missing
  variables and does not evaluate" (line 118), `run-guards.test.ts` "leaves
  evaluateKumbukaGuard as it was: every missing variable reported, no short
  circuit (G-F9)", "reports a value outside the
  domain of its variable" (line 130), "accepts constructor declared as bool,
  evaluates it and reports it missing" (line 192, a value only on the prototype
  is missing).
- **Spec:** M 4.3, 5.5.

## G-F10 A graph without the root declaration: guards dropped, named in the warning

- **Statement:** A graph without the root declaration goes the unchanged upstream
  path (`docs/facts/import.md`); its guards are not parsed or checked, and the
  upstream path drops them. The import warns with `upstream-guards-dropped`,
  whose `expressions` lists, graph by graph, the ids of the expressions the
  relations name, and whose message names each with its whole text. The warning
  names the guards of exactly the relations the portal converter reads. It
  reads the document into the object `xml2js` gives the converter
  (`portalObject`: the default options of xml2js 0.6, built the way its parser
  builds it, on the same `sax` in strict mode without namespaces and with its
  default entities) and selects the relations on it as the converter does
  (`modeler/lib/DCRPortalConverter`, `convertCustomToBPMN` lines 428-429,
  `handleSubProcesses` lines 251 and 281, `getRelationType` lines 285-291,
  `handleRelations` lines 296-300): the root graph and, unless
  `subProcesses[0]` of the root is empty, the graph `dcrgraph[0]` of every
  `subProcess` of `specification[0].resources[0].subProcesses[0]` of the root;
  of a graph, every value of `specification[0].constraints[0]` that is not
  empty, that is the first element of each group name, whatever the name; of a
  group, its first key and every element under it, that is every child named
  like the first child of the group, whatever that name is, and no other child.
  So a guarded `response` that is the first child of `conditions` is named, a
  guarded `condition` after an unguarded first `response` in the same group is
  not, and a `templateSpawn` (the converter reads it as `spawn`) is named like
  any relation. A relation with an `expressionId` names the `expression` of that
  id in `specification/resources/expressions` of its own graph, and the same id
  in two graphs is named once per graph with its own text. Relation markup
  anywhere else (under `resources`, in a comment, in CDATA) names nothing; a
  `>` in a value is part of the text. When `portalObject` cannot read the
  document before its root closes, `droppedGuards` gives
  `upstream-guards-unread` and names no expression; that warning reaches the
  caller only when the upstream import succeeds all the same, which the tests
  observe only with an upstream function put in through `options.upstream`. On
  the built-in upstream path the portal converter reads the same document with
  the same `sax` and fails too, so the import ends with `ok: false`,
  `upstream-import` and no warning (the failure result carries no warnings).
  Likewise, where the converter cannot read the relations of the object, it
  refuses the graph, the import fails with `upstream-import`, and no warning is
  given. The graph is the upstream result, also for a graph with
  guards and `k:` attributes below the root, and also when a guard is outside
  the subset.
- **Source:** `dcr-engine/src/kumbuka/importProcessModel.ts`, `portalObject`
  (line 63), `droppedGuards` (line 154, `upstream-guards-unread` lines 158-163),
  `importProcessModel` (warnings lines 223-228, the failure without warnings
  lines 229-235); `upstreamPath.ts`, `upstreamImport` (lines 45-48). Tests: `guards-import.test.ts` "imports
  a foreign graph with guards and k: attributes below the root with the upstream
  result and names the dropped guards" (line 227), "does not check the guards of
  a foreign graph ..." (line 243), "names no expression for relation markup
  inside a comment" (line 312), "names the whole text of an expression with > in
  its value" (line 326), "resolves an expression in the graph of its relation"
  (line 341), "warns that the guards could not be read when the structural
  reading fails" (line 354), "names no expression for relation markup outside
  the constraints of a graph" (line 364), "names no expression for relation
  markup in CDATA under resources" (line 380), "names an expression id of two
  graphs once per graph, each with its own text" (line 393);
  `upstream-warning-selection.test.ts` "names the guard of a response that is
  the first child of conditions" (line 42), "names the guard of a templateSpawn
  under templateSpawns" (line 54), "names no guard of a relation that is not
  named like the first child of its group" (line 73), "fails with
  upstream-import and gives no warning" (line 89, the unclosed root on the
  built-in upstream path; against "warns that the guards could not be read
  when the structural reading fails" of `guards-import.test.ts`, line 354,
  which puts in a succeeding upstream function); `mode.test.ts`.
- **Spec:** fork specification section 1; M 11.1.

## G-F11 A function call is read as a name

- **Statement:** The grammar has no function call. `f(x) = 1` with `f` no
  declared variable is refused as `G1v` (the name `f` is read as a variable, as
  check.py reads it); `v(1)` with `v` a declared `bool` is refused as `G1`; a name
  with an upper-case letter is refused as `G1` (no token).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `Parser.positive`. Tests:
  `guards-import.test.ts` lines 103 and 115.
- **Spec:** FORMAT 10b; check.py `Guard.unary`.

## G-F12 Names are read only as own properties

- **Statement:** Wherever a variable is looked up by its name - the variables a
  guard may read, the variables of a parsed guard, the assignment of an
  evaluation, and every record of the graph keyed by identifiers of the model
  document (`docs/facts/import.md` I13) - only an own entry counts: the records
  are created without prototype (`ownRecord`), the parser collects in a `Map`,
  and every read goes through `ownValue` (`hasOwnProperty`). The keys come from
  input that may be hostile. A variable called `constructor` (the one member of
  `Object.prototype` that is a name of the grammar) is declared, read,
  evaluated and reported missing like any other; undeclared it is `G1v`. A
  variable whose identifier is `__proto__` is held in the graph as an own entry
  (it is no identifier by FORMAT 10b, so a guard cannot name it, G-F1).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `ownValue` (line 57),
  `ownRecord` (line 62), `Parser.variable`, `parseKumbukaGuard`,
  `renameGuardVariables`, `evaluateKumbukaGuard`; `dcr-engine/src/kumbuka/model.ts`,
  `checkGuards`, `emptyGraph` (line 351). Tests: `guards-evaluate.test.ts` lines
  168 to 226; `guards-import.test.ts` lines 259 to 309.
- **Spec:** FORMAT 10b (a name of the grammar is a variable or nothing).

## G-F13 Guards over gaps: three results

- **Statement:** `evaluateKumbukaGuardOverGaps(guard, assignment)` evaluates a
  parsed guard over an assignment in which a variable without a value (absent,
  inherited only, or `undefined`) is a gap. A comparison whose sums read a gap
  is undecided. In `&&`, `||` and `!` an undecided part makes the whole undecided
  unless the result is fixed without it: `&&` with a false part is false, `||`
  with a true part is true, whatever the order of the parts; `!` of undecided
  is undecided. The result is `{ ok: true, value: true | false }`, or `{ ok:
  true, value: "undecided", gaps }` with `gaps` the variables read as gaps in the
  parts that left the result undecided, in the order of the tree, each once. A
  value outside its domain gives `{ ok: false, reason: "invalid", invalid }` as
  in G-F9. The operators are those of `evaluateNode`, shared with
  `evaluateKumbukaGuard` (G-F7), which keeps its behaviour (G-F9).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `GuardDecision` (line 319),
  `evaluateNode` (line 348), `evaluateKumbukaGuardOverGaps` (line 437);
  `dcr-engine/index.ts`. Tests: `test/kumbuka/run-guards.test.ts`, the table
  `CASES` ("guards over gaps: evaluateKumbukaGuardOverGaps"), "reports a value
  outside its domain and evaluates nothing".
- **Spec:** M 5.5, 14.1; engine concept 10.3 ("in `&&`, `||` and `!`, a part
  reading a gap makes the whole undecided unless the result is fixed without
  it", O7.9).
