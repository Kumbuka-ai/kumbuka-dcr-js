// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Guards in the import of a process model file (FORMAT 5.2, 10b, 14 step 4;
// docs/facts/guards.md). The fixture kumbuka-guards.xml is a Kumbuka model with
// a guard on four relations of its main graph (g1 to g4), one in the graph of
// the sub-process `runde` (r1) and one in the embedded model `teil` that the
// call `aufruf` places at `aufruf/section` (t1).

import { describe, expect, it } from "vitest";
import { evaluateKumbukaGuard, importProcessModel } from "../../index";
import type { Finding, ImportResult, KumbukaGraph } from "../../index";
import { fixture, rules, upstreamReference, variant } from "./helpers";

const GUARDS = "kumbuka-guards.xml";

const ORIGINAL: { [id: string]: string } = {
  g1: "pruefen___eilig",
  g2: "pruefen___outcome = 2",
  g3: "sys___zaehlen___runden &lt; 3",
  g4: "pruefen___betrag + 1 &gt; 999999999999999",
  r1: "runde__arbeit___fertig &amp;&amp; pruefen___eilig",
  t1: "teil___ok",
};

// the text of a guard as an attribute value; a tab and a line break are
// written as character references, so that they reach the guard unchanged
// (a literal one is normalised to a space by every XML reader)
const attribute = (guard: string) =>
  guard
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\t/g, "&#9;")
    .replace(/\n/g, "&#10;");

function withGuards(guards: { [id: string]: string }, xml = fixture(GUARDS)): string {
  for (const [id, guard] of Object.entries(guards)) {
    const from = `<expression id="${id}" value="${ORIGINAL[id]}">`;
    if (xml.split(from).length !== 2) throw new Error(`${from} does not occur exactly once`);
    xml = xml.replace(from, `<expression id="${id}" value="${attribute(guard)}">`);
  }
  return xml;
}

async function refused(xml: string): Promise<Finding[]> {
  const result = await importProcessModel(xml);
  expect(result.ok).toBe(false);
  if (result.ok) return [];
  expect(result.mode).toBe("kumbuka");
  return result.findings;
}

async function accepted(xml: string): Promise<KumbukaGraph> {
  const result: ImportResult = await importProcessModel(xml);
  if (!result.ok) expect(result.findings).toEqual([]);
  expect(result.ok && result.mode).toBe("kumbuka");
  return (result as { graph: KumbukaGraph }).graph;
}

const ruleOf = async (id: string, guard: string) => rules(await refused(withGuards({ [id]: guard })));

