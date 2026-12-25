// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The verdict over a model file (fork specification E6; build concept 8, stage
// V4; readings bb to ff of the order of stage V4, second part): the import
// (importProcessModel), the rules (checkRules), the search
// (searchKumbukaModel) and the dead calls (deadCalls.ts), side by side; a rule
// finding does not suppress the search. It evaluates no relation itself and
// reads the answers as the search gives them. Out of them it names the defects
// (reading cc), the points the search does not prove (reading dd) and the
// verdict (reading ee). Facts: docs/facts/verdict.md.

import { sortedJson } from "./caseFile";
import { CALL_DEAD, deadCallEvents } from "./deadCalls";
import { ownValue } from "./guards";
import { importProcessModel } from "./importProcessModel";
import { checkRules } from "./rules";
import { buildIndex } from "./runIndex";
import { parseAddress } from "./runInstances";
import type { StartFinding } from "./runTypes";
import { DEFAULT_INSTANCE_LIMIT, DEFAULT_STATE_LIMIT, searchKumbukaModel } from "./search";
import { searchModel } from "./searchModel";
import { uncheckedError } from "./searchPerformable";
import type { Answer, EventAnswer, SearchAnswers, SearchLimit, Witness } from "./searchTypes";
import type { Finding } from "./types";

export const VERDICT_FORMAT = "kumbuka.validator-verdict/1";

export type VerdictValue = "valid" | "unproven" | "defect";

export type DefectKind = "import" | "start" | "rule" | "call-dead" | "deadlock" | "never-accepting";

// One defect (reading cc): its kind, a stable identifier (the rule of an
// import, start or rule finding; `rule-call-dead`, `deadlock`,
// `never-accepting`), an English message that begins with the identifier, and
// what the finding carries.
export interface Defect {
  kind: DefectKind;
  id: string;
  message: string;
  // import: the place in the document and the limit, guard or relations named
  line?: number;
  column?: number;
  element?: string;
  limit?: string;
  expression?: string;
  relations?: string[];
  expressions?: string[];
  // start, rule and dead call: the model ("" the main model), the k:ids and
  // relation involved; a start finding names the resolved ends of a relation
  model?: string;
  event?: string;
  call?: string;
  subProcess?: string;
  relation?: string;
  variable?: string;
  source?: string;
  target?: string;
  // deadlock: the witness trace
  witness?: Witness;
}

// What a witness trace rests on besides the runs of the fork: an assumption of
// a free reading (docs/facts/search.md S8), an act on an unchecked error event
// (S7), or, for the answer about such an event, the event itself.
export type RestsOn = "assumption" | "unchecked-error-event";

export type UnprovenReason = "limit" | "deadlock-rests-on" | "accepting-rests-on" | "unchecked-error-event" | "rule-r9-distribution";

// A statement the verdict depends on that the search does not prove (reading
// dd): its reason, an English message that begins with it, the answers it
// concerns as JSON pointers into the verdict, and what it is about.
export interface Unproven {
  reason: UnprovenReason;
  message: string;
  answers: string[];
  limits?: SearchLimit[];
  witness?: Witness;
  restsOn?: RestsOn[];
  model?: string;
  event?: string;
  relation?: string;
}

export interface MarkedWitness {
  witness: Witness;
  restsOn: RestsOn[];
}

// The answers of the search (SearchAnswers), every witness trace with what it rests on.
export interface VerdictAnswers {
  complete: boolean;
  limits: SearchLimit[];
  states: number;
  deadlockFree: Answer;
  deadlocks: MarkedWitness[];
  stuck: MarkedWitness[];
  events: Array<EventAnswer & { restsOn?: RestsOn[] }>;
  deadEvents: string[];
  accepting: { reachable: Answer; witness?: Witness; restsOn?: RestsOn[] };
}

export interface Verdict {
  format: typeof VERDICT_FORMAT;
  verdict: VerdictValue;
  options: { stateLimit: number; instanceLimit: number };
  defects: Defect[];
  // null where nothing was searched (import or start refused), never empty lists that look like a result
  unproven: Unproven[] | null;
  answers: VerdictAnswers | null;
}

