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

- **Kind:** extension (import only), and a deviation from the upstream import.
- **Statement:** In a Kumbuka model a relation of any type may have a sub-process
  as its source; the fork imports it and holds it in the graph like a relation
  from an event (the sub-process is an event of `DCRGraphS`, as upstream holds
  it). The upstream portal converter refuses such a relation
  (`TypeError ... reading 'sourceId'` for the fixture of the test). Its meaning -
  the sub-process counts as executed once a started instance is accepting, and as
  pending while an instance runs and is not accepting (M 4.4) - is not carried by
  the engine yet (stage V2): until then the engine reads it as a relation from an
  event that is never pending or executed by itself.
- **Published source:** Hildebrandt, Mukkamala, Slaats: Nested Dynamic Condition
  Response Graphs, FSEN 2011, LNCS 7141 (nesting: a relation to or from a nest
  stands for the relations to or from its members, and the milestone relation);
  Debois, Hildebrandt, Slaats: Hierarchical Declarative Modelling with Refinement
  and Sub-processes, BPM 2014, LNCS 8659 (sub-processes spawned with their own
  marking). The meaning of a sub-process as the source of a relation is the model
  concept's (M 4.4), built on these.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `place`; test
  `dcr-engine/test/kumbuka/import-graph.test.ts`, "imports a relation whose source
  is a sub-process" (red on the upstream path, see `docs/facts/import.md`).
- **Commit:** `8c006e06f32060b95a133afc467a01cb0f8fd923`.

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
  identifiers prefixed, transitively. Spawning instances of it is stage V2; the
  import holds the spawn relation (`kumbuka.spawnsTo`) and the placed graph.
- **Published source:** Debois, Hildebrandt, Slaats: Hierarchical Declarative
  Modelling with Refinement and Sub-processes, BPM 2014, LNCS 8659 (spawn of a
  sub-process instance by an event); FORMAT 10a of the Kumbuka specification for
  the call as a reference with the called model embedded.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `place`; test
  `dcr-engine/test/kumbuka/calls.test.ts`.
- **Commit:** `8c006e06f32060b95a133afc467a01cb0f8fd923`.

### E1.4 Guards without effect on the relations until stage V2

- **Kind:** abstraction (temporary).
- **Statement:** In a Kumbuka model the guard of a relation is kept as the text of
  its portal expression at the declared relation and, since stage V1.2, parsed
  and checked (E1.5); the engine still sees the relation unguarded (`guardMap`
  unset): what a guard does to a condition, milestone, include, exclude, response
  or spawn is stage V2. A graph without the root declaration keeps the upstream
  behaviour, which drops guards; the import warns and names them.
- **Published source:** Slaats 2015 as in E1.2 (guarded relations).
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel`; test
  `dcr-engine/test/kumbuka/import-graph.test.ts`, "keeps the guard text ...";
  `dcr-engine/test/kumbuka/mode.test.ts`.
- **Commit:** `8c006e06f32060b95a133afc467a01cb0f8fd923`.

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
  finite and whose meaning is the same in every reader; the published guarded
  relation (a relation that is active only while its guard holds) is what stage
  V2 will give it.
- **Published source:** Slaats: Flexible Process Notations for Cross-organizational
  Case Management Systems, PhD thesis, IT University of Copenhagen, 2015 (DCR
  graphs with data: relations guarded by expressions over data values); the model
  concept names it "DCR with data (Slaats 2015)" and fixes the subset (M 4.3).
- **Source:** `dcr-engine/src/kumbuka/guards.ts`, `parseKumbukaGuard`,
  `evaluateKumbukaGuard`; `dcr-engine/src/kumbuka/model.ts`, `checkGuards`;
  tests `dcr-engine/test/kumbuka/guards-import.test.ts`,
  `dcr-engine/test/kumbuka/guards-evaluate.test.ts`; facts
  `docs/facts/guards.md`.
- **Commit:** `827298bcaf620f20fa97ed3fbd18fd1c23a3f400`.