describe("Kumbuka model: guards outside the subset refuse the import", () => {
  it("refuses a guard outside the subset in a Kumbuka model", async () => {
    const findings = await refused(withGuards({ g2: "pruefen___outcome == 2" }));
    expect(rules(findings)).toEqual(["G1"]);
    expect(findings[0]).toMatchObject({
      rule: "G1",
      expression: "g2",
      relations: ["response pruefen -> melden"],
      element: "expression",
    });
    expect(findings[0].line).toBeTypeOf("number");
    // the message as check.py writes it for the same guard
    expect(findings[0].message).toBe("G1: guard g2 = 'pruefen___outcome == 2': unexpected '=' in a sum");
  });

  it("G1 refuses a tab between the tokens of a guard", async () => {
    expect(await ruleOf("g2", "pruefen___outcome\t= 2")).toEqual(["G1"]);
  });

  it("G1 refuses a line break in a guard", async () => {
    const findings = await refused(withGuards({ g2: "pruefen___outcome = 2 &&\ntrue" }));
    expect(rules(findings)).toEqual(["G1"]);
    expect(findings[0].message).toBe("G1: guard g2 = 'pruefen___outcome = 2 &&\\ntrue': unexpected character at 24: '\\ntrue'");
  });

  it("G1 accepts 32 parentheses and refuses 33", async () => {
    const nested = (n: number) => "(".repeat(n) + "pruefen___eilig" + ")".repeat(n);
    await accepted(withGuards({ g1: nested(32) }));
    expect(await ruleOf("g1", nested(33))).toEqual(["G1"]);
    // the depth counts parentheses around sums as well
    await accepted(withGuards({ g3: "sys___zaehlen___runden = " + "(".repeat(32) + "1" + ")".repeat(32) }));
    expect(await ruleOf("g3", "sys___zaehlen___runden = " + "(".repeat(33) + "1" + ")".repeat(33))).toEqual(["G1"]);
  });

  it("G1 accepts any number of negations", async () => {
    await accepted(withGuards({ g1: "!".repeat(40) + "pruefen___eilig" }));
    await accepted(withGuards({ g1: "! ! ! pruefen___eilig" }));
  });

  it("G1 refuses syntax outside the grammar", async () => {
    expect(await ruleOf("g2", 'pruefen___outcome = "nok"')).toEqual(["G1"]);
    expect(await ruleOf("g1", "pruefen___eilig(1)")).toEqual(["G1"]);
    expect(await ruleOf("g1", "Abs(1) = 1")).toEqual(["G1"]);
    expect(await ruleOf("g1", "pruefen___eilig & pruefen___eilig")).toEqual(["G1"]);
    expect(await ruleOf("g3", "-1 < sys___zaehlen___runden")).toEqual(["G1"]);
    expect(await ruleOf("g1", "true ||")).toEqual(["G1"]);
    expect(await ruleOf("g1", "")).toEqual(["G1"]);
    expect(await ruleOf("g3", "1")).toEqual(["G1"]);
    expect(await ruleOf("g3", "(sys___zaehlen___runden = 1) = true")).toEqual(["G1"]);
  });

  it("reads a function call over an undeclared name as an undeclared variable (G1v), as check.py does", async () => {
    expect(await ruleOf("g3", "abs(sys___zaehlen___runden) = 1")).toEqual(["G1v"]);
  });

  it("G1v refuses a variable no graph declares", async () => {
    expect(await ruleOf("g2", "fehlt___x = 1")).toEqual(["G1v"]);
  });

  it("G1v refuses the variable of a sub-process read in the main graph", async () => {
    const findings = await refused(withGuards({ g1: "runde__arbeit___fertig" }));
    expect(rules(findings)).toEqual(["G1v"]);
    expect(findings[0]).toMatchObject({ expression: "g1", relations: ["condition pruefen -> melden"] });
  });

  it("G1v accepts the variable of the main graph read in a sub-process", async () => {
    const graph = await accepted(fixture(GUARDS));
    const r1 = graph.kumbuka.relations.find((r) => r.expressionId === "r1")!;
    expect(Object.keys(r1.parsedGuard!.variables).sort()).toEqual(["pruefen___eilig", "runde__arbeit___fertig"]);
  });

  it("G1v refuses a variable of the caller read in an embedded model", async () => {
    const findings = await refused(withGuards({ t1: "pruefen___eilig" }));
    expect(rules(findings)).toEqual(["G1v"]);
    expect(findings[0]).toMatchObject({ expression: "t1", relations: ["condition teil -> weiter"] });
  });

  it("G1v refuses a variable of an embedded model read by its caller", async () => {
    expect(await ruleOf("g1", "teil___ok")).toEqual(["G1v"]);
  });

  it("G1b refuses a bool variable in a comparison", async () => {
    expect(await ruleOf("g1", "pruefen___eilig = 1")).toEqual(["G1b"]);
    expect(await ruleOf("g1", "pruefen___eilig != pruefen___eilig")).toEqual(["G1b"]);
  });

  it("G1i refuses an int variable outside a comparison", async () => {
    expect(await ruleOf("g3", "sys___zaehlen___runden")).toEqual(["G1i"]);
    expect(await ruleOf("g3", "!sys___zaehlen___runden")).toEqual(["G1i"]);
  });

  it("G1e refuses an enum variable compared with an enum, in a sum or alone", async () => {
    expect(await ruleOf("g2", "pruefen___outcome = pruefen___outcome")).toEqual(["G1e"]);
    expect(await ruleOf("g2", "pruefen___outcome + 1 = 2")).toEqual(["G1e"]);
    expect(await ruleOf("g2", "pruefen___outcome = sys___zaehlen___runden")).toEqual(["G1e"]);
    expect(await ruleOf("g2", "pruefen___outcome")).toEqual(["G1e"]);
  });

  it("G1e accepts an enum alone on its side, in parentheses, against integer literals", async () => {
    await accepted(withGuards({ g2: "(pruefen___outcome) = 1 + 1" }));
    await accepted(withGuards({ g2: "((pruefen___outcome)) = ((1))" }));
    await accepted(withGuards({ g2: "3 != pruefen___outcome" }));
  });

  it("collects every guard that leaves the subset, with its rule, expression, relation and place", async () => {
    const findings = await refused(withGuards({ g1: "pruefen___eilig = 1", g3: "sys___zaehlen___runden", t1: "x y" }));
    expect(findings.map((f) => [f.rule, f.expression, f.relations])).toEqual([
      ["G1b", "g1", ["condition pruefen -> melden"]],
      ["G1i", "g3", ["include zaehlen -> melden"]],
      ["G1v", "t1", ["condition teil -> weiter"]],
    ]);
    for (const f of findings) expect(f.line).toBeTypeOf("number");
  });

  it("checks an expression that no relation names", async () => {
    const xml = variant(
      GUARDS,
      `<expression id="g4" value="${ORIGINAL.g4}"></expression>`,
      `<expression id="g4" value="${ORIGINAL.g4}"></expression>\n        <expression id="g5" value="pruefen___eilig = 1"></expression>`
    );
    const findings = await refused(xml);
    expect(findings).toMatchObject([{ rule: "G1b", expression: "g5", relations: [] }]);
  });
});

