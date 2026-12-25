// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// What refuses the start of a run: relations to which the model concept gives
// no meaning in an execution, system variables the core does not support, and
// start values that do not fit. The import accepts such graphs; only the run
// refuses them. All findings are collected.

import { ownValue } from "./guards";
import type { RunIndex } from "./runIndex";
import { COUNTERS, GIVEN_SYSTEM, encloses, isSubProcess, systemName } from "./runIndex";
import { inDomain } from "./runVariables";
import type { RunValue, StartFinding } from "./runTypes";

export function checkStart(index: RunIndex, startValues: unknown): StartFinding[] {
  const findings: StartFinding[] = [];
  for (const r of index.relations) {
    const at = { relation: r.declared, source: r.source, target: r.target };
    const sourceSub = isSubProcess(index, r.source);
    const targetSub = isSubProcess(index, r.target);
    // M 4.4 gives a sub-process the meaning of a source only as what a
    // condition or a milestone waits for, and the meaning of a target only of
    // an exclude (its instances) and of a spawn
    if (sourceSub && r.kind !== "condition" && r.kind !== "milestone")
      findings.push({ rule: "start-subprocess-source", message: `start-subprocess-source: ${r.declared} has the sub-process ${r.source} as its source`, ...at });
    if (targetSub && r.kind !== "exclude" && r.kind !== "spawn")
      findings.push({ rule: "start-subprocess-target", message: `start-subprocess-target: ${r.declared} has the sub-process ${r.target} as its target`, ...at });
    if (r.kind === "spawn" && !targetSub)
      findings.push({ rule: "start-spawn-target", message: `start-spawn-target: ${r.declared} spawns ${r.target}, which is no sub-process`, ...at });
    const sourceGraph = index.container.get(r.source)!;
    const targetGraph = index.container.get(r.target)!;
    if (r.kind === "condition" || r.kind === "milestone") {
      if (!encloses(index, sourceGraph, targetGraph))
        findings.push({
          rule: "start-condition-scope",
          message: `start-condition-scope: the source ${r.source} of ${r.declared} stands neither in the graph of ${r.target} nor in a graph enclosing it`,
          ...at,
        });
    } else if (!encloses(index, targetGraph, sourceGraph))
      findings.push({
        rule: "start-effect-scope",
        message: `start-effect-scope: the target ${r.target} of ${r.declared} stands neither in the graph of ${r.source} nor in a graph enclosing it`,
        ...at,
      });
  }

  for (const v of Object.values(index.graph.kumbuka.variables)) {
    const system = systemName(v.name);
    if (system && !COUNTERS.has(system.counter) && !GIVEN_SYSTEM.has(system.counter))
      findings.push({ rule: "start-system-variable", message: `start-system-variable: the system variable ${v.name} is not supported by the core`, variable: v.name });
  }

  // start values: declared variables of the main graph that are no system variables, by k:name
  if (startValues !== undefined) {
    if (startValues === null || typeof startValues !== "object" || Array.isArray(startValues))
      findings.push({ rule: "start-value-domain", message: "start-value-domain: the start values are an object of names" });
    else
      for (const name of Object.keys(startValues)) {
        const value = (startValues as { [name: string]: unknown })[name];
        const v = startVariable(index, name);
        if (v === undefined)
          findings.push({ rule: "start-value-unknown", message: `start-value-unknown: ${name} is no declared variable of the main graph that is no system variable`, variable: name });
        else if (!inDomain(value, ownValue(index.graph.kumbuka.variables, v)!.domain))
          findings.push({ rule: "start-value-domain", message: `start-value-domain: the start value of ${name} is no value of its domain`, variable: name });
      }
  }
  return findings;
}

// the variable a start value names: of the main graph, by k:name, no system variable
export function startVariable(index: RunIndex, name: string): string | undefined {
  return index.homeVariables.get(null)!.find((id) => {
    const v = ownValue(index.graph.kumbuka.variables, id)!;
    return v.scope === null && v.name === name && systemName(v.name) === null;
  });
}

export const startValue = (startValues: unknown, name: string): RunValue =>
  (startValues as { [name: string]: RunValue })[name];
