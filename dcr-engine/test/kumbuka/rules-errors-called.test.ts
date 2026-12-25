// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The unhandled business error in a called model (C 8, C 12; M 8.2; FORMAT
// 16.1 T6; readings s and t of the order of stage V3), with the handlings of
// the error event s/err/e1 and s/forced of the called model pruefen of
// rules-call.xml: an include or a spawn without guard handles it, also beside
// one with a guard; an include with a guard does not, also where it comes from
// a nest. rules.ts is unchanged by these tests.

import { describe, expect, it } from "vitest";
import { fixture } from "./helpers";
import { edit, expectFindings, findings } from "./rules-helpers";

const CALL = fixture("rules-call.xml");
const FERTIG = '<event id="fertig" k:id="fertig" k:class="platform"/>';

// the called model with the guard g1 (s.on, written by s/err/e1), the error
// tab s/tab/e1, the catcher s/catch, and the given includes and spawns
function handled(includes: string[], spawns: string[] = []): string {
  return edit(
    CALL,
    [FERTIG, `${FERTIG}<event id="s__tab__e1" k:id="s/tab/e1" k:class="activity"/>`],
    ["<subProcesses>\n            </subProcesses>", '<subProcesses><subProcess id="s__catch" k:id="s/catch" k:multiplicity="catch"/></subProcesses>'],
    ["<expressions>\n            </expressions>", '<expressions><expression id="g1" value="s___on"/></expressions>'],
    ["<variables>\n            </variables>", '<variables><variable id="s___on" k:name="s.on" k:domain="bool"/></variables>'],
    ["<writeAccesses>\n              </writeAccesses>", '<writeAccesses><writeAccess variableId="s___on" eventId="s__err__e1"/></writeAccesses>'],
    ["<includes>\n            </includes>", `<includes>${includes.join("")}</includes>`],
    ["<spawns>\n            </spawns>", `<spawns>${spawns.join("")}</spawns>`]
  );
}
const include = (source: string, guarded = false, target = "s__tab__e1") => `<include sourceId="${source}" targetId="${target}"${guarded ? ' expressionId="g1"' : ""}/>`;
const spawn = (source: string, guarded = false) => `<spawn sourceId="${source}" targetId="s__catch"${guarded ? ' expressionId="g1"' : ""}/>`;

describe("rules: the unhandled business error in a called model (addendum to stage V3)", () => {
  it("an include without guard handles it", async () => {
    expect(await findings(handled([include("s__err__e1")]))).toEqual([]);
  });

  it("a spawn without guard handles it", async () => {
    expect(await findings(handled([], [spawn("s__err__e1")]))).toEqual([]);
  });

  it("one with a guard beside one without handles it", async () => {
    // the import refuses one relation twice, so the guarded include goes to fertig
    expect(await findings(handled([include("s__err__e1", true, "fertig"), include("s__err__e1")]))).toEqual([]);
    expect(await findings(handled([include("s__err__e1", true)], [spawn("s__err__e1")]))).toEqual([]);
  });

  it("an include with a guard from the nest it stands in does not handle it, although the call has c/err/e1", async () => {
    await expectFindings(handled([include("s__region", true)]), [
      { rule: "rule-error-unhandled", model: "c__section:", event: "s/err/e1" },
      { rule: "rule-error-unhandled", model: "c__section:", event: "s/forced" },
    ]);
  });

  it("s/forced with only an include with a guard does not handle it, although the call has c/err/forced_exit", async () => {
    await expectFindings(handled([include("s__forced", true)]), [{ rule: "rule-error-unhandled", model: "c__section:", event: "s/forced" }]);
  });
});
