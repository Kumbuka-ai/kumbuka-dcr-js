// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Dead calls (FORMAT 16.1 T6, third case: "relations that make a call or its
// return dead"; reading bb of the order of stage V4, second part): per call of
// the document (graph.kumbuka.calls, the calls of called models included), the
// call event `<b>` and its return `<b>/return` in the same graph, read from
// the answers of the search. It evaluates no relation itself: whether an event
// is dead is the answer of searchKumbukaModel (docs/facts/search.md S7, S10).
// An error at the call `<b>/err/<c>` is not checked: whether a declared error
// happens is decided by the called model. Facts: docs/facts/verdict.md.

import { ownValue } from "./guards";
import { buildIndex } from "./runIndex";
import type { SearchResult } from "./searchTypes";
import type { KumbukaGraph } from "./types";

export const CALL_DEAD = "rule-call-dead";

export interface CallEvent {
  // the model the call is in ("" for the main model, else the prefix of the
  // called model at its call), the k:id of the call and the k:id of the event
  // checked (`<b>` or `<b>/return`), its portal identifier
  model: string;
  call: string;
  event: string;
  portal: string;
  reachable: true | false | "undetermined";
}

// The call events of every call that are atomic events of the graph, in the
// order of graph.kumbuka.calls, per call `<b>` before `<b>/return`, with their
// answer of the search. A `<b>/return` the graph does not hold is not listed:
// this check reads relations, not the completeness of the template. Empty
// where the graph was not searched.
export function callEvents(graph: KumbukaGraph, search: SearchResult): CallEvent[] {
  if (!search.searched) return [];
  const index = buildIndex(graph);
  const answers = new Map(search.events.map((e) => [e.event, e.reachable]));
  const result: CallEvent[] = [];
  for (const c of graph.kumbuka.calls) {
    const info = ownValue(graph.kumbuka.events, c.event)!;
    const ids = index.ids.get(index.container.get(c.event)!)!;
    for (const kid of [info.kumbukaId, `${info.kumbukaId}/return`]) {
      const portal = ids.get(kid);
      if (portal === undefined || !answers.has(portal)) continue;
      result.push({ model: info.model, call: info.kumbukaId, event: kid, portal, reachable: answers.get(portal)! });
    }
  }
  return result;
}

// The dead call events: those whose reachability the search answers false,
// which it does only where it is complete (S10).
export const deadCallEvents = (graph: KumbukaGraph, search: SearchResult) => callEvents(graph, search).filter((e) => e.reachable === false);
