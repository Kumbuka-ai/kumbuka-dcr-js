// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

import type { DCRGraphS, Event, EventMap } from "../types";
import type { ParsedGuard } from "./guards";
import type { LimitName } from "./limits";

export const KUMBUKA_NS = "urn:kumbuka:process-model:1";
export const KUMBUKA_NS_FAMILY = "urn:kumbuka:process-model:";

// One defect or warning of an import. `rule` is a stable identifier: the
// first word of the message of check.py for the checks of FORMAT 10c, an
// identifier of the fork for the others (docs/facts/import.md).
export interface Finding {
  rule: string;
  limit?: LimitName;
  message: string;
  line?: number;
  column?: number;
  element?: string;
  // a guard finding: the expression and the relations that name it, each as
  // "<kind> <source> -> <target>" with the identifiers of the model document
  expression?: string;
  relations?: string[];
  // a warning about dropped guards: the expressions dropped
  expressions?: string[];
}

export type RelationKind =
  | "condition"
  | "response"
  | "exclude"
  | "include"
  | "milestone"
  | "spawn";

// A relation as the model document declares it, before nests are resolved
// onto their members. A guard is kept as text (`guard`) and parsed
// (`parsedGuard`, src/kumbuka/guards.ts); a run evaluates it
// (src/kumbuka/runEnabled.ts), the engine of dcr-js does not see it.
export interface DeclaredRelation {
  kind: RelationKind;
  source: Event;
  target: Event;
  expressionId?: string;
  guard?: string;
  parsedGuard?: ParsedGuard;
  spawnType?: string;
}

export type VariableDomain =
  | { type: "bool" }
  | { type: "enum"; values: string[] }
  | { type: "int"; min: number; max: number };

export interface Variable {
  id: string;
  name: string;
  domain: VariableDomain;
  // the graph that declares it: null for the main graph of the model, else
  // the identifier of the sub-process whose graph declares it
  scope: string | null;
  writers: Set<Event>;
}

export interface EventInfo {
  kumbukaId: string;
  class?: string;
  label?: string;
  // the prefix of the placed model this event comes from, "" for the main model
  model: string;
}

export interface NestInfo {
  kumbukaId: string;
  model: string;
  parent: string | null;
  members: string[];
}

export interface SubProcessInfo {
  kumbukaId: string;
  model: string;
  multiplicity: string;
  multiInstance?: boolean;
  max?: string;
  spawnedBy?: string;
  over?: string;
  element?: string;
  mode?: string;
  // set when the sub-process is the section of a call and holds the graph of
  // the called model
  call?: CallInfo;
}

export interface CallInfo {
  event: Event;
  section: string;
  process: string;
  version: string;
  sha256: string;
}

export interface KumbukaData {
  events: { [id: string]: EventInfo };
  nests: { [id: string]: NestInfo };
  subProcesses: { [id: string]: SubProcessInfo };
  relations: DeclaredRelation[];
  spawnsTo: EventMap;
  variables: { [id: string]: Variable };
  writes: EventMap;
  calls: CallInfo[];
  // per model of the document, by its prefix ("" for the main model, as in
  // EventInfo): whether the root of the model holds `k:blocks` with at least
  // one element; an absent and an empty `k:blocks` both give false (FORMAT
  // 10). The content of `k:blocks` is not read.
  blocks: { [model: string]: boolean };
}

export type KumbukaGraph = DCRGraphS & { kumbuka: KumbukaData };

export type ImportResult =
  | { ok: true; mode: "kumbuka"; graph: KumbukaGraph; warnings: Finding[] }
  | { ok: true; mode: "upstream"; graph: DCRGraphS; warnings: Finding[] }
  | { ok: false; mode: "kumbuka" | "upstream"; findings: Finding[] };
