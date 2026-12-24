<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Build: toolchain, package manager, test runner, CI

Facts about how the fork is built and tested. Format: `docs/facts/README.md`.

## B1 Upstream base commit

- **Statement:** The fork is based on commit
  `723b0c42614dfc35693100bd10ac6b732e9079cc` of
  `https://github.com/hugoalopez-dtu/dcr-js` ("Reverted heatmap change for
  nesting"); `main` of the fork was that commit unchanged when the fork's own
  work began.
- **Source:** `CONTRIBUTING.md`, section "Upstream";
  `tools/check-mit-header.sh` (default base); `.github/workflows/ci.yml`, job
  `mit-header`. Guard: no test; the base is a recorded value.
- **Spec:** none.
- **Commit:** `723b0c42614dfc35693100bd10ac6b732e9079cc`.

## B2 Toolchain

- **Statement:** `dcr-engine` is TypeScript checked by `tsc --noEmit -p .`
  against `dcr-engine/tsconfig.json` (strict, `noImplicitAny`); the package
  ships TypeScript sources (`"main": "index.ts"`) and has no emitting build.
  Measured with TypeScript 5.9.3 and Node 22 locally, Node LTS (`lts/*`) in CI.
- **Source:** `dcr-engine/package.json`, script `typecheck`;
  `dcr-engine/tsconfig.json`; `.github/workflows/ci.yml`, step
  "Typecheck dcr-engine".
- **Spec:** none.
- **Commit:** `723b0c42614dfc35693100bd10ac6b732e9079cc` (upstream state,
  measured green without any change to the sources).

## B3 Package manager: yarn classic with the root `yarn.lock`

- **Statement:** The workspaces (`modeler`, `app`, `dcr-engine`, root
  `package.json` line 28) are installed with yarn classic (1.22) from the root
  `yarn.lock`, not with npm. On the unchanged upstream state `npm ci` fails
  with `Invalid: lock file's happy-dom@20.14.5 does not satisfy
  happy-dom@21.0.4`: `modeler/package.json` line 34 asks for `happy-dom
  ^21.0.4`, while `package-lock.json` records `^20.9.0` for `modeler` (line
  108) and resolves 20.14.5 (line 5905). `yarn install --frozen-lockfile`
  succeeds on the same state, and the root scripts call `yarn workspace`
  (root `package.json` lines 7-8). This departs from the wording "npm
  workspaces" of the build concept; the workspaces are npm/yarn workspaces
  either way, the lockfile that matches them is yarn's.
- **Source:** `.github/workflows/ci.yml`, step "Install dependencies";
  `CONTRIBUTING.md`, section "Build and test". Guard: the install step of CI
  fails when `yarn.lock` no longer matches the workspaces.
- **Spec:** none.
- **Commit:** `723b0c42614dfc35693100bd10ac6b732e9079cc`.

## B4 The other lockfiles stay upstream

- **Statement:** `package-lock.json` (root) and `dcr-engine/yarn.lock` are kept
  unchanged from upstream and are not used by the build. `dcr-engine/yarn.lock`
  is a separate yarn lockfile of the package alone (three entries, no
  `vitest`); a workspace install reads only the root `yarn.lock`.
- **Source:** `package-lock.json`, `dcr-engine/yarn.lock`. Guard: none; an
  unchanged upstream file.
- **Spec:** none.
- **Commit:** `723b0c42614dfc35693100bd10ac6b732e9079cc`.

## B5 Test runner: vitest

- **Statement:** `dcr-engine` is tested with `vitest`, the runner the
  repository already uses for `modeler` (`modeler/package.json` lines 8 and
  40). `dcr-engine/package.json` declares `vitest ^3.2.6` (the same range) and
  the script `test` (`vitest run`). The range resolves to the existing entry
  `vitest@^3.2.6, vitest@3.2.7` of the root `yarn.lock` (line 4557), so adding
  it did not change the lockfile; `yarn install --frozen-lockfile` passes.
- **Source:** `dcr-engine/package.json`; `dcr-engine/test/smoke.test.ts`.
- **Spec:** none.
- **Commit:** see B6.

## B6 CI green on the untouched upstream code

- **Statement:** The workflow `.github/workflows/ci.yml` installs, typechecks
  `dcr-engine` and runs its tests, and checks the MIT header on files new
  against the base commit; it is green while `dcr-engine/src/`, `modeler/` and
  `app/` are unchanged from the base commit.
- **Source:** `.github/workflows/ci.yml`; `tools/check-mit-header.sh`;
  `dcr-engine/test/smoke.test.ts`.
- **Spec:** none.
- **Commit:** `9df12828858f499df3e6937b3053195c053aa908`, workflow run
  `50645983784` of pull request #1: both jobs success.
- **Red probe of the header check:** commit
  `f7ce6c0b730d002da50335527ccf30fdaf3343e0` added
  `docs/facts/header-probe.txt` without the header; workflow run
  `50646145684`, job "MIT header on new files" failed with
  `MISSING  docs/facts/header-probe.txt`. The next commit removed the file.

## B7 The header check reads a file without an early-closing pipe

- **Statement:** `tools/check-mit-header.sh` writes each new file whole
  (`git show <head>:<file>`) to a temporary file and reads its first ten lines
  from there, under `set -euo pipefail`. Before, it read them through
  `git show ... | head -n 10`: `head` closed the pipe after ten lines, and for a
  file larger than the buffer of a pipe `git show` ended with SIGPIPE and the
  check with 141. Measured locally with a new file of 14,689,004 bytes in a
  throwaway clone: the earlier script ended with 141 in 5 of 5 runs, this one
  with 0 and the same output in 20 of 20 runs; a new file without the header is
  still `MISSING` with exit 1. A failing `git show` still ends the check.
- **Source:** `tools/check-mit-header.sh`, the loop over the new files. Guard:
  none in CI; the measurement above.
- **Spec:** none.
- **Commit:** `bacc083e575f608882818ded0e618b4b1a672492`.
