<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Contributing to kumbuka-dcr-js

This repository is a fork of [dcr-js](https://github.com/hugoalopez-dtu/dcr-js).
It extends the DCR engine (`dcr-engine`) with a validator for Kumbuka process
models. This file holds the rules every change to the fork follows.

## Upstream

The fork tracks the upstream project and only ever extends it.

- Upstream: `https://github.com/hugoalopez-dtu/dcr-js`
- Base commit of the fork: `723b0c42614dfc35693100bd10ac6b732e9079cc`

**The fork only extends.** A graph of the DCR family that does not carry the
Kumbuka namespace (`urn:kumbuka:process-model:`) at its root runs with the same
result here as upstream. Extensions go into `dcr-engine` (and, where needed, a
new package for the command line); `modeler` and `app` are not changed.
A difference from upstream on such a graph is a defect; report it with the
issue template "Deviation from upstream behaviour".

A git remote cannot be committed, so set it up in your clone:

```sh
git remote add upstream https://github.com/hugoalopez-dtu/dcr-js.git
git fetch upstream
```

To see what upstream has done since the base commit, and what the fork has
changed on top of it:

```sh
git log --oneline 723b0c42614dfc35693100bd10ac6b732e9079cc..upstream/main
git diff --stat 723b0c42614dfc35693100bd10ac6b732e9079cc HEAD
```

An upstream change is taken over on a branch of its own
(`git merge upstream/main` or `git cherry-pick <commit>`) and goes through a
pull request and the CI of the fork like any other change. When the base moves,
the base commit named here and in `tools/check-mit-header.sh` and
`.github/workflows/ci.yml` moves with it, and `docs/facts/build.md` records it.

## Copyright header

Every **new** file of the fork carries this header at its top, as a comment in
the syntax of the file:

```
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
```

- The year is the year the file is created.
- The header goes first, after anything that has to stay first (a shebang,
  `<?xml ...?>`, YAML front matter). Markdown uses an HTML comment.
- Exempt are formats that cannot carry a comment: JSON files and lockfiles.
- Files that come from dcr-js keep their notice unchanged. An upstream file the
  fork changes gets **no** second block.

The rule is checked in CI by `tools/check-mit-header.sh`: every file that is new
against the base commit (`git diff --diff-filter=A --name-only
723b0c42614dfc35693100bd10ac6b732e9079cc HEAD`) and is not exempt must carry
both lines within its first ten lines. Run it locally before you push:

```sh
tools/check-mit-header.sh
```

## Build and test

The fork keeps the toolchain of dcr-js: TypeScript, yarn classic workspaces
(`modeler`, `app`, `dcr-engine`) with the root `yarn.lock`, and `vitest` as
the test runner. See `docs/facts/build.md` for why yarn and not npm.

```sh
yarn install --frozen-lockfile
yarn workspace dcr-engine typecheck
yarn workspace dcr-engine test
```

Every pull request against `main` runs the same steps in
`.github/workflows/ci.yml`.

## Facts

Statements about the validator are kept with their evidence in `docs/facts/`
(see `docs/facts/README.md`). Every extension of DCR, every named deviation and
every abstraction is recorded with its published source in
`docs/methodology/facts.md`.
