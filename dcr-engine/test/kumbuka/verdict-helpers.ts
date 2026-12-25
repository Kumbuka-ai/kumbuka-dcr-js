// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Helpers of the verdict tests: the verdict over a model text, and its
// defects and points not proven in a short form.

import { expect } from "vitest";
import { importProcessModel, replayWitness, validateKumbukaModel } from "../../index";
import type { KumbukaGraph, Verdict, VerdictOptions } from "../../index";

export async function judged(xml: string, options?: VerdictOptions): Promise<Verdict> {
  const result = await validateKumbukaModel(xml, options);
  if (!result.ok) throw new Error(`no verdict: ${result.message}`);
  return result.verdict;
}

// the defects as kind, identifier and, where they carry them, model and event
export const defects = (v: Verdict) =>
  v.defects.map((d) => ({ kind: d.kind, id: d.id, ...(d.model !== undefined ? { model: d.model } : {}), ...(d.event !== undefined ? { event: d.event } : {}) }));

export const reasons = (v: Verdict) => (v.unproven === null ? null : v.unproven.map((u) => u.reason));

// the JSON pointer of the answer about the event with this portal identifier
export const eventPointer = (v: Verdict, event: string) => `/answers/events/${v.answers!.events.findIndex((e) => e.event === event)}`;

// Every witness trace of the verdict without assumptions replays to what it is
// claimed to reach; returns the number replayed.
export async function replaysAll(xml: string, v: Verdict): Promise<number> {
  const imported = await importProcessModel(xml);
  const graph = (imported as { graph: KumbukaGraph }).graph;
  const a = v.answers!;
  let n = 0;
  const check = (witness: Parameters<typeof replayWitness>[1] | undefined, claim: Parameters<typeof replayWitness>[2]) => {
    if (witness === undefined || witness.assumptions.length > 0) return;
    expect(replayWitness(graph, witness, claim), JSON.stringify({ claim, witness })).toEqual({ replayed: true });
    n++;
  };
  for (const d of a.deadlocks) check(d.witness, { kind: "deadlock" });
  for (const d of a.stuck) check(d.witness, { kind: "stuck" });
  check(a.accepting.witness, { kind: "accepting" });
  for (const e of a.events) check(e.witness, { kind: "event", event: e.event, acted: e.acted ?? false });
  return n;
}
