// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// Builds the graph of a Kumbuka model from the tree that safeRead.ts read and
// profile.ts checked (FORMAT 5, 10a). The graph is the DCRGraphS of dcr-js,
// built as moddleToDCR builds it from a portal graph (events and sub-processes
// as events, nests resolved onto their members, one marking), plus the data of
// the Kumbuka namespace in `kumbuka` (src/kumbuka/types.ts).

import type { DCRGraphS, SubProcess } from "../types";
import type { Limits } from "./limits";
import type { XElement } from "./safeRead";
import { nameOf } from "./profile";
import { ownRecord, ownValue, parseKumbukaGuard, pythonRepr, renameGuardVariables } from "./guards";
import type {
  CallInfo,
  DeclaredRelation,
  Finding,
  KumbukaGraph,
  RelationKind,
  VariableDomain,
} from "./types";

// ---------- reading one model ----------

type ItemKind = "event" | "nest" | "subProcess";

interface Item {
  kind: ItemKind;
  id: string;
  el: XElement;
  kumbukaId: string;
  // the enclosing nest, or null
  nest: string | null;
  // the sub-process whose graph holds the item, or null for the main graph
  container: string | null;
  members: string[]; // a nest's direct members
}

interface ReadVariable {
  id: string;
  name: string;
  domain: VariableDomain;
  scope: string | null;
  writers: string[];
}

interface ReadCall {
  event: string;
  section: string;
  process: string;
  version: string;
  sha256: string;
}

interface ExpressionRead {
  id: string;
  value: string;
  el: XElement;
  // the sub-process whose graph holds the expression, or null for the main graph
  container: string | null;
  // the relations that name it, as "<kind> <source> -> <target>"
  relations: string[];
  named: DeclaredRelation[];
}

interface ModelRead {
  items: Map<string, Item>;
  order: string[];
  relations: DeclaredRelation[];
  variables: Map<string, ReadVariable>;
  // variables declared with a domain the reading refused (variable-*)
  refusedVariables: Set<string>;
  expressions: ExpressionRead[];
  marking: { executed: string[]; included: string[]; pending: string[] };
  calls: ReadCall[];
  // k:blocks with at least one element at the root of the model (FORMAT 10:
  // an empty k:blocks says nothing an absent one does not); its content is
  // read past
  blocks: boolean;
}

const RELATION_KINDS: { [container: string]: RelationKind } = {
  conditions: "condition",
  responses: "response",
  excludes: "exclude",
  includes: "include",
  milestones: "milestone",
  spawns: "spawn",
};

const child = (el: XElement, name: string) => el.children.find((c) => nameOf(c.uri, c.local) === name);
const children = (el: XElement | undefined, name: string) =>
  el ? el.children.filter((c) => nameOf(c.uri, c.local) === name) : [];
const attr = (el: XElement, name: string) => el.attributes.find((a) => nameOf(a.uri, a.local) === name)?.value;
const at = (el: XElement) => ({ line: el.line, column: el.column, element: el.name });

const BOUND = /^(0|-?[1-9][0-9]{0,14})$/;

