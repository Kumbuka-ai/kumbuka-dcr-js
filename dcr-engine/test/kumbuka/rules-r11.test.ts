// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// R11 (C 0, M 4.4 "Counting instances"; reading p of the order): for every
// block b whose counter sys.<b>.started or sys.<b>.completed a guard reads,
// <b>/spawn of class platform is the only writer of sys.<b>.started, carries
// exactly one spawn relation, without guard, onto a sub-process S it does not
// stand in, no other relation spawns S, the graph of S holds <S>/end of class
// platform, initially included and pending, the only writer of
// sys.<b>.completed, and both counters are declared. One refused graph per
// sub-condition, each rules-base.xml (the loop l, whose guards read
// sys.l.started) changed at one place; accepted: the loop, a quorum, catchers
// without counters, a repetition without counters.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { edit, expectFindings, findings, renamed } from "./rules-helpers";

const BASE = fixture("rules-base.xml");
const SPAWN = '<spawn sourceId="l__spawn" targetId="l__body"/>';
const STARTED_WRITER = '<writeAccess variableId="sys___l___started" eventId="l__spawn"/>';
const COMPLETED_WRITER = '<writeAccess variableId="sys___l___completed" eventId="l__body__end"/>';
const COMPLETED = '<variable id="sys___l___completed" k:name="sys.l.completed" k:domain="int" k:min="0" k:max="2"/>';
const READER = "the counters of l, read by the guard of the response l -> l__spawn: ";