describe("Kumbuka model: the parsed guard at its relation", () => {
  it("hangs the parsed guard at every guarded relation, the variables of a placed model prefixed", async () => {
    const graph = await accepted(fixture(GUARDS));
    const guarded = graph.kumbuka.relations
      .filter((r) => r.expressionId !== undefined)
      .map((r) => [r.expressionId, r.parsedGuard!.text, Object.keys(r.parsedGuard!.variables)]);
    expect(guarded).toEqual([
      ["r1", "runde__arbeit___fertig && pruefen___eilig", ["runde__arbeit___fertig", "pruefen___eilig"]],
      ["g1", "pruefen___eilig", ["pruefen___eilig"]],
      ["g2", "pruefen___outcome = 2", ["pruefen___outcome"]],
      ["g4", "pruefen___betrag + 1 > 999999999999999", ["pruefen___betrag"]],
      ["g3", "sys___zaehlen___runden < 3", ["sys___zaehlen___runden"]],
      ["t1", "teil___ok", ["aufruf__section:teil___ok"]],
    ]);
    for (const r of graph.kumbuka.relations.filter((r) => r.expressionId === undefined))
      expect(r.parsedGuard).toBeUndefined();
    // the engine still sees the relations unguarded: the meaning is stage V2
    expect(graph.guardMap).toBeUndefined();
  });

  it("evaluates the guards of the imported graph over an assignment of its variables", async () => {
    const graph = await accepted(fixture(GUARDS));
    const guard = (id: string) => graph.kumbuka.relations.find((r) => r.expressionId === id)!.parsedGuard!;
    expect(evaluateKumbukaGuard(guard("t1"), { "aufruf__section:teil___ok": true })).toEqual({ ok: true, value: true });
    expect(evaluateKumbukaGuard(guard("g2"), { pruefen___outcome: 2 })).toEqual({ ok: true, value: true });
    expect(evaluateKumbukaGuard(guard("g2"), { pruefen___outcome: 3 })).toEqual({ ok: true, value: false });
    // an integer comparison near 10^15, with a sum above it, exact
    expect(evaluateKumbukaGuard(guard("g4"), { pruefen___betrag: 999999999999999 })).toEqual({ ok: true, value: true });
    expect(evaluateKumbukaGuard(guard("g4"), { pruefen___betrag: 999999999999998 })).toEqual({ ok: true, value: false });
    expect(evaluateKumbukaGuard(guard("r1"), { runde__arbeit___fertig: true })).toEqual({
      ok: false,
      reason: "missing",
      missing: ["pruefen___eilig"],
    });
  });
});