function readModel(root: XElement, findings: Finding[]): ModelRead {
  const model: ModelRead = {
    items: new Map(),
    order: [],
    relations: [],
    variables: new Map(),
    refusedVariables: new Set(),
    expressions: [],
    marking: { executed: [], included: [], pending: [] },
    calls: [],
    blocks: children(root, "k:blocks").some((el) => el.children.length > 0),
  };
  const writeAccesses: Array<{ el: XElement; variable: string; event: string }> = [];
  const pendingRelations: Array<{ el: XElement; relation: DeclaredRelation; expressions: Map<string, ExpressionRead> }> = [];
  const markingRefs: Array<{ el: XElement; list: string[]; id: string }> = [];
  const fail = (rule: string, message: string, el: XElement) =>
    findings.push({ rule, message: `${rule}: ${message}`, ...at(el) });

  const addItem = (item: Item) => {
    // S2 (FORMAT 17, 10b choice F12): the portal id of an event, a nest or a
    // sub-process is its k:id with every "/" written "__"
    if (item.id !== item.kumbukaId.split("/").join("__"))
      fail("S2", `portal id ${item.id} is not k:id ${item.kumbukaId} with / written as __.`, item.el);
    if (model.items.has(item.id)) {
      fail("graph-id-duplicate", `the identifier ${item.id} stands twice in the model`, item.el);
      return false;
    }
    model.items.set(item.id, item);
    model.order.push(item.id);
    return true;
  };

  const readEvent = (el: XElement, nest: string | null, container: string | null): string => {
    const id = attr(el, "id")!;
    const isNest = attr(el, "type") === "nesting";
    if (attr(el, "type") !== undefined && !isNest)
      fail("profile-value", `the event ${id} has the type ${attr(el, "type")}; only nesting is known`, el);
    const item: Item = {
      kind: isNest ? "nest" : "event",
      id,
      el,
      kumbukaId: attr(el, "k:id")!,
      nest,
      container,
      members: [],
    };
    addItem(item);
    for (const inner of children(el, "event")) {
      const memberId = readEvent(inner, isNest ? id : nest, container);
      if (isNest) item.members.push(memberId);
      else fail("profile-element", `the atomic event ${id} holds the event ${memberId}`, inner);
    }
    return id;
  };

  const readGraph = (graph: XElement, container: string | null) => {
    const spec = child(graph, "specification");
    const resources = spec && child(spec, "resources");
    for (const events of children(resources, "events"))
      for (const el of children(events, "event")) readEvent(el, null, container);
    for (const subs of children(resources, "subProcesses"))
      for (const el of children(subs, "subProcess")) {
        const id = attr(el, "id")!;
        addItem({ kind: "subProcess", id, el, kumbukaId: attr(el, "k:id")!, nest: null, container, members: [] });
        const inner = child(el, "dcrgraph");
        if (inner) readGraph(inner, id);
      }
    // expressions are named per graph: a relation names an expression of its own graph
    const expressions = new Map<string, ExpressionRead>();
    for (const list of children(resources, "expressions"))
      for (const el of children(list, "expression")) {
        const id = attr(el, "id")!;
        if (expressions.has(id)) fail("graph-id-duplicate", `the expression ${id} stands twice in its graph`, el);
        const expression: ExpressionRead = { id, value: attr(el, "value")!, el, container, relations: [], named: [] };
        expressions.set(id, expression);
        model.expressions.push(expression);
      }
    for (const list of children(resources, "variables"))
      for (const el of children(list, "variable")) readVariable(el, container);
    for (const accesses of children(resources, "variableAccesses"))
      for (const writes of children(accesses, "writeAccesses"))
        for (const el of children(writes, "writeAccess"))
          writeAccesses.push({ el, variable: attr(el, "variableId")!, event: attr(el, "eventId")! });
    const constraints = spec && child(spec, "constraints");
    for (const group of constraints?.children ?? []) {
      const kind = ownValue(RELATION_KINDS, group.local);
      if (!kind) continue;
      for (const el of group.children) {
        const relation: DeclaredRelation = { kind, source: attr(el, "sourceId")!, target: attr(el, "targetId")! };
        const expressionId = attr(el, "expressionId");
        if (expressionId !== undefined) relation.expressionId = expressionId;
        const spawnType = attr(el, "spawnType");
        if (spawnType !== undefined) relation.spawnType = spawnType;
        pendingRelations.push({ el, relation, expressions });
      }
    }
    const marking = child(graph, "runtime") && child(child(graph, "runtime")!, "marking");
    if (marking) {
      const lists: Array<[string, string[]]> = [
        ["executed", model.marking.executed],
        ["included", model.marking.included],
        ["pendingResponses", model.marking.pending],
      ];
      for (const [name, list] of lists)
        for (const refs of children(marking, name))
          for (const el of children(refs, "event")) markingRefs.push({ el, list, id: attr(el, "id")! });
    }
  };

  const readVariable = (el: XElement, scope: string | null) => {
    const id = attr(el, "id")!;
    const name = attr(el, "k:name")!;
    const domainName = attr(el, "k:domain");
    let domain: VariableDomain | null = null;
    if (domainName === "bool") domain = { type: "bool" };
    else if (domainName === "enum") {
      const values = (attr(el, "k:values") ?? "").split(" ").filter((v) => v !== "");
      if (values.length === 0) fail("variable-enum-values", `the enum variable ${id} declares no values`, el);
      else domain = { type: "enum", values };
    } else if (domainName === "int") {
      const min = attr(el, "k:min");
      const max = attr(el, "k:max");
      if (min === undefined || max === undefined)
        fail("variable-int-bounds", `the int variable ${id} lacks k:min or k:max`, el);
      else if (!BOUND.test(min) || !BOUND.test(max))
        fail("variable-int-bounds", `the int variable ${id} has a bound that is no integer of at most 15 digits`, el);
      else if (Number(min) > Number(max))
        fail("variable-int-bounds", `the int variable ${id} has k:min ${min} above k:max ${max}`, el);
      else domain = { type: "int", min: Number(min), max: Number(max) };
    } else if (domainName === undefined) fail("variable-domain", `the variable ${id} declares no domain`, el);
    else fail("variable-domain", `the variable ${id} has the unknown domain ${domainName}`, el);
    if (!domain) model.refusedVariables.add(id);
    if (model.variables.has(id)) {
      fail("graph-id-duplicate", `the variable ${id} stands twice in the model`, el);
      return;
    }
    if (domain) model.variables.set(id, { id, name, domain, scope, writers: [] });
  };

  readGraph(root, null);

  const seen = new Set<string>();
  for (const { el, relation, expressions } of pendingRelations) {
    // FORMAT 14, M 4.6: at most one relation of a type between one pair; the
    // fork does not merge on import
    const key = `${relation.kind} ${relation.source} ${relation.target}`;
    if (seen.has(key))
      fail("relation-duplicate", `the ${relation.kind} ${relation.source} -> ${relation.target} stands twice in the model`, el);
    seen.add(key);
    for (const end of [relation.source, relation.target])
      if (!model.items.has(end))
        fail("graph-reference", `the ${relation.kind} ${relation.source} -> ${relation.target} names ${end}, which the model does not hold`, el);
    if (relation.expressionId !== undefined) {
      const expression = expressions.get(relation.expressionId);
      if (expression === undefined)
        fail("graph-reference", `the ${relation.kind} ${relation.source} -> ${relation.target} names the expression ${relation.expressionId}, which its graph does not hold`, el);
      else {
        relation.guard = expression.value;
        expression.relations.push(`${relation.kind} ${relation.source} -> ${relation.target}`);
        expression.named.push(relation);
      }
    }
    model.relations.push(relation);
  }
  for (const { el, variable, event } of writeAccesses) {
    const v = model.variables.get(variable);
    const e = model.items.get(event);
    if (v === undefined && !hasVariableElement(root, variable))
      fail("write-access-unknown", `a write access names the variable ${variable}, which the model does not declare`, el);
    if (e === undefined || e.kind !== "event")
      fail("write-access-unknown", `a write access names the event ${event}, which is no event of the model`, el);
    if (v && e && e.kind === "event" && !v.writers.includes(event)) v.writers.push(event);
  }
  for (const { el, list, id } of markingRefs) {
    if (!model.items.has(id)) fail("graph-reference", `the marking names ${id}, which the model does not hold`, el);
    else list.push(id);
  }

  const schedule = child(root, "k:schedule");
  for (const el of children(schedule, "k:call")) {
    const event = attr(el, "event")!;
    const caller = [...model.items.values()].find((i) => i.kind === "event" && i.kumbukaId === event);
    if (!caller) {
      fail("call-event-unknown", `the call names the event ${event}, which is no event of the model`, el);
      continue;
    }
    const section = [...model.items.values()].find(
      (i) => i.kind === "subProcess" && i.kumbukaId === `${event}/section` && attr(i.el, "k:multiplicity") === "section"
    );
    if (!section) {
      fail("call-section-missing", `the call of ${event} has no sub-process ${event}/section with k:multiplicity section`, el);
      continue;
    }
    if (child(section.el, "dcrgraph"))
      fail("call-section-graph", `the section ${event}/section of a call has a graph of its own`, section.el);
    model.calls.push({
      event: caller.id,
      section: section.id,
      process: attr(el, "process")!,
      version: attr(el, "version")!,
      sha256: attr(el, "sha256")!,
    });
  }
  return model;
}

