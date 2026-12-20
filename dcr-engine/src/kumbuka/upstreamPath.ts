// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The unchanged upstream import of a portal graph, the way the app of dcr-js
// opens a portal file: modeler/lib/DCRPortalConverter turns portal XML into
// dcr-js XML, the dcr-js moddle reads it into business objects, and
// moddleToDCR builds the graph from an element registry. The registry the
// diagram-js importer fills is rebuilt here from the business objects: one
// shape per board element with its type, business object and children. No
// upstream file is changed; the modules are loaded from the modeler workspace.

import type { DCRGraphS } from "../types";
import { moddleToDCR } from "../graphConversion";

const CONVERTER = "../../../modeler/lib/DCRPortalConverter";
const MODDLE = "../../../modeler/lib/moddle/index.js";

interface Shape {
  id: string;
  type: string;
  businessObject: any;
  children: Shape[];
}

export function elementRegistry(definitions: any) {
  const all: Shape[] = [];
  const shapeOf = (bo: any): Shape => {
    const shape: Shape = { id: bo.id, type: bo.$type, businessObject: bo, children: [] };
    all.push(shape);
    for (const child of bo.boardElements ?? []) shape.children.push(shapeOf(child));
    return shape;
  };
  shapeOf(definitions.rootElements[0]);
  return {
    filter: (f: (shape: Shape) => boolean) => all.filter(f),
    get: (id: string) => all.find((shape) => shape.id === id),
  };
}

export class UpstreamImportError extends Error {}

export async function upstreamImport(portalXml: string): Promise<DCRGraphS> {
  const converter = (await import(CONVERTER)).default;
  const DCRModdle = (await import(MODDLE)).default;
  // the converter logs and swallows its own errors and then returns undefined
  const dcrjsXml: string | undefined = await converter(portalXml);
  if (dcrjsXml === undefined)
    throw new UpstreamImportError("the upstream portal converter refused the graph");
  const { rootElement } = await DCRModdle().fromXML(dcrjsXml, "dcr:Definitions");
  return moddleToDCR(elementRegistry(rootElement));
}
