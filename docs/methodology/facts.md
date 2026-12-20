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

None yet. So far the fork extends nothing: `dcr-engine`, `modeler` and `app`
run the upstream code of dcr-js at commit
`723b0c42614dfc35693100bd10ac6b732e9079cc` unchanged. The fork has only added
its own CI, a test runner with a smoke test, and documentation.