// FORMAT 10b, 14 step 4: every expression of the model is parsed as a guard
// over the variables declared in its own graph and the graphs enclosing it;
// a guard that leaves the subset refuses the model (G1 to G1e). The parsed
// guard hangs at the relations that name it. The variables are those of this
// model alone.
function checkGuards(model: ModelRead, findings: Finding[]) {
  for (const expression of model.expressions) {
    const visible: { [id: string]: VariableDomain } = ownRecord([]);
    for (let graph = expression.container; ; graph = model.items.get(graph)!.container) {
      for (const v of model.variables.values()) if (v.scope === graph) visible[v.id] = v.domain;
      if (graph === null) break;
    }
    const result = parseKumbukaGuard(expression.value, visible);
    if (result.ok) {
      for (const relation of expression.named) relation.parsedGuard = result.guard;
      continue;
    }
    // a guard over a variable whose domain is refused is not judged: the
    // variable finding refuses the model already
    if (result.rule === "G1v" && result.variable !== undefined && model.refusedVariables.has(result.variable)) continue;
    findings.push({
      rule: result.rule,
      message: `${result.rule}: guard ${expression.id} = ${pythonRepr(expression.value)}: ${result.message}`,
      expression: expression.id,
      relations: expression.relations,
      ...at(expression.el),
    });
  }
}

