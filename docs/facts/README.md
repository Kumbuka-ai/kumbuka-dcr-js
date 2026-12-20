<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Facts

This folder holds facts about the validator: statements about what the fork
does, each backed by evidence that can be checked. There is one file per topic
(for example `build.md` for toolchain and CI).

A fact is an entry with these fields:

- **Statement** - one claim, in a sentence that can be true or false.
- **Source** - the file (and line or symbol) that makes it true, and the test
  that turns red when it stops being true. Where no test can guard it yet, say
  so; a fact without a test is a fact without a guard.
- **Spec** - the section of the specification or published source the fact
  rests on, where there is one.
- **Commit** - the full commit hash at which the fact was measured.

A fact that stops being true is corrected or removed in the same change that
makes it untrue. Extensions of DCR, deviations from upstream and abstractions
are not facts of this folder but entries of `docs/methodology/facts.md`.
