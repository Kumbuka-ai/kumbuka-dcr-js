// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Helpers of the search tests: search a fixture, and replay every witness trace
// of a result in the fork.

import { expect } from "vitest";
import { replayWitness, searchKumbukaModel } from "../../index";
import type { KumbukaGraph, SearchAnswers, SearchOptions, Witness } from "../../index";
import { fixture } from "./helpers";
import { graphOf } from "./run-helpers";

export async function searched(xml: string, options?: SearchOptions): Promise<{ graph: KumbukaGraph; result: SearchAnswers }> {
  const graph = await graphOf(xml);
  const result = searchKumbukaModel(graph, options);
  if (!result.searched) throw new Error(`not searched: ${JSON.stringify(result.findings)}`);
  return { graph, result };
}

// Every witness trace without assumptions replays to the state it is claimed
// to reach; every one with assumptions is marked so and is not played.
// Returns the number of traces replayed.
export function replaysAll(graph: KumbukaGraph, result: SearchAnswers): number {
  let replayed = 0;
  const check = (witness: Witness | undefined, claim: Parameters<typeof replayWitness>[2]) => {
    if (witness === undefined) return;
    const outcome = replayWitness(graph, witness, claim);
    if (witness.assumptions.length > 0) {
      expect(witness.replayable).toBe(false);
      expect(outcome).toMatchObject({ replayed: false, reason: "assumptions" });
      return;
    }
    expect(witness.replayable).toBe(true);
    expect(outcome, JSON.stringify({ claim, witness })).toEqual({ replayed: true });
    replayed++;
  };
  for (const w of result.deadlocks) check(w, { kind: "deadlock" });
  for (const w of result.stuck) check(w, { kind: "stuck" });
  check(result.accepting.witness, { kind: "accepting" });
  for (const e of result.events) check(e.witness, { kind: "event", event: e.event, acted: e.acted ?? false });
  return replayed;
}

export const reachable = (result: SearchAnswers, event: string) => result.events.find((e) => e.event === event)?.reachable;

// Changes against a fixture, in order: each `from` must occur exactly once.
export function variants(name: string, changes: Array<[string, string]>): string {
  let text = fixture(name);
  for (const [from, to] of changes) {
    const at = text.indexOf(from);
    if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`"${from}" does not occur exactly once in ${name}`);
    text = text.slice(0, at) + to + text.slice(at + from.length);
  }
  return text;
}