describe("rules: R11, the counters of a repeated sub-process", () => {
  it("accepts the loop of the base", async () => {
    expect(await findings(BASE)).toEqual([]);
  });

  it("accepts a quorum: the rounds of a checked step and the ballots in a round, both counted", async () => {
    expect(await findings(fixture("rules-quorum.xml"))).toEqual([]);
  });

  it("accepts catchers without counters (the base: f/catch/z, f/catch/forced_exit) and a repetition without counters", async () => {
    expect(await findings(fixture("rules-repetition.xml"))).toEqual([]);
  });

  it("names the block and the reading relation in the message", async () => {
    const [f] = await findings(edit(BASE, ['<event id="l__spawn" k:id="l/spawn" k:class="platform"/>', '<event id="l__spawn" k:id="l/spawn" k:class="activity"/>']));
    expect(f.message).toBe(`rule-r11: ${READER}the event l/spawn is not of class platform`);
  });

  it("refuses a block without <b>/spawn", async () => {
    const xml = renamed(renamed(BASE, "l__spawn", "l__go"), "l/spawn", "l/go");
    await expectFindings(xml, [{ rule: "rule-r11", model: "", event: "l/spawn" }]);
  });

  it("refuses <b>/spawn of another class than platform", async () => {
    const xml = edit(BASE, ['<event id="l__spawn" k:id="l/spawn" k:class="platform"/>', '<event id="l__spawn" k:id="l/spawn" k:class="activity"/>']);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", event: "l/spawn" }]);
  });

  it("refuses a second writer of sys.<b>.started", async () => {
    const xml = edit(BASE, [STARTED_WRITER, `${STARTED_WRITER}<writeAccess variableId="sys___l___started" eventId="l__start"/>`]);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", variable: "sys.l.started", event: "l/spawn" }]);
  });

  it("refuses <b>/spawn without a spawn relation", async () => {
    await expectFindings(edit(BASE, [SPAWN, ""]), [{ rule: "rule-r11", model: "", event: "l/spawn" }]);
  });

  it("refuses <b>/spawn with two spawn relations", async () => {
    const xml = edit(BASE, [SPAWN, `${SPAWN}<spawn sourceId="l__spawn" targetId="f__catch__z"/>`]);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", event: "l/spawn" }]);
  });

  it("refuses a guard on the spawn relation of <b>/spawn", async () => {
    const xml = edit(BASE, [SPAWN, '<spawn sourceId="l__spawn" targetId="l__body" expressionId="g1"/>']);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", relation: "spawn l__spawn -> l__body" }]);
  });

  it("refuses a spawn relation of <b>/spawn onto an event", async () => {
    const xml = edit(BASE, [SPAWN, '<spawn sourceId="l__spawn" targetId="l__done"/>']);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", relation: "spawn l__spawn -> l__done" }]);
  });

  it("names a relation in one finding of R11 only: a guarded spawn of <b>/spawn onto an event", async () => {
    const xml = edit(BASE, [SPAWN, '<spawn sourceId="l__spawn" targetId="l__done" expressionId="g1"/>']);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", relation: "spawn l__spawn -> l__done" }]);
    const [f] = await findings(xml);
    expect(f.message).toBe(`rule-r11: ${READER}the spawn l__spawn -> l__done carries a guard and does not spawn a sub-process`);
  });

  it("names a relation in one finding of R11 only, also where two blocks reach it", async () => {
    // a second block k whose spawn event spawns l/body as well, and l/start spawning it a third time
    const xml = edit(
      BASE,
      [SPAWN, `${SPAWN}<spawn sourceId="k__spawn" targetId="l__body"/><spawn sourceId="l__start" targetId="l__body"/>`],
      ['<event id="l__done" k:id="l/done" k:class="platform"/>', '<event id="l__done" k:id="l/done" k:class="platform"/><event id="k__spawn" k:id="k/spawn" k:class="platform"/>'],
      [COMPLETED, `${COMPLETED}<variable id="sys___k___completed" k:name="sys.k.completed" k:domain="int" k:min="0" k:max="2"/>`],
      [COMPLETED_WRITER, `${COMPLETED_WRITER}<writeAccess variableId="sys___k___completed" eventId="l__body__end"/>`],
      [STARTED_WRITER, `${STARTED_WRITER}<writeAccess variableId="sys___k___started" eventId="k__spawn"/>`],
      [
        '<variable id="sys___l___started" k:name="sys.l.started" k:domain="int" k:min="0" k:max="2"/>',
        '<variable id="sys___l___started" k:name="sys.l.started" k:domain="int" k:min="0" k:max="2"/><variable id="sys___k___started" k:name="sys.k.started" k:domain="int" k:min="0" k:max="2"/>',
      ],
      ['<expression id="g2"', '<expression id="g3" value="sys___k___started &lt; 2"/><expression id="g2"'],
      ['<response sourceId="l__start" targetId="l__spawn"/>', '<response sourceId="l__start" targetId="l__spawn"/><response sourceId="l" targetId="k__spawn" expressionId="g3"/>']
    );
    // the blocks in the order of their first reading relation: k (response l -> k__spawn) before l
    await expectFindings(xml, [
      { rule: "rule-r11", model: "", relation: "spawn l__spawn -> l__body", subProcess: "l/body" },
      { rule: "rule-r11", model: "", relation: "spawn l__start -> l__body", subProcess: "l/body" },
      { rule: "rule-r11", model: "", relation: "spawn k__spawn -> l__body", subProcess: "l/body" },
    ]);
  });

  it("refuses <b>/spawn standing in S (and R9 finds the spawn of S from S)", async () => {
    const event = '<event id="l__spawn" k:id="l/spawn" k:class="platform"/>';
    const xml = edit(BASE, [event, ""], ['<event id="l__body__w" k:id="l/body/w" k:class="activity"/>', `<event id="l__body__w" k:id="l/body/w" k:class="activity"/>${event}`]);
    await expectFindings(xml, [
      { rule: "rule-r9", model: "", relation: "spawn l__spawn -> l__body", subProcess: "l/body", event: "l/spawn" },
      { rule: "rule-r11", model: "", event: "l/spawn", subProcess: "l/body" },
    ]);
  });

  it("accepts other relations of <b>/spawn with a guard (C 13)", async () => {
    const exclude = '<exclude sourceId="p__err__x" targetId="p__region"/>';
    const xml = edit(BASE, [exclude, `${exclude}<exclude sourceId="l__spawn" targetId="l" expressionId="g2"/>`]);
    expect(await findings(xml)).toEqual([]);
  });

  it("refuses a second event that spawns S", async () => {
    const xml = edit(BASE, [SPAWN, `${SPAWN}<spawn sourceId="l__start" targetId="l__body"/>`]);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", relation: "spawn l__start -> l__body", subProcess: "l/body" }]);
  });

  it("refuses a graph of S without <S>/end", async () => {
    const xml = renamed(renamed(BASE, "l__body__end", "l__body__fin"), "l/body/end", "l/body/fin");
    await expectFindings(xml, [{ rule: "rule-r11", model: "", event: "l/body/end", subProcess: "l/body" }]);
  });

  it("refuses <S>/end of another class than platform", async () => {
    const xml = edit(BASE, ['<event id="l__body__end" k:id="l/body/end" k:class="platform"/>', '<event id="l__body__end" k:id="l/body/end" k:class="activity"/>']);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", event: "l/body/end" }]);
  });

  it("refuses <S>/end that is not initially pending", async () => {
    const pending = '<pendingResponses>\n                  <event id="l__body__w"/>\n                  <event id="l__body__end"/>';
    const xml = edit(BASE, [pending, '<pendingResponses>\n                  <event id="l__body__w"/>']);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", event: "l/body/end" }]);
  });

  it("refuses <S>/end that is not initially included", async () => {
    const included = '<event id="l__body__w__err__z"/>\n                  <event id="l__body__end"/>';
    const xml = edit(BASE, [included, '<event id="l__body__w__err__z"/>']);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", event: "l/body/end" }]);
  });

  it("refuses a second writer of sys.<b>.completed", async () => {
    const xml = edit(BASE, [COMPLETED_WRITER, `${COMPLETED_WRITER}<writeAccess variableId="sys___l___completed" eventId="l__body__w"/>`]);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", variable: "sys.l.completed", event: "l/body/end" }]);
  });

  it("refuses a block whose sys.<b>.completed is not declared, also where only started is read", async () => {
    const xml = edit(BASE, [COMPLETED, ""], [COMPLETED_WRITER, ""]);
    await expectFindings(xml, [{ rule: "rule-r11", model: "", variable: "sys.l.completed" }]);
  });

  it("checks no counter that no guard reads: the base without the guards of l is accepted with a second writer of sys.l.started", async () => {
    const xml = edit(
      BASE,
      ['<response sourceId="l" targetId="l__spawn" expressionId="g1"/>', '<response sourceId="l" targetId="l__spawn"/>'],
      ['<response sourceId="l" targetId="l__forced" expressionId="g2"/>', '<response sourceId="l" targetId="l__forced"/>'],
      ['<include sourceId="l" targetId="l__forced" expressionId="g2"/>', '<include sourceId="l" targetId="l__forced"/>'],
      [STARTED_WRITER, `${STARTED_WRITER}<writeAccess variableId="sys___l___started" eventId="l__start"/>`]
    );
    expect(await findings(xml)).toEqual([]);
  });
});
