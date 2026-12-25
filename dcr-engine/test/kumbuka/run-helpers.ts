// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Helpers of the run tests: import a fixture, start it, play acts, read the view.

import { expect } from "vitest";
import { actKumbukaRun, importProcessModel, startKumbukaRun, viewKumbukaRun } from "../../index";
import type { ActResult, KumbukaGraph, KumbukaRun, RunValues } from "../../index";

export async function graphOf(xml: string): Promise<KumbukaGraph> {
  const result = await importProcessModel(xml);
  if (!result.ok || result.mode !== "kumbuka") throw new Error(`not imported: ${JSON.stringify(result)}`);
  return result.graph;
}

export async function started(xml: string, values?: RunValues): Promise<KumbukaRun> {
  const result = startKumbukaRun(await graphOf(xml), values);
  if (!result.ok) throw new Error(`not started: ${JSON.stringify(result.findings)}`);
  return result.run;
}

// one act that must be accepted
export function accepted(run: KumbukaRun, event: string, values?: RunValues): KumbukaRun {
  const result = actKumbukaRun(run, { event, ...(values ? { values } : {}) });
  expect(result, `${event} accepted`).toMatchObject({ result: "accepted" });
  return result.run;
}

// acts in order, each accepted
export function play(run: KumbukaRun, acts: Array<string | [string, RunValues]>): KumbukaRun {
  for (const a of acts) run = typeof a === "string" ? accepted(run, a) : accepted(run, a[0], a[1]);
  return run;
}

export function act(run: KumbukaRun, event: string, values?: RunValues): ActResult {
  return actKumbukaRun(run, { event, ...(values ? { values } : {}) });
}

export const view = viewKumbukaRun;
export const marking = (run: KumbukaRun, address: string) => view(run).events[address];
export const subMarking = (run: KumbukaRun, address: string) => view(run).subProcesses[address];
export const values = (run: KumbukaRun, instance = "") => view(run).variables[instance];
export const executable = (run: KumbukaRun) => view(run).executable;

// a refused act: the code, and the run handed back is the one given, unchanged
export function refused(run: KumbukaRun, event: string, code: "not_executable" | "run_ended", values?: RunValues) {
  const before = view(run);
  const result = act(run, event, values);
  expect(result, `${event} refused`).toMatchObject({ result: "refused", code });
  expect(result.run).toBe(run);
  expect(view(run)).toEqual(before);
  return result;
}
