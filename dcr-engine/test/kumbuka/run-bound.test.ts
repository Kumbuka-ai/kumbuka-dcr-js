// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The bound of instances (M 4.3, 4.4; C 0 R8; docs/facts/execution.md X8): an
// event whose spawns in one act would take a sub-process beyond its k:max is
// not executable, counted over all its spawns; without any counter at the
// edge of its domain. Fixture: run-bound.xml.

import { describe, expect, it } from "vitest";
import { fixture, variant } from "./helpers";
import { accepted, executable, marking, refused, started, view } from "./run-helpers";

const BOUND = fixture("run-bound.xml");

describe("run: the bound of instances over all spawns of an act (X8)", () => {
  it("k:max 1, a spawn of s directly and one through the nest holding the event: not executable, the act refused, nothing changed", async () => {
    const run = await started(BOUND);
    expect(executable(run)).not.toContain("a");
    refused(run, "a", "not_executable");
    expect(Object.keys(view(run).instances)).toEqual([""]);
  });

  it("k:max 2, the same two spawns: executable, the act spawns s[1] and s[2]", async () => {
    const run = await started(variant("run-bound.xml", 'k:max="1" k:spawned-by="a"', 'k:max="2" k:spawned-by="a"'));
    expect(executable(run)).toContain("a");
    const after = accepted(run, "a");
    expect(Object.keys(view(after).instances)).toEqual(["", "s[1]", "s[2]"]);
    expect(marking(after, "s[2]/s/w")).toEqual({ executed: false, included: true, pending: true });
  });

  it("k:max 1 without any counter: one spawn of t executable, the second not", async () => {
    const run = accepted(await started(BOUND), "b");
    expect(Object.keys(view(run).instances)).toEqual(["", "t[1]"]);
    expect(executable(run)).not.toContain("b");
    refused(run, "b", "not_executable");
  });

  it("a k:max that is no number bounds every spawn: b not executable", async () => {
    const run = await started(variant("run-bound.xml", 'k:max="1" k:spawned-by="b"', 'k:max="x" k:spawned-by="b"'));
    expect(executable(run)).not.toContain("b");
    refused(run, "b", "not_executable");
  });
});
