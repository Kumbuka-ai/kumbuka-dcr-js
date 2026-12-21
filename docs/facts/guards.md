<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Guards: grammar, rules, evaluation

Facts about how the fork reads and evaluates the guards of a Kumbuka model
(FORMAT 5.2, 5.3, 10b, 14 step 4; M 4.3). Format: `docs/facts/README.md`.
**Commit** of every fact: `827298bcaf620f20fa97ed3fbd18fd1c23a3f400`.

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
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `LEXEME` (line 48), `Parser`
  (line 75), `parseKumbukaGuard` (line 249). Tests:
  `test/kumbuka/guards-import.test.ts` "G1 refuses a tab ..." (line 79), "G1
  refuses a line break ..." (line 83), "G1 refuses syntax outside the grammar"
  (line 103); `test/kumbuka/guards-evaluate.test.ts` "accepts trailing spaces
  ..." (line 155).
- **Spec:** FORMAT 10b; M 4.3.

## G-F2 Depth and negation

- **Statement:** A guard nests at most 32 parentheses deep (`MAX_GUARD_DEPTH`);
  parentheses around a guard and around a sum both count; 33 refuse (`G1`,
  "nested deeper than 32 parentheses"). Any number of `!` is allowed; negations
  are counted, not recursed into.
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `MAX_GUARD_DEPTH` (line 43),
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
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, lines 139 (`G1v`), 187 (`G1i`),
  189 and 211 (`G1e`), 240 (`G1b`); `dcr-engine/src/kumbuka/model.ts`,
  `checkGuards` (line 302). Tests: `guards-import.test.ts` lines 65 to 166, one
  refused probe per rule in a Kumbuka model; `guards-evaluate.test.ts` "refuses
  with the rule and the message check.py gives" (line 140).
- **Spec:** FORMAT 10b (last paragraph), 14 step 4; check.py `GUARD_RULES`.

## G-F4 What a guard may read: its graph, the graphs around it, its own model

- **Statement:** A guard reads only variables declared in its own graph or in a
  graph enclosing it within the same model. The variable of a sub-process is
  not visible in the graph around it (it exists per instance). An embedded
  model is a model of its own: after its graph is placed at the section of the
  call, its guards see none of the caller's variables, and the caller's guards
  none of its variables. Each model is checked on its own, before placing.
  **Deviation from check.py:** check.py collects the variables of every
  `dcrgraph` above the expression in the document, which for an embedded model
  includes the root graph of the caller, so check.py accepts a guard of an
  embedded model that reads a caller's variable; the fork refuses it (`G1v`), as
  FORMAT 10b ("within the same model") and 10a (an embedded model is a complete
  model) say.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `checkGuards` (line 302), called
  per model in `buildGraph` (lines 557, 570). Tests: `guards-import.test.ts`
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
  mention). For a relation of a model placed at a call the variables are
  renamed with the prefix of the placement, so they are the keys of
  `graph.kumbuka.variables`. The engine of dcr-js does not see the guard
  (`guardMap` stays unset): what a guard does to a relation is stage V2.
- **Source:** `dcr-engine/src/kumbuka/types.ts`, `DeclaredRelation`;
  `dcr-engine/src/kumbuka/guards.ts`, `ParsedGuard` (line 30),
  `renameGuardVariables` (line 261); `dcr-engine/src/kumbuka/model.ts`, `place`
  (line 472). Tests: `guards-import.test.ts` "hangs the parsed guard at every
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
  from `dcr-engine` and called by nothing in the engine.
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `evaluateKumbukaGuard` (line
  314); `dcr-engine/index.ts`. Tests: `guards-evaluate.test.ts`, the table
  `CASES` (one line per evaluation, every operator once true and once false,
  checked by "covers every operator with a true and a false evaluation", line
  80); `guards-import.test.ts` "evaluates the guards of the imported graph ..."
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
  sums above 2^53 exactly" (line 94), "compares near 10^15 with a sum above it,
  exactly" (line 104), "takes an int as a number or a bigint" (line 110);
  `guards-import.test.ts` line 209 (guard `g4` of the fixture, bound 15 digits).
- **Spec:** FORMAT 5.3 (bounds of at most 15 digits, compared exactly).

## G-F9 A missing or invalid value is reported, not evaluated

- **Statement:** When the assignment has no value (or `undefined`) for a variable
  the guard names, the function evaluates nothing and returns
  `{ ok: false, reason: "missing", missing }` with every such variable, in the
  order of first mention; no default fills the gap and no short circuit hides
  it (`true || x` with `x` missing is reported missing). A value that is not of
  the domain of its variable (a non-boolean for `bool`, an ordinal outside 1 to
  the number of keys for `enum`, a non-integer or a value outside `k:min` to
  `k:max` for `int`) gives `{ ok: false, reason: "invalid", invalid }`. What a
  guard that reads a gap means (M 5.5, undecided) is stage V2.
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `GuardEvaluation` (line 292),
  `evaluateKumbukaGuard`. Tests: `guards-evaluate.test.ts` "reports the missing
  variables and does not evaluate" (line 117), "reports a value outside the
  domain of its variable" (line 129).
- **Spec:** M 4.3, 5.5.

## G-F10 A graph without the root declaration: guards dropped, named in the warning

- **Statement:** A graph without the root declaration goes the unchanged upstream
  path (`docs/facts/import.md`); its guards are not parsed or checked, and the
  upstream path drops them. The import warns with `upstream-guards-dropped`,
  whose `expressions` lists the ids of the expressions the relations name and
  whose message names each with its text. The graph is the upstream result, also
  for a graph with guards and `k:` attributes below the root, and also when a
  guard is outside the subset.
- **Source:** `dcr-engine/src/kumbuka/importProcessModel.ts`, `droppedGuards`
  (line 65). Tests: `guards-import.test.ts` "imports a foreign graph with guards
  and k: attributes below the root with the upstream result and names the
  dropped guards" (line 227), "does not check the guards of a foreign graph ..."
  (line 243); `mode.test.ts`.
- **Spec:** fork specification section 1; M 11.1.

## G-F11 A function call is read as a name

- **Statement:** The grammar has no function call. `f(x) = 1` with `f` no
  declared variable is refused as `G1v` (the name `f` is read as a variable, as
  check.py reads it); `v(1)` with `v` a declared `bool` is refused as `G1`; a name
  with an upper-case letter is refused as `G1` (no token).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `Parser.positive`. Tests:
  `guards-import.test.ts` lines 103 and 115.
- **Spec:** FORMAT 10b; check.py `Guard.unary`.
