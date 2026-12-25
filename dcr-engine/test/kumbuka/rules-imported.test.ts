// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// No platform events in an imported graph (M 4.7, 7.1; FORMAT 10; reading q of
// the order): a model without k:blocks, or with an empty one, holds no event
// of class platform; one finding per event, per model of the document.
// Fixtures: rules-base.xml (k:blocks with one block; platform events l/start,
// l/spawn, l, l/done, l/body/end), rules-call.xml (main and called model with
// k:blocks; platform events c, c/return, ende and, called, fertig).

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { edit, expectFindings, findings, graphOf } from "./rules-helpers";

const BASE = fixture("rules-base.xml");
const BLOCKS = '  <k:blocks>\n    <k:block id="basis" template="step" name="Basis"/>\n  </k:blocks>\n';
const CALL = fixture("rules-call.xml");
const CALLED_BLOCKS = '        <k:blocks>\n          <k:block id="pruefen" template="step" name="Pruefen"/>\n        </k:blocks>\n';
const PLATFORM = ["l/start", "l/spawn", "l", "l/done", "l/body/end"].map((event) => ({
  rule: "rule-imported-platform-event" as const,
  model: "",
  event,
}));

describe("rules: no platform events in an imported graph", () => {
  it("accepts a model with k:blocks holding a block", async () => {
    expect(await findings(BASE)).toEqual([]);
    expect((await graphOf(BASE)).kumbuka.blocks).toEqual({ "": true });
  });

  it("refuses every platform event of a model without k:blocks", async () => {
    const xml = edit(BASE, [BLOCKS, ""]);
    expect((await graphOf(xml)).kumbuka.blocks).toEqual({ "": false });
    await expectFindings(xml, PLATFORM);
  });

  it("refuses every platform event of a model with an empty k:blocks", async () => {
    const xml = edit(BASE, [BLOCKS, "  <k:blocks></k:blocks>\n"]);
    expect((await graphOf(xml)).kumbuka.blocks).toEqual({ "": false });
    await expectFindings(xml, PLATFORM);
  });

  it("does not read the content of k:blocks: any element makes it present", async () => {
    const xml = edit(BASE, [BLOCKS, "  <k:blocks><k:nothing/></k:blocks>\n"]);
    expect(await findings(xml)).toEqual([]);
  });

  it("checks a called model on its own: without k:blocks its platform event is refused, the caller's are not", async () => {
    expect(await findings(CALL)).toEqual([]);
    const xml = edit(CALL, [CALLED_BLOCKS, ""]);
    expect((await graphOf(xml)).kumbuka.blocks).toEqual({ "": true, "c__section:": false });
    await expectFindings(xml, [{ rule: "rule-imported-platform-event", model: "c__section:", event: "fertig" }]);
  });
});
