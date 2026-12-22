// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

import { readFileSync } from "node:fs";
import path from "node:path";

export const FIXTURES = path.join(__dirname, "fixtures");

export function fixture(name: string): string {
  return readFileSync(path.join(FIXTURES, name), "utf8");
}

// One change against a fixture: `from` must occur exactly once.
export function variant(name: string, from: string, to: string): string {
  const text = fixture(name);
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw new Error(`"${from}" does not occur exactly once in ${name}`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

export const rules = (findings: Array<{ rule: string }>) => [...new Set(findings.map((f) => f.rule))];

// The unchanged upstream path, written out here on its own so that a
// comparison does not rest on the importer's code: the portal converter of
// the modeler, the dcr-js moddle, the shapes the diagram-js importer builds,
// moddleToDCR.
export async function upstreamReference(xml: string) {
  const { moddleToDCR } = await import("../../index");
  const converter = (await import("../../../modeler/lib/DCRPortalConverter" as string)).default;
  const DCRModdle = (await import("../../../modeler/lib/moddle/index.js" as string)).default;
  const dcrjsXml = await converter(xml);
  if (typeof dcrjsXml !== "string") throw new Error("the upstream portal converter refused the graph");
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