describe("a graph without the root declaration: guards dropped with a warning", () => {
  it("imports a foreign graph with guards and k: attributes below the root with the upstream result and names the dropped guards", async () => {
    const xml = fixture("upstream-k-below-root.xml");
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.warnings).toEqual([
      {
        rule: "upstream-guards-dropped",
        expressions: ["g1"],
        message:
          'upstream-guards-dropped: 1 relation(s) name a guard expression; the upstream import drops them: g1 = "bestellen___eilig"',
      },
    ]);
  });

  it("does not check the guards of a foreign graph: a guard outside the subset changes nothing", async () => {
    const plain = fixture("upstream-k-below-root.xml");
    const xml = variant(
      "upstream-k-below-root.xml",
      '<expression id="g1" value="bestellen___eilig">',
      '<expression id="g1" value="bestellen___eilig == &quot;x&quot;">'
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.graph).toEqual(await upstreamReference(plain));
    expect(result.warnings.map((w) => w.expressions)).toEqual([["g1"]]);
  });
});

describe("Kumbuka model: names of Object.prototype as variables", () => {
  // `constructor` is an identifier of the grammar; `toString`, `__proto__`,
  // `hasOwnProperty`, `valueOf` are not (upper-case letter, leading `_`)
  const withVariables = (...variables: string[]) =>
    variant(
      GUARDS,
      '<variable id="pruefen___eilig" k:domain="bool" k:name="pruefen.eilig"></variable>',
      ['<variable id="pruefen___eilig" k:domain="bool" k:name="pruefen.eilig"></variable>', ...variables].join("\n        ")
    );

  it("refuses constructor as an undeclared variable (G1v), in the main graph and in an embedded model", async () => {
    expect(await ruleOf("g1", "constructor")).toEqual(["G1v"]);
    expect(await ruleOf("g3", "constructor < 3")).toEqual(["G1v"]);
    expect(await ruleOf("t1", "constructor")).toEqual(["G1v"]);
  });

  it("refuses toString, __proto__, hasOwnProperty and valueOf when lexed (G1)", async () => {
    for (const name of ["toString", "__proto__", "hasOwnProperty", "valueOf"]) expect(await ruleOf("g1", name), name).toEqual(["G1"]);
  });

  it("accepts constructor declared as bool and evaluates it", async () => {
    const xml = withVariables('<variable id="constructor" k:domain="bool" k:name="x.constructor"></variable>');
    const graph = await accepted(withGuards({ g1: "constructor && pruefen___eilig" }, xml));
    const g1 = graph.kumbuka.relations.find((r) => r.expressionId === "g1")!.parsedGuard!;
    expect(Object.keys(g1.variables)).toEqual(["constructor", "pruefen___eilig"]);
    expect(evaluateKumbukaGuard(g1, { constructor: true, pruefen___eilig: true } as any)).toEqual({ ok: true, value: true });
    expect(evaluateKumbukaGuard(g1, { constructor: false, pruefen___eilig: true } as any)).toEqual({ ok: true, value: false });
    expect(evaluateKumbukaGuard(g1, { pruefen___eilig: true })).toEqual({ ok: false, reason: "missing", missing: ["constructor"] });
  });

  it("accepts constructor declared as int and evaluates it", async () => {
    const xml = withVariables('<variable id="constructor" k:domain="int" k:max="9" k:min="0" k:name="x.constructor"></variable>');
    const graph = await accepted(withGuards({ g3: "constructor < 3" }, xml));
    const g3 = graph.kumbuka.relations.find((r) => r.expressionId === "g3")!.parsedGuard!;
    expect(evaluateKumbukaGuard(g3, { constructor: 2 } as any)).toEqual({ ok: true, value: true });
    expect(evaluateKumbukaGuard(g3, { constructor: 3 } as any)).toEqual({ ok: true, value: false });
    expect(evaluateKumbukaGuard(g3, {})).toEqual({ ok: false, reason: "missing", missing: ["constructor"] });
  });

  it("holds variables named constructor and __proto__ in the graph as own entries", async () => {
    const xml = withVariables(
      '<variable id="constructor" k:domain="bool" k:name="x.constructor"></variable>',
      '<variable id="__proto__" k:domain="int" k:max="9" k:min="0" k:name="x.proto"></variable>'
    );
    const graph = await accepted(xml);
    for (const name of ["constructor", "__proto__"])
      expect(Object.prototype.hasOwnProperty.call(graph.kumbuka.variables, name), name).toBe(true);
    expect(graph.kumbuka.variables["__proto__"].domain).toEqual({ type: "int", min: 0, max: 9 });
    expect(graph.kumbuka.variables["constructor"].domain).toEqual({ type: "bool" });
  });
});