export interface VerdictOptions {
  stateLimit?: number;
  instanceLimit?: number;
}

// `ok: false` for a file the import takes in mode upstream: no Kumbuka model, no verdict (reading ff)
export type VerdictResult = { ok: true; verdict: Verdict } | { ok: false; message: string };

const importDefect = ({ rule, ...rest }: Finding): Defect => ({ kind: "import", id: rule, ...rest });
const startDefect = ({ rule, ...rest }: StartFinding): Defect => ({ kind: "start", id: rule, ...rest });

function decide(defects: Defect[], unproven: Unproven[] | null): VerdictValue {
  if (defects.length) return "defect";
  return unproven && unproven.length ? "unproven" : "valid";
}

export async function validateKumbukaModel(bytes: Uint8Array | string, options: VerdictOptions = {}): Promise<VerdictResult> {
  const used = { stateLimit: options.stateLimit ?? DEFAULT_STATE_LIMIT, instanceLimit: options.instanceLimit ?? DEFAULT_INSTANCE_LIMIT };
  const verdict = (defects: Defect[], unproven: Unproven[] | null, answers: VerdictAnswers | null): VerdictResult => ({
    ok: true,
    verdict: { format: VERDICT_FORMAT, verdict: decide(defects, unproven), options: used, defects, unproven, answers },
  });

  const imported = await importProcessModel(bytes);
  if (!imported.ok) return verdict(imported.findings.map(importDefect), null, null);
  if (imported.mode !== "kumbuka")
    return { ok: false, message: "the file carries no Kumbuka root (urn:kumbuka:process-model:1); it is no Kumbuka model and gets no verdict" };
  const graph = imported.graph;
  const rules = checkRules(graph);
  const ruleDefects = rules.map(({ rule, ...rest }): Defect => ({ kind: "rule", id: rule, ...rest }));
  const search = searchKumbukaModel(graph, used);
  if (!search.searched) return verdict([...search.findings.map(startDefect), ...ruleDefects], null, null);

  const index = buildIndex(graph);
  const unchecked = (address: string) => {
    const parsed = parseAddress(index, address);
    return parsed.ok && uncheckedError(index, parsed.event);
  };
  const restsOn = (w: Witness, event?: string): RestsOn[] => [
    ...(w.assumptions.length ? (["assumption"] as const) : []),
    ...((event !== undefined && uncheckedError(index, event)) || w.acts.some((a) => unchecked(a.event)) ? (["unchecked-error-event"] as const) : []),
  ];
  const answers: VerdictAnswers = {
    complete: search.complete,
    limits: search.limits,
    states: search.states,
    deadlockFree: search.deadlockFree,
    deadlocks: search.deadlocks.map((witness) => ({ witness, restsOn: restsOn(witness) })),
    stuck: search.stuck.map((witness) => ({ witness, restsOn: restsOn(witness) })),
    events: search.events.map((e) => (e.witness ? { ...e, restsOn: restsOn(e.witness, e.event) } : { ...e })),
    deadEvents: search.deadEvents,
    accepting: search.accepting.witness ? { ...search.accepting, restsOn: restsOn(search.accepting.witness) } : { ...search.accepting },
  };

  // a finding rule-r9 in a document with a distribution makes every answer
  // "never" unproven (M 11.3, rule 1); such an answer then gives no defect
  const r9 = searchModel(graph).distributions.size > 0 ? rules.filter((r) => r.rule === "rule-r9") : [];
  const neverProven = r9.length === 0;

  const defects: Defect[] = [...ruleDefects];
  const unproven: Unproven[] = [];
  if (!search.complete) {
    const concerned = [
      ...(answers.deadlockFree === "undetermined" ? ["/answers/deadlockFree"] : []),
      ...(answers.accepting.reachable === "undetermined" ? ["/answers/accepting"] : []),
      ...answers.events.flatMap((e, i) => (e.reachable === "undetermined" ? [`/answers/events/${i}`] : [])),
    ];
    unproven.push({
      reason: "limit",
      message: `limit: the search reached the limit ${search.limits.join(", ")} and is not complete; no answer "never" and no "no deadlock" is given`,
      limits: search.limits,
      answers: concerned,
    });
  }
  if (neverProven)
    for (const e of deadCallEvents(graph, search))
      defects.push({
        kind: "call-dead",
        id: CALL_DEAD,
        message: `${CALL_DEAD}: the ${e.event === e.call ? "call event" : "return"} ${e.event} of the call ${e.call} is dead: the search is complete and no run reaches it`,
        model: e.model,
        call: e.call,
        event: e.event,
      });
  answers.deadlocks.forEach(({ witness, restsOn: on }, i) => {
    if (on.length === 0)
      defects.push({
        kind: "deadlock",
        id: "deadlock",
        message: "deadlock: a run reaches a state in which it has not ended and nothing may be performed, by a witness trace without assumption and without an act on an unchecked error event",
        witness,
      });
    else
      unproven.push({
        reason: "deadlock-rests-on",
        message: `deadlock-rests-on: a deadlock is found only through a witness trace that rests on ${on.join(" and ")}; that the system reaches it is not proven`,
        witness,
        restsOn: on,
        answers: [`/answers/deadlocks/${i}`],
      });
  });
  if (search.complete && search.accepting.reachable === false && neverProven)
    defects.push({ kind: "never-accepting", id: "never-accepting", message: "never-accepting: the search is complete and no run reaches an accepting marking" });
  if (answers.accepting.restsOn?.length)
    unproven.push({
      reason: "accepting-rests-on",
      message: `accepting-rests-on: an accepting marking is found only through a witness trace that rests on ${answers.accepting.restsOn.join(" and ")}; that the system reaches one is not proven`,
      witness: answers.accepting.witness,
      restsOn: answers.accepting.restsOn,
      answers: ["/answers/accepting"],
    });
  // while no deadlock is a defect, the verdict claims none; an unchecked error
  // event may stand in the way of a deadlock the system has (S7)
  if (!defects.some((d) => d.kind === "deadlock"))
    for (const id of graph.events)
      if (uncheckedError(index, id)) {
        const info = ownValue(graph.kumbuka.events, id)!;
        unproven.push({
          reason: "unchecked-error-event",
          message: `unchecked-error-event: the error event ${info.kumbukaId} has no step the search can check and may happen there where the system cannot deliver it; "no deadlock" is not proven`,
          model: info.model,
          event: info.kumbukaId,
          answers: ["/answers/deadlockFree"],
        });
      }
  for (const f of r9) {
    const never = [
      ...(answers.deadlockFree === true ? ["/answers/deadlockFree"] : []),
      ...(answers.accepting.reachable === false ? ["/answers/accepting"] : []),
      ...answers.events.flatMap((e, i) => (e.reachable === false ? [`/answers/events/${i}`] : [])),
    ];
    unproven.push({
      reason: "rule-r9-distribution",
      message: `rule-r9-distribution: the model has a distribution and the finding rule-r9 on the ${f.relation}; zero, one and two instances no longer stand for every number (M 11.3, rule 1), so no answer "never" is proven`,
      model: f.model,
      relation: f.relation,
      answers: never,
    });
  }
  return verdict(defects, unproven, answers);
}

// The verdict as JSON with sorted keys, as the trace of `kumbuka-dcr run` (sortedJson).
export const verdictJson = (verdict: Verdict) => sortedJson(verdict);

// One line per defect and per point not proven, for stderr.
export function verdictLines(verdict: Verdict): string[] {
  const at = (model?: string) => (model ? ` (model ${model})` : "");
  return [
    ...verdict.defects.map((d) => `defect: ${d.message}${at(d.model)}`),
    ...(verdict.unproven ?? []).map((u) => `unproven: ${u.message}${at(u.model)}`),
  ];
}
