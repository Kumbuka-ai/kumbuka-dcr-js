// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The rules of an imported Kumbuka model that need no search (fork
// specification E4, stage V3; docs/facts/rules.md): R9 (relations between a
// sub-process and what stands in it), R11 (the counters of a repeated
// sub-process), no platform events in an imported graph, the error event in
// the region of its step, and the unhandled business error. The check stands
// beside the import: `importProcessModel` and `startKumbukaRun` do not call it,
// it reads the graph the import gave and changes nothing.
//
// Every model of the document is checked on its own: the main model and every
// called model at the place of its call (the prefix of EventInfo.model).
// Relations are read with their nests resolved onto their members, and named as
// the model document declares them; a declared relation gives at most one
// finding per rule. Every finding is collected, in a fixed order: the models in
// the order the import placed them, per model the rules in the order of
// RULES; for R9, the imported graph, the error region and the unhandled error
// the relations and events in the order of the import, for R11 the blocks in
// the order of their first reading relation and per block the sub-conditions
// in their order.

import { errorName } from "./errorEvent";
import { ownValue } from "./guards";
import type { DeclaredRelation, KumbukaGraph } from "./types";

export const RULES = [
  "rule-r9",
  "rule-r11",
  "rule-imported-platform-event",
  "rule-error-region",
  "rule-error-unhandled",
] as const;

export type RuleId = (typeof RULES)[number];

export interface RuleFinding {
  rule: RuleId;
  message: string;
  // the model the finding is in: "" for the main model, else the prefix of
  // the called model at its call (EventInfo.model)
  model: string;
  // the identifiers involved: an event and a sub-process by k:id, a relation
  // as "<kind> <sourceId> -> <targetId>" with the portal ids the model
  // document declares, a variable by k:name
  event?: string;
  subProcess?: string;
  relation?: string;
  variable?: string;
}

const COUNTER = /^sys\.(.+)\.(started|completed)$/;