describe("a graph without the root declaration: the warning comes from the structure, not the text", () => {
  it("names no expression for relation markup inside a comment", async () => {
    const xml = variant(
      "upstream-k-below-root.xml",
      "      <conditions>\n",
      '      <!-- <condition expressionId="fake" sourceId="bestellen" targetId="liefern"> -->\n      <conditions>\n'
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.warnings.map((w) => w.expressions)).toEqual([["g1"]]);
    expect(result.warnings[0].message).not.toContain("fake");
  });

  it("names the whole text of an expression with > in its value", async () => {
    const xml = variant("upstream-k-below-root.xml", '<expression id="g1" value="bestellen___eilig">', '<expression id="g1" value="x > 1">');
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.warnings).toEqual([
      {
        rule: "upstream-guards-dropped",
        expressions: ["g1"],
        message: 'upstream-guards-dropped: 1 relation(s) name a guard expression; the upstream import drops them: g1 = "x > 1"',
      },
    ]);
  });

  it("resolves an expression in the graph of its relation", async () => {
    // the sub-process graph gets an expression g1 of its own; the relation of the main graph names the main g1
    const xml = variant(
      "upstream-k-below-root.xml",
      "                <expressions></expressions>",
      '                <expressions><expression id="g1" value="anders"></expression></expressions>'
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.warnings[0].message).toContain('g1 = "bestellen___eilig"');
  });

  it("warns that the guards could not be read when the structural reading fails", async () => {
    const xml = fixture("upstream-k-below-root.xml").replace("</dcrgraph>\n", "");
    const graph = await upstreamReference(fixture("upstream-k-below-root.xml"));
    const result = await importProcessModel(xml, undefined, { upstream: async () => graph });
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.warnings.map((w) => w.rule)).toEqual(["upstream-guards-unread"]);
  });

  // only the relations upstream reads count: dcrgraph/specification/constraints/<group>/<relation>
  it("names no expression for relation markup outside the constraints of a graph", async () => {
    const plain = fixture("upstream-k-below-root.xml");
    const xml = variant(
      "upstream-k-below-root.xml",
      "      <labels></labels>\n      <labelMappings></labelMappings>\n      <expressions>",
      '      <labels></labels>\n      <labelMappings></labelMappings>\n      <conditions><condition expressionId="fake" sourceId="bestellen" targetId="liefern"></condition></conditions>\n      <expressions>'
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.graph).toEqual(await upstreamReference(plain));
    expect(result.warnings.map((w) => w.expressions)).toEqual([["g1"]]);
    expect(result.warnings[0].message).not.toContain("fake");
  });

  it("names no expression for relation markup in CDATA under resources", async () => {
    const xml = variant(
      "upstream-k-below-root.xml",
      "      <labels></labels>\n      <labelMappings></labelMappings>\n      <expressions>",
      '      <labels></labels>\n      <labelMappings></labelMappings>\n      <![CDATA[<conditions><condition expressionId="fake" sourceId="bestellen" targetId="liefern"></condition></conditions>]]>\n      <expressions>'
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.warnings.map((w) => w.expressions)).toEqual([["g1"]]);
  });

  it("names an expression id of two graphs once per graph, each with its own text", async () => {
    // the graph of the sub-process gets an expression g1 of its own and a relation that names it
    let xml = variant(
      "upstream-k-below-root.xml",
      "                <expressions></expressions>",
      '                <expressions><expression id="g1" value="anders"></expression></expressions>'
    );
    const from = "                <conditions></conditions>";
    expect(xml.split(from).length).toBe(2);
    xml = xml.replace(
      from,
      '                <conditions><condition expressionId="g1" sourceId="runde__arbeit" targetId="runde__arbeit"><custom><id id="c_runde"></id></custom></condition></conditions>'
    );
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    expect(result.warnings).toEqual([
      {
        rule: "upstream-guards-dropped",
        expressions: ["g1", "g1"],
        message:
          'upstream-guards-dropped: 2 relation(s) name a guard expression; the upstream import drops them: g1 = "bestellen___eilig", g1 = "anders"',
      },
    ]);
  });
});
