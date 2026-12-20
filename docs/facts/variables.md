<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Variables: how the fork holds variables and their writers (open point O5)

FORMAT version 3 leaves open how the fork reads `variables` and `writeAccesses`
(FORMAT 5.3, open point O5, fixed in stage V1). This file fixes it. Format:
`docs/facts/README.md`. **Commit** of every fact:
`8c006e06f32060b95a133afc467a01cb0f8fd923`.

## V1 Variables are held in the graph, by their portal identifier

- **Statement:** Every `variables/variable` of a Kumbuka model is held in
  `graph.kumbuka.variables`, keyed by its portal `id` (for a variable of a called
  model with the prefix of I10 of `import.md`), as
  `{ id, name, domain, scope, writers }`: `name` is `k:name`; `domain` is
  `{ type: "bool" }`, `{ type: "enum", values }` with the keys of `k:values` in
  their order (a guard writes the value of key n as the ordinal n, FORMAT 5.3), or
  `{ type: "int", min, max }` with the bounds as numbers (at most 15 digits, so
  exact in a double); `scope` is `null` for a variable of the main graph of the
  model and the identifier of the sub-process whose graph declares it otherwise (a
  variable of a called model is scoped to the placeholder of the call); `writers`
  is the set of the events its `writeAccess` entries name.
- **Source:** `dcr-engine/src/kumbuka/types.ts`, `Variable`, `VariableDomain`;
  `dcr-engine/src/kumbuka/model.ts`, `readModel` (`readVariable`), `place`.
  Tests: `test/kumbuka/variables.test.ts`, "reads variables of all three domains
  with their writers", "scopes a variable to the sub-process whose graph declares
  it"; `test/kumbuka/calls.test.ts`.
- **Spec:** FORMAT 5.3 (choice F15), 10b; M 4.3.

## V2 The writers are held twice: per variable and per event

- **Statement:** Besides `writers` per variable, `graph.kumbuka.writes` maps every
  writing event to the set of the variables it writes, because an event of the
  catalogue may write several variables (FORMAT 5.3, example finding X5) and the
  engine looks up by the executed event. Both are built from the same
  `writeAccess` entries.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `place`. Test:
  `test/kumbuka/variables.test.ts`.
- **Spec:** FORMAT 5.3.

## V3 The event values of portal DCR with data are not used

- **Statement:** The fork does not read `eventData` values or defaults for a
  Kumbuka model; `initialVariableStore` stays unset. `eventData` is part of the
  profile only as an empty element (FORMAT F4).
- **Source:** `dcr-engine/src/kumbuka/model.ts` (no reading of `eventData`).
  Test: `test/kumbuka/variables.test.ts`.
- **Spec:** FORMAT 5.3, choice F15.

## V4 What refuses

- **Statement:** A variable without `k:domain` or with a domain other than `bool`,
  `enum`, `int` (`variable-domain`); an `enum` without values (`variable-enum-values`);
  an `int` without both bounds, with a bound that is not `0|-?[1-9][0-9]{0,14}`, or
  with `k:min > k:max` (`variable-int-bounds`); a `writeAccess` naming a variable
  the model does not declare or anything but an atomic event of the model
  (`write-access-unknown`); a variable identifier twice in a model
  (`graph-id-duplicate`).
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel`. Test:
  `test/kumbuka/variables.test.ts`.
- **Spec:** FORMAT 5.3, 2 ("a missing domain ... refuses the import"); fork
  specification section 1.
