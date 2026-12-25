// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The error event in the region of its step (C 12, R7; FORMAT 16.1 T6;
// reading r of the order) and the unhandled business error (C 8, C 12; M 8.2;
// FORMAT 16.1 T6; reading s). Fixtures: rules-base.xml (p with its region,
// q without region in the nest o with its error beside it, the loop l with
// l/forced beside l, the body step l/body/w with its error beside it),
// rules-call.xml (s/err/e1 and s/forced of the called model leave the section
// as c/err/e1 and c/err/forced_exit, handled at the call), rules-hostile-ids.xml.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { edit, expectFindings, findings, renamed } from "./rules-helpers";

const BASE = fixture("rules-base.xml");
const CALL = fixture("rules-call.xml");
const event = (id: string, kid: string, cls = "error") => `<event id="${id}" k:id="${kid}" k:class="${cls}"/>`;
const M = event("m", "m", "activity");
// moves an event element: removed where it stands, written after `after`
const moved = (xml: string, element: string, after: string) => edit(xml, [element, ""], [after, `${after}${element}`]);

describe("rules: the error event in the region of its step", () => {
  it("accepts the base: in the region, beside the main event in its nest, beside it in no nest, in the body graph", async () => {
    expect(await findings(BASE)).toEqual([]);
  });

  it("refuses an error event outside the region its step has", async () => {
    const xml = moved(BASE, event("p__err__x", "p/err/x"), event("p__tab__x", "p/tab/x", "activity"));
    await expectFindings(xml, [{ rule: "rule-error-region", model: "", event: "p/err/x" }]);
  });

  it("refuses an error event of a step without region outside the nest of its main event", async () => {
    const xml = moved(BASE, event("q__err__y", "q/err/y"), event("q__tab__y", "q/tab/y", "activity"));
    await expectFindings(xml, [{ rule: "rule-error-region", model: "", event: "q/err/y" }]);
  });

  it("refuses an error event of a step without region in a foreign nest", async () => {
    const xml = moved(BASE, event("q__err__y", "q/err/y"), M);
    await expectFindings(xml, [{ rule: "rule-error-region", model: "", event: "q/err/y" }]);
  });

  it("refuses the error event of a step in the body standing in the outer graph, in a foreign nest", async () => {
    const xml = moved(BASE, event("l__body__w__err__z", "l/body/w/err/z"), M);
    await expectFindings(xml, [{ rule: "rule-error-region", model: "", event: "l/body/w/err/z" }]);
  });

  it("refuses <b>/forced outside the graph and nest of b", async () => {
    const xml = moved(BASE, event("l__forced", "l/forced"), M);
    await expectFindings(xml, [{ rule: "rule-error-region", model: "", event: "l/forced" }]);
  });

  it("refuses an error event whose step has neither region nor main event", async () => {
    const xml = renamed(renamed(BASE, "q__err__y", "w__err__y"), "q/err/y", "w/err/y");
    await expectFindings(xml, [{ rule: "rule-error-region", model: "", event: "w/err/y" }]);
  });

  it("refuses an error event named neither <s>/err/<c> nor <b>/forced", async () => {
    const xml = renamed(renamed(BASE, "q__err__y", "q__fail"), "q/err/y", "q/fail");
    await expectFindings(xml, [{ rule: "rule-error-region", model: "", event: "q/fail" }]);
  });

  it("checks a called model on its own: s/forced outside the region of s is refused there", async () => {
    expect(await findings(CALL)).toEqual([]);
    const xml = moved(CALL, event("s__forced", "s/forced"), event("fertig", "fertig", "platform"));
    await expectFindings(xml, [{ rule: "rule-error-region", model: "c__section:", event: "s/forced" }]);
  });
});