// a variable refused for its domain still exists for its write accesses
function hasVariableElement(root: XElement, id: string): boolean {
  const stack = [root];
  while (stack.length) {
    const el = stack.pop()!;
    if (el.uri === null && el.local === "variable" && attr(el, "id") === id) return true;
    stack.push(...el.children);
  }
  return false;
}

// ---------- assembling the graph ----------

const modelKey = (process: string, version: string, sha256: string) => `${process}@${version}#${sha256}`;

// Every record of the graph is keyed by identifiers of the model document and
// is created without prototype, because those keys come from input that may be
// hostile: a key such as `constructor` must never find a member of
// Object.prototype. (`__proto__` is no identifier by FORMAT 10b; S2 refuses a
// portal id that does not encode its k:id.)
function emptyGraph(): KumbukaGraph {
  return {
    events: new Set(),
    labels: new Set(),
    labelMap: ownRecord([]),
    labelMapInv: ownRecord([]),
    roles: new Set(),
    roleMap: ownRecord([]),
    subProcesses: ownRecord([]),
    subProcessMap: ownRecord([]),
    conditionsFor: ownRecord([]),
    milestonesFor: ownRecord([]),
    responseTo: ownRecord([]),
    includesTo: ownRecord([]),
    excludesTo: ownRecord([]),
    marking: { executed: new Map(), included: new Set(), pending: new Map() },
    kumbuka: {
      events: ownRecord([]),
      nests: ownRecord([]),
      subProcesses: ownRecord([]),
      relations: [],
      spawnsTo: ownRecord([]),
      variables: ownRecord([]),
      writes: ownRecord([]),
      calls: [],
      blocks: ownRecord([]),
    },
  };
}

class Abort extends Error {}

