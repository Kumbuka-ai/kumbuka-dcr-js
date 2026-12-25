// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Helpers of the rules tests: changes of a fixture text, and the findings of
// a model the import accepts.

import { expect } from "vitest";
import { checkRules, importProcessModel } from "../../index";
import type { KumbukaGraph, RuleFinding } from "../../index";

// changes in order, each `from` occurring exactly once in the text it is applied to
export function edit(text: string, ...changes: Array<[string, string]>): string {
  for (const [from, to] of changes) {
    const at = text.indexOf(from);
    if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`"${from}" does not occur exactly once`);
    text = text.slice(0, at) + to + text.slice(at + from.length);
  }
  return text;
}

// every occurrence of `from` (at least one) written `to`: a renamed identifier
export function renamed(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`"${from}" does not occur`);
  return text.split(from).join(to);
}

export async function graphOf(xml: string): Promise<KumbukaGraph> {
  const result = await importProcessModel(xml);
  if (!result.ok || result.mode !== "kumbuka") throw new Error(`not imported: ${JSON.stringify(result)}`);
  return result.graph;
}

export async function findings(xml: string): Promise<RuleFinding[]> {
  return checkRules(await graphOf(xml));
}

// the findings without their messages, in their order
export async function expectFindings(xml: string, expected: Array<Omit<RuleFinding, "message">>) {
  const found = await findings(xml);
  expect(found.map(({ message: _, ...rest }) => rest)).toEqual(expected);
  for (const f of found) expect(f.message.startsWith(`${f.rule}: `)).toBe(true);
}
