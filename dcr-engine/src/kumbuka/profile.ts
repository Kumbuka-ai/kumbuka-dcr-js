// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The profile of the portal format that FORMAT version 3 writes (FORMAT 5),
// as names per place: which child elements and which attributes an element
// may carry, and which attributes it must carry. The names are taken from
// process-model-file-1.xsd and process-model-k-1.xsd of FORMAT (see
// docs/facts/import.md, I4). This is no XSD validation: order and number of
// children and the types of values are not checked. A name with the prefix
// "k:" is of the Kumbuka namespace, every other name of no namespace. The
// parts the fork reads past (FORMAT 1) are "skip": their content is not read.

import type { Finding } from "./types";
import { KUMBUKA_NS } from "./types";
import type { XElement } from "./safeRead";

type SpecName = string;

interface ElementSpec {
  attributes?: { [name: string]: "required" | "optional" };
  children?: { [name: string]: SpecName };
  skip?: true;
}

// a name of the document is looked up only as an own property: `constructor`
// or `__proto__` must never find a member of Object.prototype
const own = (record: object, name: string) => Object.prototype.hasOwnProperty.call(record, name);

const relations = (element: string): ElementSpec => ({ children: { [element]: "Relation" } });

export const SPECS: { [name: string]: ElementSpec } = {
  Skip: { skip: true },
  Empty: {},
  Graph: {
    attributes: { title: "required" },
    children: {
      "k:process": "Skip",
      specification: "Specification",
      runtime: "Runtime",
      "k:admission": "Skip",
      "k:schedule": "Schedule",
      "k:blocks": "Skip",
      "k:embedded": "Embedded",
    },
  },
  InnerGraph: {
    attributes: { title: "required" },
    children: { specification: "Specification", runtime: "Runtime" },
  },
  Specification: { children: { resources: "Resources", constraints: "Constraints" } },
  Resources: {
    children: {
      events: "Events",
      subProcesses: "SubProcesses",
      labels: "Empty",
      labelMappings: "Empty",
      expressions: "Expressions",
      variables: "Variables",
      variableAccesses: "VariableAccesses",
    },
  },
  Events: { children: { event: "Event" } },
  Event: {
    attributes: { id: "required", type: "optional", "k:id": "required", "k:class": "optional", "k:label": "optional" },
    children: { custom: "Custom", event: "Event" },
  },
  Custom: { children: { visualization: "Visualization", eventData: "Empty" } },
  Visualization: { children: { location: "Location", size: "Size" } },
  Location: { attributes: { xLoc: "required", yLoc: "required" } },
  Size: { attributes: { width: "required", height: "required" } },
  SubProcesses: { children: { subProcess: "SubProcess" } },
  SubProcess: {
    attributes: {
      id: "required",
      multiInstance: "optional",
      "k:id": "required",
      "k:multiplicity": "required",
      "k:max": "optional",
      "k:spawned-by": "optional",
      "k:over": "optional",
      "k:element": "optional",
      "k:mode": "optional",
    },
    children: { custom: "Custom", dcrgraph: "InnerGraph" },
  },
  Expressions: { children: { expression: "Expression" } },
  Expression: { attributes: { id: "required", value: "required" } },
  Variables: { children: { variable: "Variable" } },
  // k:domain is required by the XSD; its absence is reported by the variable
  // check with its own rule (variable-domain)
  Variable: {
    attributes: { id: "required", "k:name": "required", "k:domain": "optional", "k:values": "optional", "k:min": "optional", "k:max": "optional" },
  },
  VariableAccesses: { children: { writeAccesses: "WriteAccesses" } },
  WriteAccesses: { children: { writeAccess: "WriteAccess" } },
  WriteAccess: { attributes: { variableId: "required", eventId: "required" } },
  Constraints: {
    children: {
      conditions: "Conditions",
      responses: "Responses",
      coresponses: "Empty",
      excludes: "Excludes",
      includes: "Includes",
      milestones: "Milestones",
      updates: "Empty",
      spawns: "Spawns",
      templateSpawns: "Empty",
    },
  },
  Conditions: relations("condition"),
  Responses: relations("response"),
  Excludes: relations("exclude"),
  Includes: relations("include"),
  Milestones: relations("milestone"),
  Spawns: relations("spawn"),
  Relation: {
    attributes: { sourceId: "required", targetId: "required", expressionId: "optional", spawnType: "optional" },
    children: { custom: "RelationCustom" },
  },
  RelationCustom: { children: { id: "RelationId" } },
  RelationId: { attributes: { id: "required" } },
  Runtime: { children: { marking: "Marking" } },
  Marking: {
    children: { globalStore: "Empty", executed: "EventRefs", included: "EventRefs", pendingResponses: "EventRefs" },
  },
  EventRefs: { children: { event: "EventRef" } },
  EventRef: { attributes: { id: "required" } },
  Schedule: { children: { "k:compute": "Skip", "k:call": "Call", "k:clock": "Skip", "k:retries": "Skip" } },
  Call: {
    attributes: { event: "required", process: "required", version: "required", sha256: "required" },
    children: { "k:inputs": "Skip", "k:outputs": "Skip" },
  },
  Embedded: { children: { "k:model": "Model" } },
  Model: {
    attributes: { process: "required", version: "required", sha256: "required" },
    children: { dcrgraph: "Graph" },
  },
};

export const nameOf = (uri: string | null, local: string): string | null =>
  uri === null ? local : uri === KUMBUKA_NS ? `k:${local}` : null;

const at = (el: XElement) => ({ line: el.line, column: el.column, element: el.name });

// Every element and attribute of the tree checked against the profile;
// FORMAT 10d: an unknown Kumbuka name and a portal name outside the profile
// both refuse.
export function checkProfile(root: XElement): Finding[] {
  const findings: Finding[] = [];
  if (nameOf(root.uri, root.local) !== "dcrgraph") {
    findings.push({
      rule: "profile-element",
      message: `profile-element: the root is ${root.name}, not dcrgraph`,
      ...at(root),
    });
    return findings;
  }
  const visit = (el: XElement, specName: SpecName) => {
    const spec: ElementSpec = SPECS[specName];
    if (spec.skip) return;
    const allowed = spec.attributes ?? {};
    for (const a of el.attributes) {
      const name = nameOf(a.uri, a.local);
      if (name !== null && own(allowed, name)) continue;
      const rule = a.uri === KUMBUKA_NS ? "k-attribute" : "profile-attribute";
      findings.push({ rule, message: `${rule}: the attribute ${a.name} is not known on ${el.name}`, ...at(el) });
    }
    for (const [name, use] of Object.entries(allowed)) {
      if (use !== "required") continue;
      if (!el.attributes.some((a) => nameOf(a.uri, a.local) === name))
        findings.push({
          rule: "profile-required",
          message: `profile-required: ${el.name} lacks the attribute ${name}`,
          ...at(el),
        });
    }
    const children: { [name: string]: SpecName } = spec.children ?? {};
    for (const child of el.children) {
      const name = nameOf(child.uri, child.local);
      if (name !== null && own(children, name)) {
        visit(child, children[name]);
        continue;
      }
      const rule = child.uri === KUMBUKA_NS ? "k-element" : "profile-element";
      findings.push({ rule, message: `${rule}: the element ${child.name} is not known in ${el.name}`, ...at(child) });
    }
  };
  visit(root, "Graph");
  return findings;
}
