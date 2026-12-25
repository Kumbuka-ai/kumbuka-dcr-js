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

const GUARDED = fixture("run-bound-guarded.xml");

describe("run: the bound of instances with guards that depend on the act (X8)", () => {
  it("two spawns of s under a.go and !a.go, k:max 1: in the list, go true and go false each accepted with exactly one instance", async () => {
    const run = await started(GUARDED);
    expect(executable(run)).toContain("a");
    for (const go of [true, false]) {
      const after = accepted(run, "a", { go });
      expect(Object.keys(view(after).instances)).toEqual(["", "s[1]"]);
    }
  });

  it("one spawn of sp under x.go at its bound: in the list, go false accepted without a new instance, go true refused and nothing changed", async () => {
    const run = accepted(await started(GUARDED), "z");
    expect(Object.keys(view(run).instances)).toEqual(["", "sp[1]"]);
    expect(executable(run)).toContain("x");
    expect(Object.keys(view(accepted(run, "x", { go: false })).instances)).toEqual(["", "sp[1]"]);
    refused(run, "x", "not_executable", { go: true });
  });

  it("a spawn whose guard reads the counter the same event raises: the new value decides", async () => {
    // sys.c.started <= 1: the first act raises it to 1 and spawns t[1]; the
    // second raises it to 2, the guard is false, nothing is spawned
    let run = await started(GUARDED);
    run = accepted(run, "c/spawn");
    expect(Object.keys(view(run).instances)).toEqual(["", "t[1]"]);
    expect(executable(run)).toContain("c/spawn");
    run = accepted(run, "c/spawn");
    expect(Object.keys(view(run).instances)).toEqual(["", "t[1]"]);
  });
});
