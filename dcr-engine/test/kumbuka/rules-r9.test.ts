// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// R9 (C 0, M 11.3; reading o of the order): no relation between a sub-process
// S and an element in S or deeper, in either direction and of any kind, except
// an exclude from an element in S onto S. Every refused graph is
// rules-base.xml with one relation added; rules-base.xml itself is the graph
// accepted, with an exclude of l/body by the error event of its body and a
// milestone from l/body onto l/done, which stands outside it.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { edit, expectFindings, findings } from "./rules-helpers";

const BASE = fixture("rules-base.xml");
const ANCHOR = '<milestone sourceId="l__body" targetId="l__done"/>';
const withMilestone = (source: string, target: string) =>
  edit(BASE, [ANCHOR, `${ANCHOR}<milestone sourceId="${source}" targetId="${target}"/>`]);
const SPAWN_ANCHOR = '<spawn sourceId="l__forced" targetId="f__catch__forced_exit"/>';
const withSpawn = (source: string, target: string) =>
  edit(BASE, [SPAWN_ANCHOR, `${SPAWN_ANCHOR}<spawn sourceId="${source}" targetId="${target}"/>`]);

describe("rules: R9, relations between a sub-process and what stands in it", () => {
  it("accepts the base: an exclude of l/body from an error event in it, a milestone from l/body onto l/done", async () => {
    expect(await findings(BASE)).toEqual([]);
  });

  it("refuses a milestone from S onto an event in S", async () => {
    await expectFindings(withMilestone("l__body", "l__body__w"), [
      { rule: "rule-r9", model: "", relation: "milestone l__body -> l__body__w", subProcess: "l/body", event: "l/body/w" },
    ]);
  });

  it("refuses a spawn of S from an event in S", async () => {
    await expectFindings(withSpawn("f__catch__z__w", "f__catch__z"), [
      { rule: "rule-r9", model: "", relation: "spawn f__catch__z__w -> f__catch__z", subProcess: "f/catch/z", event: "f/catch/z/w" },
    ]);
  });

  it("refuses a milestone from S onto an event one level deeper", async () => {
    await expectFindings(withMilestone("l__body", "l__body__inner__t"), [
      { rule: "rule-r9", model: "", relation: "milestone l__body -> l__body__inner__t", subProcess: "l/body", event: "l/body/inner/t" },
    ]);
  });

  it("refuses a spawn of S from an event one level deeper (and R11 finds a second spawner of l/body)", async () => {
    await expectFindings(withSpawn("l__body__inner__t", "l__body"), [
      { rule: "rule-r9", model: "", relation: "spawn l__body__inner__t -> l__body", subProcess: "l/body", event: "l/body/inner/t" },
      { rule: "rule-r11", model: "", relation: "spawn l__body__inner__t -> l__body", subProcess: "l/body" },
    ]);
  });

  it("refuses a milestone from S onto a nest in S, resolved onto its member", async () => {
    await expectFindings(withMilestone("l__body", "l__body__n"), [
      { rule: "rule-r9", model: "", relation: "milestone l__body -> l__body__n", subProcess: "l/body", event: "l/body/m" },
    ]);
  });

  it("gives one finding per declared relation, also where its nest resolves onto two members in S", async () => {
    const member = '<event id="l__body__m" k:id="l/body/m" k:class="activity"/>';
    const xml = edit(withMilestone("l__body", "l__body__n"), [member, `${member}<event id="l__body__k" k:id="l/body/k" k:class="activity"/>`]);
    await expectFindings(xml, [
      { rule: "rule-r9", model: "", relation: "milestone l__body -> l__body__n", subProcess: "l/body", event: "l/body/m" },
    ]);
  });

  it("refuses an include of S from an event in S: only an exclude is allowed", async () => {
    const xml = edit(BASE, [
      '<include sourceId="q__err__y" targetId="q__tab__y"/>',
      '<include sourceId="q__err__y" targetId="q__tab__y"/><include sourceId="l__body__w" targetId="l__body"/>',
    ]);
    await expectFindings(xml, [
      { rule: "rule-r9", model: "", relation: "include l__body__w -> l__body", subProcess: "l/body", event: "l/body/w" },
    ]);
  });

  it("refuses an exclude from S onto an event in S: the exception runs from inside onto S only", async () => {
    const xml = edit(BASE, [
      '<exclude sourceId="p__err__x" targetId="p__region"/>',
      '<exclude sourceId="p__err__x" targetId="p__region"/><exclude sourceId="l__body" targetId="l__body__w"/>',
    ]);
    await expectFindings(xml, [
      { rule: "rule-r9", model: "", relation: "exclude l__body -> l__body__w", subProcess: "l/body", event: "l/body/w" },
    ]);
  });
});