function place(
  graph: KumbukaGraph,
  model: ModelRead,
  prefix: string,
  group: SubProcess | DCRGraphS,
  embedded: Map<string, ModelRead>,
  stack: string[],
  limits: Limits,
  findings: Finding[],
  callEl: (call: ReadCall) => XElement | undefined
) {
  const id = (x: string) => prefix + x;
  const groups = new Map<string | null, SubProcess | DCRGraphS>([[null, group]]);
  const groupOf = (item: Item): SubProcess | DCRGraphS => groups.get(item.container)!;
  graph.kumbuka.blocks[prefix] = model.blocks;

  const addEvent = (item: Item) => {
    const eventId = id(item.id);
    const parent = groupOf(item);
    const label = (attr(item.el, "k:label") ?? item.kumbukaId) as string;
    parent.events.add(eventId);
    graph.events.add(eventId);
    graph.labels.add(label);
    graph.labelMap[eventId] = label;
    (graph.labelMapInv[label] ??= new Set()).add(eventId);
    graph.roles.add("");
    graph.roleMap[eventId] = "";
    if (parent !== graph) graph.subProcessMap[eventId] = parent as SubProcess;
    graph.conditionsFor[eventId] = new Set();
    graph.milestonesFor[eventId] = new Set();
    graph.responseTo[eventId] = new Set();
    graph.includesTo[eventId] = new Set();
    graph.excludesTo[eventId] = new Set();
  };

  // sub-processes first, so that every group exists before its events
  for (const itemId of model.order) {
    const item = model.items.get(itemId)!;
    if (item.kind !== "subProcess") continue;
    const sub: SubProcess = { id: id(item.id), parent: graph, events: new Set() };
    groups.set(item.id, sub);
  }
  for (const itemId of model.order) {
    const item = model.items.get(itemId)!;
    const pid = id(item.id);
    if (item.kind === "nest") {
      graph.kumbuka.nests[pid] = {
        kumbukaId: item.kumbukaId,
        model: prefix,
        parent: item.nest === null ? null : id(item.nest),
        members: item.members.map(id),
      };
      continue;
    }
    addEvent(item);
    if (item.kind === "event") {
      const info: KumbukaGraph["kumbuka"]["events"][string] = { kumbukaId: item.kumbukaId, model: prefix };
      const cls = attr(item.el, "k:class");
      if (cls !== undefined) info.class = cls;
      const label = attr(item.el, "k:label");
      if (label !== undefined) info.label = label;
      graph.kumbuka.events[pid] = info;
    } else {
      const sub = groups.get(item.id) as SubProcess;
      sub.parent = groupOf(item);
      graph.subProcesses[pid] = sub;
      const optional = (name: string) => attr(item.el, name);
      const info: KumbukaGraph["kumbuka"]["subProcesses"][string] = {
        kumbukaId: item.kumbukaId,
        model: prefix,
        multiplicity: optional("k:multiplicity")!,
      };
      const multiInstance = optional("multiInstance");
      if (multiInstance !== undefined) info.multiInstance = multiInstance === "true" || multiInstance === "1";
      for (const [name, key] of [
        ["k:max", "max"],
        ["k:spawned-by", "spawnedBy"],
        ["k:over", "over"],
        ["k:element", "element"],
        ["k:mode", "mode"],
      ] as const) {
        const value = optional(name);
        if (value !== undefined) info[key] = value;
      }
      graph.kumbuka.subProcesses[pid] = info;
    }
  }

  for (const e of model.marking.executed) if (model.items.get(e)!.kind !== "nest") graph.marking.executed.set(id(e), {});
  for (const e of model.marking.included) if (model.items.get(e)!.kind !== "nest") graph.marking.included.add(id(e));
  for (const e of model.marking.pending) if (model.items.get(e)!.kind !== "nest") graph.marking.pending.set(id(e), undefined);

  // a relation from or to a nest stands for the relations from or to its
  // members, as moddleToDCR resolves nestings
  const resolve = (x: string): string[] => {
    const item = model.items.get(x)!;
    return item.kind === "nest" ? item.members.flatMap(resolve) : [id(x)];
  };
  for (const r of model.relations) {
    const declared: DeclaredRelation = { ...r, source: id(r.source), target: id(r.target) };
    if (r.parsedGuard && prefix !== "") declared.parsedGuard = renameGuardVariables(r.parsedGuard, id);
    graph.kumbuka.relations.push(declared);
    for (const s of resolve(r.source))
      for (const t of resolve(r.target)) {
        switch (r.kind) {
          case "condition":
            graph.conditionsFor[t].add(s);
            break;
          case "milestone":
            graph.milestonesFor[t].add(s);
            break;
          case "response":
            graph.responseTo[s].add(t);
            break;
          case "include":
            graph.includesTo[s].add(t);
            break;
          case "exclude":
            graph.excludesTo[s].add(t);
            break;
          case "spawn":
            (graph.kumbuka.spawnsTo[s] ??= new Set()).add(t);
            break;
        }
      }
  }

  for (const v of model.variables.values()) {
    const vid = id(v.id);
    graph.kumbuka.variables[vid] = {
      id: vid,
      name: v.name,
      domain: v.domain,
      scope: v.scope === null ? (group === graph ? null : (group as SubProcess).id) : id(v.scope),
      writers: new Set(v.writers.map(id)),
    };
    for (const w of v.writers) (graph.kumbuka.writes[id(w)] ??= new Set()).add(vid);
  }

  if (graph.events.size > limits["max-events"]) {
    findings.push({
      rule: "call-expansion",
      limit: "max-events",
      message: `call-expansion: the graph with every call in place holds more than ${limits["max-events"]} events`,
    });
    throw new Abort();
  }

  for (const call of model.calls) {
    const info: CallInfo = {
      event: id(call.event),
      section: id(call.section),
      process: call.process,
      version: call.version,
      sha256: call.sha256,
    };
    graph.kumbuka.calls.push(info);
    graph.kumbuka.subProcesses[info.section].call = info;
    const key = modelKey(call.process, call.version, call.sha256);
    const where = callEl(call);
    const pos = where ? at(where) : {};
    const callee = embedded.get(key);
    if (!callee) {
      findings.push({
        rule: "call-embedded-missing",
        message: `call-embedded-missing: the call of ${info.event} names ${call.process} version ${call.version} with digest ${call.sha256}, which k:embedded does not hold`,
        ...pos,
      });
      continue;
    }
    if (stack.includes(key)) {
      findings.push({
        rule: "call-cycle",
        message: `call-cycle: the call of ${info.event} reaches ${call.process} version ${call.version} again`,
        ...pos,
      });
      continue;
    }
    place(graph, callee, `${info.section}:`, graph.subProcesses[info.section], embedded, [...stack, key], limits, findings, () => undefined);
  }
}

