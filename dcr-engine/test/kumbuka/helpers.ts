// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

import { readFileSync } from "node:fs";
import path from "node:path";

export const FIXTURES = path.join(__dirname, "fixtures");

export function fixture(name: string): string {
  return readFileSync(path.join(FIXTURES, name), "utf8");
}

// One change against a fixture: `from` must occur exactly once.
export function variant(name: string, from: string, to: string): string {
  const text = fixture(name);
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`"${from}" does not occur exactly once in ${name}`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

export const rules = (findings: Array<{ rule: string }>) => [...new Set(findings.map((f) => f.rule))];
