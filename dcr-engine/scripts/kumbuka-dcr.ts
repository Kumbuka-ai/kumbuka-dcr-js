// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The command line of the validator:
//
//   yarn workspace dcr-engine kumbuka-dcr run <model.xml> <case.json>
//
// plays a case of the layer `A` on the model file and prints its trace
// `kumbuka.process-trace/1` as JSON on stdout; deviations and the fields not
// measured go to stderr. Exit 0 without a deviation, 1 with one, 2 for a
// mistake of the input (src/kumbuka/caseCli.ts, docs/facts/cases.md).
//
//   yarn workspace dcr-engine kumbuka-dcr validate <model.xml> [--state-limit <n>] [--instance-limit <n>]
//
// prints the verdict `kumbuka.validator-verdict/1` over the model file as JSON
// on stdout; one line per defect and per point not proven goes to stderr.
// Exit 1 for the verdict `defect`, 0 for `valid` and `unproven`, 2 for a
// mistake of the input (src/kumbuka/caseCli.ts, docs/facts/verdict.md).

import { readFileSync } from "node:fs";
import { kumbukaDcr } from "../src/kumbuka/caseCli";

// awaited at the top level, as in measure-corpus.ts: tsconfig.json compiles to
// commonjs, where tsc refuses a top-level await (TS1378); vite-node runs the
// script as a module. The exit status is set, not forced, so that stdout is
// written out whole before the process ends.
// @ts-expect-error TS1378
const result = await kumbukaDcr(process.argv.slice(2), (p) => new Uint8Array(readFileSync(p)));
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode = result.exit;
