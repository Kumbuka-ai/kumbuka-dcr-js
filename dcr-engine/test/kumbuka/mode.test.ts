// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { importProcessModel, moddleToDCR } from "../../index";
import { fixture, rules, variant } from "./helpers";

// The unchanged upstream path, written out here on its own so that the
// comparison does not rest on the importer's code: the portal converter of
// the modeler, the dcr-js moddle, the shapes the diagram-js importer builds,
// moddleToDCR.
async function upstreamReference(xml: string) {
  const converter = (await import("../../../modeler/lib/DCRPortalConverter" as string)).default;
  const DCRModdle = (await import("../../../modeler/lib/moddle/index.js" as string)).default;
  const dcrjsXml = await converter(xml);
  expect(dcrjsXml).toBeTypeOf("string");
  const { rootElement } = await DCRModdle().fromXML(dcrjsXml, "dcr:Definitions");
  const shapes: any[] = [];
  const walk = (bo: any): any => {
    const shape = { id: bo.id, type: bo.$type, businessObject: bo, children: [] as any[] };
    shapes.push(shape);
    for (const c of bo.boardElements ?? []) shape.children.push(walk(c));
    return shape;
  };
  walk(rootElement.rootElements[0]);
  return moddleToDCR({
    filter: (f: (s: any) => boolean) => shapes.filter(f),
    get: (id: string) => shapes.find((s) => s.id === id),
  });
}

const ROOT_DECLARATION = 'xmlns:k="urn:kumbuka:process-model:1"';

describe("mode chosen at the root", () => {
  it("reads a root with urn:kumbuka:process-model:1 as a Kumbuka model", async () => {
    const result = await importProcessModel(fixture("kumbuka-variables.xml"));
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("kumbuka");
  });

  for (const version of ["2", "0", "1.1"])
    it(`refuses a root with urn:kumbuka:process-model:${version}`, async () => {
      const xml = variant("kumbuka-variables.xml", ROOT_DECLARATION, `xmlns:k="urn:kumbuka:process-model:${version}"`);
      const result = await importProcessModel(xml);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.mode).toBe("kumbuka");
      expect(rules(result.findings)).toEqual(["10c-namespace"]);
      expect(result.findings[0].message).toContain(`urn:kumbuka:process-model:${version}`);
    });

  it("refuses another version also under another prefix and as default namespace", async () => {
    for (const declaration of ['xmlns:p="urn:kumbuka:process-model:2"', 'xmlns="urn:kumbuka:process-model:2"']) {
      const xml = variant("upstream-portal.xml", '<dcrgraph title="Bestellung">', `<dcrgraph ${declaration} title="Bestellung">`);
      const result = await importProcessModel(xml);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(rules(result.findings)).toEqual(["10c-namespace"]);
    }
  });

  it("imports a graph without a root declaration as upstream does", async () => {
    const xml = fixture("upstream-portal.xml");
    const result = await importProcessModel(xml);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
    // the upstream path keeps no guard; the import says so
    expect(result.graph.guardMap).toBeUndefined();
    expect(result.warnings.map((w) => w.rule)).toEqual(["upstream-guards-dropped"]);
  });

  it("imports a graph with Kumbuka attributes below the root and the declaration on a child as upstream does", async () => {
    const xml = fixture("upstream-k-below-root.xml");
    const result = await importProcessModel(xml);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("upstream");
    if (!result.ok) return;
    const reference = await upstreamReference(xml);
    expect(result.graph).toEqual(reference);
    // and the Kumbuka attributes change nothing against the same graph without them
    expect(reference).toEqual(await upstreamReference(fixture("upstream-portal.xml")));
  });

  it("imports a graph with Kumbuka attributes and no declaration at all as upstream does", async () => {
    const xml = variant("upstream-k-below-root.xml", ` ${ROOT_DECLARATION}`, "");
    const result = await importProcessModel(xml);
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
  });

  it("passes the bytes of a foreign graph to the upstream path as text", async () => {
    const xml = fixture("upstream-portal.xml");
    const result = await importProcessModel(new TextEncoder().encode(xml));
    expect(result.ok && result.mode).toBe("upstream");
    if (!result.ok) return;
    expect(result.graph).toEqual(await upstreamReference(xml));
  });

  it("reports a graph the upstream path refuses as refused in upstream mode", async () => {
    const result = await importProcessModel(variant("kumbuka-subprocess-source.xml", ` ${ROOT_DECLARATION}`, ""));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.mode).toBe("upstream");
    expect(rules(result.findings)).toEqual(["upstream-import"]);
  });
});