export function checkRules(graph: KumbukaGraph): RuleFinding[] {
  const k = graph.kumbuka;
  const isEvent = (id: string) => ownValue(k.events, id) !== undefined;
  const isNest = (id: string) => ownValue(k.nests, id) !== undefined;
  const isSub = (id: string) => ownValue(k.subProcesses, id) !== undefined;
  const info = (id: string) => ownValue(k.events, id) ?? ownValue(k.nests, id) ?? ownValue(k.subProcesses, id);
  const kid = (id: string) => info(id)!.kumbukaId;
  const modelOf = (id: string) => info(id)!.model;
  // the sub-process whose graph holds an event or a sub-process, null for the
  // main graph; the main graph of a called model is held by its section
  const container = (id: string): string | null => ownValue(graph.subProcessMap, id)?.id ?? null;
  const inside = (id: string, sub: string) => {
    for (let c = container(id); c !== null; c = container(c)) if (c === sub) return true;
    return false;
  };
  const nestOf = new Map<string, string>();
  for (const [nest, n] of Object.entries(k.nests)) for (const m of n.members) nestOf.set(m, nest);
  const resolve = (id: string): string[] => (isNest(id) ? k.nests[id].members.flatMap(resolve) : [id]);
  const initially = (id: string) => graph.marking.included.has(id) && graph.marking.pending.has(id);

  const findings: RuleFinding[] = [];
  for (const model of Object.keys(k.blocks)) {
    const local = (id: string) => id.slice(model.length);
    const named = (r: DeclaredRelation) => `${r.kind} ${local(r.source)} -> ${local(r.target)}`;
    const ids = new Map<string, string>();
    for (const record of [k.events, k.nests, k.subProcesses])
      for (const [id, i] of Object.entries(record)) if (i.model === model) ids.set(i.kumbukaId, id);
    const eventOf = (kumbukaId: string) => {
      const id = ids.get(kumbukaId);
      return id !== undefined && isEvent(id) ? id : undefined;
    };
    const events = Object.keys(k.events).filter((e) => k.events[e].model === model);
    const relations = k.relations.filter((r) => modelOf(r.source) === model);
    const variables = Object.values(k.variables).filter((v) => v.id.startsWith(model) && !local(v.id).includes(":"));
    const push = (rule: RuleId, message: string, ids: Omit<RuleFinding, "rule" | "message" | "model">) =>
      findings.push({ rule, message: `${rule}: ${message}`, model, ...ids });

    // R9 (C 0, M 11.3; reading o of the order): no relation between a
    // sub-process S and an element in S or deeper, in either direction and of
    // any kind, except an exclude from an element in S onto S
    for (const r of relations) {
      let hit: { sub: string; other: string } | undefined;
      for (const s of resolve(r.source)) {
        for (const t of resolve(r.target)) {
          if (isSub(s) && inside(t, s)) hit = { sub: s, other: t };
          else if (isSub(t) && inside(s, t) && r.kind !== "exclude") hit = { sub: t, other: s };
          if (hit) break;
        }
        if (hit) break;
      }
      if (hit)
        push(
          "rule-r9",
          `the ${named(r)} runs between the sub-process ${kid(hit.sub)} and ${kid(hit.other)}, which stands in it; instances act on each other only through collector, break and error, and only an exclude from inside onto the sub-process is allowed`,
          { relation: named(r), subProcess: kid(hit.sub), event: kid(hit.other) }
        );
    }

    // R11 (C 0, M 4.4 "Counting instances"; reading p): for every block whose
    // counter sys.<b>.started or sys.<b>.completed a guard reads
    const blocks = new Map<string, string>();
    for (const r of relations)
      for (const v of Object.keys(r.parsedGuard?.variables ?? {})) {
        const m = COUNTER.exec(ownValue(k.variables, v)?.name ?? "");
        if (m && !blocks.has(m[1])) blocks.set(m[1], named(r));
      }
    // a declared relation is named in at most one finding of R11, also where
    // two blocks reach it
    const namedByR11 = new Set<string>();
    for (const [b, reader] of blocks) {
      const r11 = (message: string, ids: Omit<RuleFinding, "rule" | "message" | "model"> = {}) => {
        if (ids.relation !== undefined) {
          if (namedByR11.has(ids.relation)) return;
          namedByR11.add(ids.relation);
        }
        push("rule-r11", `the counters of ${b}, read by the guard of the ${reader}: ${message}`, ids);
      };
      const counter = (which: "started" | "completed") => {
        const name = `sys.${b}.${which}`;
        const declared = variables.filter((v) => v.name === name);
        return { name, declared, writers: new Set(declared.flatMap((v) => [...v.writers])) };
      };
      const onlyWriter = (c: ReturnType<typeof counter>, event: string) =>
        c.writers.size === 1 && c.writers.has(event);

      const started = counter("started");
      const completed = counter("completed");
      const spawn = eventOf(`${b}/spawn`);
      if (spawn === undefined) r11(`there is no event ${b}/spawn`, { event: `${b}/spawn` });
      else if (k.events[spawn].class !== "platform")
        r11(`the event ${b}/spawn is not of class platform`, { event: `${b}/spawn` });
      if (started.declared.length === 0) r11(`${started.name} is not declared`, { variable: started.name });
      else if (spawn !== undefined && !onlyWriter(started, spawn))
        r11(`${started.name} is not written by ${b}/spawn alone`, { variable: started.name, event: `${b}/spawn` });

      let sub: string | undefined;
      if (spawn !== undefined) {
        const carried = relations.filter((r) => r.kind === "spawn" && resolve(r.source).includes(spawn));
        if (carried.length !== 1)
          r11(`${b}/spawn carries ${carried.length} spawn relations, not exactly one`, { event: `${b}/spawn` });
        else {
          const r = carried[0];
          const faults = [
            ...(r.guard !== undefined ? ["carries a guard"] : []),
            ...(!isSub(r.target) ? ["does not spawn a sub-process"] : []),
          ];
          if (faults.length) r11(`the ${named(r)} ${faults.join(" and ")}`, { relation: named(r) });
          if (isSub(r.target)) {
            if (inside(spawn, r.target))
              r11(`${b}/spawn stands in the sub-process ${kid(r.target)} it spawns`, { event: `${b}/spawn`, subProcess: kid(r.target) });
            else sub = r.target;
          }
          if (sub !== undefined)
            for (const other of relations)
              if (other !== r && other.kind === "spawn" && resolve(other.target).includes(sub))
                r11(`the ${named(other)} spawns ${kid(sub)} as well`, { relation: named(other), subProcess: kid(sub) });
        }
      }

      let end: string | undefined;
      if (sub !== undefined) {
        const endId = `${kid(sub)}/end`;
        const e = eventOf(endId);
        if (e === undefined || container(e) !== sub)
          r11(`the graph of ${kid(sub)} holds no event ${endId}`, { event: endId, subProcess: kid(sub) });
        else {
          end = e;
          if (k.events[e].class !== "platform") r11(`the event ${endId} is not of class platform`, { event: endId });
          if (!initially(e)) r11(`the event ${endId} is not initially included and pending`, { event: endId });
        }
      }
      if (completed.declared.length === 0) r11(`${completed.name} is not declared`, { variable: completed.name });
      else if (end !== undefined && !onlyWriter(completed, end))
        r11(`${completed.name} is not written by ${kid(end)} alone`, { variable: completed.name, event: kid(end) });
    }

    // no platform events in an imported graph (M 4.7, 7.1; FORMAT 10; reading
    // q): a model without k:blocks, or with an empty one, holds none
    if (!k.blocks[model])
      for (const e of events)
        if (k.events[e].class === "platform")
          push("rule-imported-platform-event", `the model has no k:blocks and is an imported graph, which holds no platform event; ${kid(e)} is one`, {
            event: kid(e),
          });

    // the error event in the region of its step (C 12, R7; FORMAT 16.1 T6;
    // reading r)
    for (const e of events) {
      if (k.events[e].class !== "error") continue;
      const name = errorName(kid(e));
      if (name === null) {
        push("rule-error-region", `the error event ${kid(e)} is named neither <step>/err/<code> nor <block>/forced`, { event: kid(e) });
        continue;
      }
      const region = ids.get(`${name.step}/region`);
      if (region !== undefined && isNest(region)) {
        let n = nestOf.get(e);
        while (n !== undefined && n !== region) n = nestOf.get(n);
        if (n === undefined)
          push("rule-error-region", `the error event ${kid(e)} does not stand in the region ${name.step}/region of its step`, { event: kid(e) });
        continue;
      }
      const main = eventOf(name.step);
      if (main === undefined)
        push("rule-error-region", `the error event ${kid(e)} has neither the region ${name.step}/region nor the event ${name.step} of its step`, { event: kid(e) });
      else if (container(e) !== container(main) || nestOf.get(e) !== nestOf.get(main))
        push("rule-error-region", `the step ${name.step} has no region, and the error event ${kid(e)} does not stand in its graph and nest`, { event: kid(e) });
    }

    // the unhandled business error (C 8, C 12; M 8.2; FORMAT 16.1 T6; reading
    // s, t): an error event is handled by an include (error tab) or a spawn
    // (catcher) without guard, or, in a called model, by its error at the call
    // when it carries no include and no spawn at all, guarded or not: only
    // then does it leave the section (runExecute.ts, leavesSection)
    for (const e of events) {
      if (k.events[e].class !== "error") continue;
      const handlings = relations.filter((r) => (r.kind === "include" || r.kind === "spawn") && resolve(r.source).includes(e));
      if (handlings.some((r) => r.guard === undefined)) continue;
      const name = errorName(kid(e));
      if (model === "" || name === null) {
        push("rule-error-unhandled", `the error event ${kid(e)} carries no include and no spawn without guard`, { event: kid(e) });
        continue;
      }
      if (handlings.length) {
        push(
          "rule-error-unhandled",
          `the error event ${kid(e)} carries only an include or spawn with a guard, so it does not leave the section to the error at its call`,
          { event: kid(e) }
        );
        continue;
      }
      const call = k.subProcesses[model.slice(0, -1)].call!.event;
      const raised = `${kid(call)}/err/${name.code}`;
      const atCall = Object.keys(k.events).some(
        (x) =>
          k.events[x].model === k.events[call].model &&
          k.events[x].kumbukaId === raised &&
          k.events[x].class === "error" &&
          container(x) === container(call)
      );
      if (!atCall)
        push(
          "rule-error-unhandled",
          `the error event ${kid(e)} carries no include and no spawn without guard, and its call ${kid(call)} has no error event ${raised}`,
          { event: kid(e) }
        );
    }
  }
  return findings;
}
