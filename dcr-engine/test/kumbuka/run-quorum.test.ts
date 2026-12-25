// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// A quorum 2 of 3 in a round of a checked step (C 9; M 4.3 "Scope of a
// variable": the counters of a quorum start at 0 in every round). Fixture:
// run-quorum.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import type { KumbukaRun } from "../../index";
import { act, marking, play, started, values } from "./run-helpers";

const QUORUM = fixture("run-quorum.xml");
const R1 = "b/round[1]";
const ballot = (n: number) => `${R1}/b/check/1/ballot[${n}]`;

async function threeBallots(): Promise<KumbukaRun> {
  return play(await started(QUORUM), ["b/spawn", `${R1}/b/check/1/spawn`, `${R1}/b/check/1/spawn`, `${R1}/b/check/1/spawn`]);
}

const vote = (n: number, value: "approve" | "refuse"): Array<string | [string, { value: string }]> => [
  [`${ballot(n)}/b/check/1/vote`, { value }],
  `${ballot(n)}/b/check/1/ballot/end`,
];

describe("run: quorum 2 of 3 (C 9)", () => {
  it("approve, refuse, approve: the vote raises the counter its value names, held by the round; ok pending after the end of the third ballot", async () => {
    let run = play(await threeBallots(), [...vote(1, "approve"), ...vote(2, "refuse")]);
    expect(values(run, R1)).toEqual({
      "sys.b/check/1.started": 3,
      "sys.b/check/1.approve": 1,
      "sys.b/check/1.refuse": 1,
      "sys.b/check/1.completed": 2,
    });
    expect(marking(run, `${R1}/b/check/1/ok`).pending).toBe(false);
    run = play(run, vote(3, "approve"));
    expect(values(run, R1)).toEqual({
      "sys.b/check/1.started": 3,
      "sys.b/check/1.approve": 2,
      "sys.b/check/1.refuse": 1,
      "sys.b/check/1.completed": 3,
    });
    expect(marking(run, `${R1}/b/check/1/ok`).pending).toBe(true);
    expect(marking(run, `${R1}/b/check/1/fail`).included).toBe(false);
    // the value of the vote, by its key, in the instance of the ballot
    expect(values(run, ballot(3))).toEqual({ "b/check/1/vote.value": "approve" });
  });

  it("refuse, refuse: the failure included and pending", async () => {
    const run = play(await threeBallots(), [...vote(1, "refuse"), ...vote(2, "refuse")]);
    expect(values(run, R1)).toMatchObject({ "sys.b/check/1.approve": 0, "sys.b/check/1.refuse": 2 });
    expect(marking(run, `${R1}/b/check/1/fail`)).toEqual({ executed: false, included: true, pending: true });
  });

  it("starts the counters at 0 in the next round", async () => {
    const run = play(await threeBallots(), [...vote(1, "approve"), "b/spawn"]);
    expect(values(run, R1)).toMatchObject({ "sys.b/check/1.approve": 1 });
    expect(values(run, "b/round[2]")).toEqual({
      "sys.b/check/1.started": 0,
      "sys.b/check/1.approve": 0,
      "sys.b/check/1.refuse": 0,
      "sys.b/check/1.completed": 0,
    });
    expect(values(run)).toEqual({ "sys.b.started": 2 });
  });

  it("takes no value for a counted counter from an act", async () => {
    const run = await threeBallots();
    expect(act(run, `${ballot(1)}/b/check/1/vote`, { "sys.b/check/1.approve": 1 })).toMatchObject({
      result: "error",
      error: "value-counted",
      run,
    });
  });
});
