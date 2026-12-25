// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The open test `+` with an empty positive part for a Kumbuka model, answered by
// the search (fork specification 2; reading aa of the order of stage V4):
// passed exactly when an accepting marking is reachable, with the trace to
// it. Fixture: search-base.xml.

import { describe, expect, it } from "vitest";
import { openTestEmptyPositive, replayWitness } from "../../index";
import { fixture, variant } from "./helpers";
import { graphOf } from "./run-helpers";

describe("search: the open test + with an empty trace", () => {
  it("passes where an accepting marking is reachable, with a trace that replays", async () => {
    const graph = await graphOf(fixture("search-base.xml"));
    const result = openTestEmptyPositive(graph);
    expect(result).toEqual({
      searched: true,
      passed: true,
      witness: { start: {}, acts: [{ event: "a" }, { event: "b" }], assumptions: [], replayable: true },
      limits: [],
    });
    if (!result.searched || !result.witness) throw new Error("no witness");
    expect(replayWitness(graph, result.witness, { kind: "accepting" })).toEqual({ replayed: true });
  });

  it("fails where no accepting marking is reachable", async () => {
    const graph = await graphOf(variant("search-base.xml", "<conditions>\n", '<conditions>\n        <condition sourceId="b" targetId="a"/>\n'));
    expect(openTestEmptyPositive(graph)).toEqual({ searched: true, passed: false, limits: [] });
  });
});