describe("rules: the unhandled business error", () => {
  it("accepts error events handled by an error tab, a catcher, and in a called model by their error at the call", async () => {
    expect(await findings(BASE)).toEqual([]);
    expect(await findings(CALL)).toEqual([]);
  });

  it("refuses an error event of the main model without include and spawn", async () => {
    const xml = edit(BASE, ['<include sourceId="q__err__y" targetId="q__tab__y"/>', ""]);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "", event: "q/err/y" }]);
  });

  it("refuses an error event whose only handling is an include with a guard", async () => {
    const xml = edit(BASE, ['<include sourceId="q__err__y" targetId="q__tab__y"/>', '<include sourceId="q__err__y" targetId="q__tab__y" expressionId="g1"/>']);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "", event: "q/err/y" }]);
  });

  it("refuses a spawn with a guard as handling", async () => {
    const xml = edit(BASE, ['<spawn sourceId="l__forced" targetId="f__catch__forced_exit"/>', '<spawn sourceId="l__forced" targetId="f__catch__forced_exit" expressionId="g2"/>']);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "", event: "l/forced" }]);
  });

  it("refuses <b>/forced without handling", async () => {
    const xml = edit(BASE, ['<spawn sourceId="l__forced" targetId="f__catch__forced_exit"/>', ""]);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "", event: "l/forced" }]);
  });

  it("refuses an error of a called model whose call has no error event of its code", async () => {
    const xml = renamed(renamed(CALL, "c__err__e1", "c__err__e9"), "c/err/e1", "c/err/e9");
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "c__section:", event: "s/err/e1" }]);
  });

  it("refuses s/forced of a called model whose call has no c/err/forced_exit", async () => {
    const xml = renamed(renamed(CALL, "c__err__forced_exit", "c__err__forced"), "c/err/forced_exit", "c/err/forced");
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "c__section:", event: "s/forced" }]);
  });

  it("does not take an event of another class at the call as the error at the call", async () => {
    const xml = edit(CALL, [event("c__err__e1", "c/err/e1"), event("c__err__e1", "c/err/e1", "activity")]);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "c__section:", event: "s/err/e1" }]);
  });

  // reading t: s/err/e1 writes s.on and carries a handling only under the guard s.on;
  // it does not leave the section, so c/err/e1 at the call does not handle it
  const guarded = (handling: string, more: Array<[string, string]> = []) =>
    edit(
      CALL,
      ['<expressions>\n            </expressions>', '<expressions><expression id="g1" value="s___on"/></expressions>'],
      ['<variables>\n            </variables>', '<variables><variable id="s___on" k:name="s.on" k:domain="bool"/></variables>'],
      ['<writeAccesses>\n              </writeAccesses>', '<writeAccesses><writeAccess variableId="s___on" eventId="s__err__e1"/></writeAccesses>'],
      ...more,
      [handling.startsWith("<include") ? "<includes>\n            </includes>" : "<spawns>\n            </spawns>", handling]
    );

  it("refuses an error of a called model whose only handling is an include with a guard, although its call has c/err/e1", async () => {
    const xml = guarded('<includes><include sourceId="s__err__e1" targetId="s__tab__e1" expressionId="g1"/></includes>', [
      ['<event id="fertig" k:id="fertig" k:class="platform"/>', '<event id="fertig" k:id="fertig" k:class="platform"/><event id="s__tab__e1" k:id="s/tab/e1" k:class="activity"/>'],
    ]);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "c__section:", event: "s/err/e1" }]);
  });

  it("refuses an error of a called model whose only handling is a spawn with a guard, although its call has c/err/e1", async () => {
    const xml = guarded('<spawns><spawn sourceId="s__err__e1" targetId="s__catch" expressionId="g1"/></spawns>', [
      ['<subProcesses>\n            </subProcesses>', '<subProcesses><subProcess id="s__catch" k:id="s/catch" k:multiplicity="catch"/></subProcesses>'],
    ]);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "c__section:", event: "s/err/e1" }]);
  });

  it("checks the error event at the call in its turn: unhandled there, it is refused at the call", async () => {
    const xml = edit(CALL, ['<include sourceId="c__err__e1" targetId="c__tab"/>', ""]);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "", event: "c/err/e1" }]);
  });
});

describe("rules: identifiers that are names of members of Object.prototype (I13)", () => {
  const HOSTILE = fixture("rules-hostile-ids.xml");

  it("brings no rule down with constructor, toString or valueOf as step, code or block", async () => {
    expect(await findings(HOSTILE)).toEqual([]);
  });

  it("still refuses there what is wrong", async () => {
    const xml = edit(HOSTILE, ['<include sourceId="valueOf__err__toString" targetId="valueOf__tab__toString"/>', ""]);
    await expectFindings(xml, [{ rule: "rule-error-unhandled", model: "", event: "valueOf/err/toString" }]);
    const outside = moved(HOSTILE, event("toString__err__constructor", "toString/err/constructor"), M);
    await expectFindings(outside, [{ rule: "rule-error-region", model: "", event: "toString/err/constructor" }]);
  });
});
