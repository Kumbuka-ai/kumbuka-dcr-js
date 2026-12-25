// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Helpers of the case tests: a case fixture as JSON, changed by a test in one
// place, and played on its model fixture.

import { fixture } from "./helpers";
import { graphOf } from "./run-helpers";
import { readCase, runCase } from "../../index";
import type { CaseRunResult } from "../../index";

// deliberately loose: a test writes into it what a case file may hold
export type CaseJson = any;

export const caseJson = (name: string): CaseJson => JSON.parse(fixture(`cases/${name}`));

// the case fixture with one change made by `change`
export function changed(name: string, change: (c: CaseJson) => void): string {
  const c = caseJson(name);
  change(c);
  return JSON.stringify(c);
}

export async function played(text: string, model: string): Promise<CaseRunResult> {
  const read = readCase(text);
  if (!read.ok) throw new Error(`not read: ${JSON.stringify(read)}`);
  return runCase(await graphOf(fixture(model)), read.case);
}

export async function playedOk(text: string, model: string) {
  const result = await played(text, model);
  if (!result.ok) throw new Error(`start refused: ${JSON.stringify(result.findings)}`);
  return result;
}
