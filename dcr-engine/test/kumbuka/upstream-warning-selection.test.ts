// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The warning of a graph without the root declaration names the guards of
// exactly the relations the portal converter reads (docs/facts/guards.md
// G-F10): of every group under the first `constraints` of a graph, the first
// element of that name; of it, every child named like its first child,
// whatever that name is; `templateSpawn` included.

import { describe, expect, it } from "vitest";
import { importProcessModel } from "../../index";
import { upstreamReference, variant } from "./helpers";

const SOURCE = "upstream-k-below-root.xml";

const RESPONSE_GROUP =
  '      <responses>\n        <response expressionId="g1" sourceId="bestellen" targetId="liefern">\n          <custom>\n            <id id="response_bestellen_liefern"></id>\n          </custom>\n        </response>\n      </responses>\n';
const CONDITION =
  '        <condition sourceId="bestellen" targetId="liefern">\n          <custom>\n            <id id="condition_bestellen_liefern"></id>\n          </custom>\n        </condition>\n';

const DROPPED_G1 = {
  rule: "upstream-guards-dropped",
  expressions: ["g1"],
  message: 'upstream-guards-dropped: 1 relation(s) name a guard expression; the upstream import drops them: g1 = "bestellen___eilig"',
};

// the guarded response as first child of `conditions`, followed by an
// unguarded condition; `responses` empty
function responseUnderConditions(): string {
  const moved = variant(SOURCE, RESPONSE_GROUP, "      <responses></responses>\n");
  const from = `      <conditions>\n${CONDITION}      </conditions>\n`;
  const to =
    '      <conditions>\n        <response expressionId="g1" sourceId="bestellen" targetId="liefern">\n          <custom>\n            <id id="response_bestellen_liefern"></id>\n          </custom>\n        </response>\n' +
    CONDITION +
    "      </conditions>\n";
  const at = moved.indexOf(from);
  if (at < 0 || moved.indexOf(from, at + 1) >= 0) throw new Error("the conditions group does not occur exactly once");
  return moved.slice(0, at) + to + moved.slice(at + from.length);
}

describe("a graph without the root declaration: the warning follows the selection of the portal converter", () => {
  it("names the guard of a response that is the first child of conditions", async () => {
    const xml = responseUnderConditions();
    expect(xml).toContain('<conditions>\n        <response expressionId="g1"');
    expect(xml).toContain("<responses></responses>");
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect([...result.graph.responseTo["bestellen"]]).toContain("liefern");
    expect(result.warnings).toEqual([DROPPED_G1]);
  });

  it("names the guard of a templateSpawn under templateSpawns", async () => {
    // the response loses its guard; the templateSpawn is the only guarded relation
    const xml = variant(
      SOURCE,
      `${RESPONSE_GROUP}      <coresponses></coresponses>`,
      `${RESPONSE_GROUP.replace(' expressionId="g1"', "")}      <coresponses></coresponses>`
    ).replace(
      "      <templateSpawns></templateSpawns>\n    </constraints>\n  </specification>\n  <runtime>",
      '      <templateSpawns>\n        <templateSpawn expressionId="g1" sourceId="storno" targetId="runde">\n          <custom>\n            <id id="templateSpawn_storno_runde"></id>\n          </custom>\n        </templateSpawn>\n      </templateSpawns>\n    </constraints>\n  </specification>\n  <runtime>'
    );
    expect(xml.match(/expressionId=/g)).toEqual(["expressionId="]);
    expect(xml).toContain('<templateSpawn expressionId="g1" sourceId="storno" targetId="runde">');
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.warnings).toEqual([DROPPED_G1]);
  });

  it("names no guard of a relation that is not named like the first child of its group", async () => {
    // the converter reads the unguarded response, the first child, and not the guarded condition after it
    const xml = variant(
      SOURCE,
      `      <conditions>\n${CONDITION}      </conditions>\n${RESPONSE_GROUP}`,
      `      <conditions>\n        <response sourceId="bestellen" targetId="liefern"></response>\n${CONDITION.replace("<condition ", '<condition expressionId="g1" ')}      </conditions>\n      <responses></responses>\n`
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.warnings).toEqual([]);
  });
});

describe("a graph without the root declaration whose root is not closed, on the built-in upstream path", () => {
  it("fails with upstream-import and gives no warning", async () => {
    const xml = variant(SOURCE, "  </runtime>\n</dcrgraph>\n", "  </runtime>\n");
    expect(xml.endsWith("  </runtime>\n")).toBe(true);
    const result = await importProcessModel(xml);
    expect(result.ok).toBe(false);
    expect(result.mode).toBe("upstream");
    expect(Object.prototype.hasOwnProperty.call(result, "warnings")).toBe(false);
    if (result.ok) return;
    expect(result.findings).toEqual([
      { rule: "upstream-import", message: "upstream-import: the upstream portal converter refused the graph" },
    ]);
  });
});
