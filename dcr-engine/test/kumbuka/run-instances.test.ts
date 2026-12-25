// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Instances of a sub-process (M 4.4): side by side, addressed by the path of
// instances, with variables of their own; the sub-process executed and pending
// as its instances say; the exclude of a sub-process with a running, an ended
// and a nested instance; addresses the run does not take (order, point 10).
// Fixture: run-instances.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { accepted, act, executable, marking, play, refused, started, subMarking, values, view } from "./run-helpers";

const INSTANCES = fixture("run-instances.xml");

describe("run: two instances side by side (M 4.4)", () => {
  it("numbers them from 1, addresses their events by the path of instances, and keeps marking and variables apart", async () => {
    let run = play(await started(INSTANCES), ["v/spawn", "v/spawn"]);
    expect(values(run)["sys.v.started"]).toBe(2);
    expect(executable(run)).toEqual([
      "v",
      "v/body[1]/v/body/deep",
      "v/body[1]/v/body/s",
      "v/body[2]/v/body/deep",
      "v/body[2]/v/body/s",
      "v/spawn",
      "v/stop",
    ]);
    // the second instance first
    run = accepted(run, "v/body[2]/v/body/s", { ok: true });
    expect(marking(run, "v/body[2]/v/body/s").executed).toBe(true);
    expect(marking(run, "v/body[1]/v/body/s").executed).toBe(false);
    expect(values(run, "v/body[2]")).toEqual({ "v/body/s.ok": true });
    expect(values(run, "v/body[1]")).toEqual({ "v/body/s.ok": null });
    run = play(run, ["v/body[2]/v/body/end", ["v/body[1]/v/body/s", { ok: false }], "v/body[1]/v/body/end"]);
    expect(values(run, "v/body[1]")).toEqual({ "v/body/s.ok": false });
    // sys.v.completed belongs to the instance in which the block stands: the main graph
    expect(values(run)).toEqual({ "sys.v.length": null, "sys.v.started": 2, "sys.v.completed": 2 });
  });

  it("is pending while an instance does not accept and executed once one has accepted, and stays so", async () => {
    let run = play(await started(INSTANCES), ["v/spawn", "v/spawn"]);
    expect(subMarking(run, "v/body")).toEqual({ executed: false, included: true, pending: true });
    refused(run, "fertig", "not_executable");
    run = play(run, ["v/body[1]/v/body/s", "v/body[1]/v/body/end"]);
    expect(subMarking(run, "v/body")).toEqual({ executed: true, included: true, pending: true });
    run = play(run, ["v/body[2]/v/body/s", "v/body[2]/v/body/end"]);
    expect(subMarking(run, "v/body")).toEqual({ executed: true, included: true, pending: false });
    expect(executable(run)).toContain("fertig");
    // a new instance makes it pending again; executed stays
    run = accepted(run, "v/spawn");
    expect(subMarking(run, "v/body")).toEqual({ executed: true, included: true, pending: true });
  });
});

describe("run: excluding a sub-process (M 4.4, C 0 R6, decision of the order)", () => {
  it("excludes every instance, the ended one and the nested one included, leaves the sub-process included, and lets it be spawned again", async () => {
    let run = play(await started(INSTANCES), ["v/spawn", "v/body[1]/v/body/s", "v/body[1]/v/body/end", "v/spawn", "v/body[2]/v/body/deep"]);
    expect(view(run).instances["v/body[1]"]).toEqual({ excluded: false, accepting: true });
    expect(view(run).instances["v/body[2]/v/body/sub[1]"]).toEqual({ excluded: false, accepting: false });
    run = accepted(run, "v/stop");
    expect(view(run).instances).toEqual({
      // fertig is included and pending
      "": { excluded: false, accepting: false },
      "v/body[1]": { excluded: true, accepting: true },
      "v/body[2]": { excluded: true, accepting: true },
      "v/body[2]/v/body/sub[1]": { excluded: true, accepting: true },
    });
    for (const address of [
      "v/body[1]/v/body/s",
      "v/body[1]/v/body/end",
      "v/body[2]/v/body/s",
      "v/body[2]/v/body/end",
      "v/body[2]/v/body/sub[1]/v/body/sub/x",
    ])
      expect(marking(run, address).included).toBe(false);
    refused(run, "v/body[2]/v/body/s", "not_executable");
    refused(run, "v/body[2]/v/body/sub[1]/v/body/sub/x", "not_executable");
    expect(subMarking(run, "v/body")).toEqual({ executed: true, included: true, pending: false });
    expect(executable(run)).toContain("fertig");
    run = accepted(run, "v/spawn");
    expect(marking(run, "v/body[3]/v/body/s")).toEqual({ executed: false, included: true, pending: true });
  });

  it("does not make the sub-process executed through an instance excluded before it accepted", async () => {
    const run = play(await started(INSTANCES), ["v/spawn", "v/stop"]);
    expect(subMarking(run, "v/body")).toEqual({ executed: false, included: true, pending: false });
  });
});

describe("run: the length of a distribution (M 4.3, order point 5)", () => {
  it("is a gap until the act of its writing event gives it under its full name, and a gap again where an act gives none", async () => {
    let run = await started(INSTANCES);
    expect(values(run)["sys.v.length"]).toBeNull();
    run = accepted(run, "v", { "sys.v.length": 2 });
    expect(values(run)["sys.v.length"]).toBe(2);
    expect(act(run, "v", { "sys.v.length": 4 })).toMatchObject({ result: "error", error: "value-domain" });
    run = accepted(run, "v");
    expect(values(run)["sys.v.length"]).toBeNull();
  });
});

describe("run: addresses (order, point 10)", () => {
  it("answers an event the model does not know with event-unknown", async () => {
    const run = await started(INSTANCES);
    expect(act(run, "nirgends")).toMatchObject({ result: "error", error: "event-unknown", run });
    expect(act(run, "v/body[1]/nirgends")).toMatchObject({ result: "error", error: "event-unknown", run });
  });

  it("answers an address that does not resolve along the structure with address-invalid", async () => {
    const run = accepted(await started(INSTANCES), "v/spawn");
    // the ordinal missing
    expect(act(run, "v/body/s")).toMatchObject({ result: "error", error: "address-invalid", run });
    // an ordinal at an atomic event
    expect(act(run, "v/spawn[1]/v/body/s")).toMatchObject({ result: "error", error: "address-invalid", run });
    // an instance, not an event
    expect(act(run, "v/body[1]")).toMatchObject({ result: "error", error: "address-invalid", run });
    // a sub-process without an ordinal
    expect(act(run, "v/body")).toMatchObject({ result: "error", error: "address-invalid", run });
    // the ordinal 0, an ordinal written with a leading zero, or no ordinal in the brackets
    expect(act(run, "v/body[0]/v/body/s")).toMatchObject({ result: "error", error: "address-invalid", run });
    expect(act(run, "v/body[01]/v/body/s")).toMatchObject({ result: "error", error: "address-invalid", run });
    expect(act(run, "v/body[]/v/body/s")).toMatchObject({ result: "error", error: "address-invalid", run });
  });

  it("refuses a known event in an instance that does not exist with not_executable", async () => {
    const run = accepted(await started(INSTANCES), "v/spawn");
    refused(run, "v/body[2]/v/body/s", "not_executable");
    refused(run, "v/body[1]/v/body/sub[1]/v/body/sub/x", "not_executable");
  });
});