export function buildGraph(root: XElement, limits: Limits): { graph: KumbukaGraph } | { findings: Finding[] } {
  const findings: Finding[] = [];
  const main = readModel(root, findings);
  checkGuards(main, findings);
  const embedded = new Map<string, ModelRead>();
  for (const container of children(root, "k:embedded"))
    for (const el of children(container, "k:model")) {
      const inner = child(el, "dcrgraph");
      if (!inner) {
        findings.push({ rule: "profile-required", message: `profile-required: k:model holds no dcrgraph`, ...at(el) });
        continue;
      }
      const key = modelKey(attr(el, "process")!, attr(el, "version")!, attr(el, "sha256")!);
      const read = readModel(inner, findings);
      // an embedded model is a model of its own (FORMAT 10a, 10b): its guards
      // see its own variables, never the caller's
      checkGuards(read, findings);
      if (!embedded.has(key)) embedded.set(key, read);
    }
  if (findings.length) return { findings };
  const graph = emptyGraph();
  const callElements = new Map<ReadCall, XElement>();
  const schedule = child(root, "k:schedule");
  const callEls = children(schedule, "k:call");
  main.calls.forEach((call) => {
    const el = callEls.find((c) => attr(c, "event") === main.items.get(call.event)!.kumbukaId);
    if (el) callElements.set(call, el);
  });
  try {
    place(graph, main, "", graph, embedded, [], limits, findings, (call) => callElements.get(call));
  } catch (e) {
    if (!(e instanceof Abort)) throw e;
  }
  return findings.length ? { findings } : { graph };
}

