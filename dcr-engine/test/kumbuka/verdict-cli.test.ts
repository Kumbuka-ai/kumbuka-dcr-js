// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The command line `kumbuka-dcr validate <model.xml> [--state-limit <n>]
// [--instance-limit <n>]` (the order, point 4; reading ee): the verdict on
// stdout with sorted keys and the same bytes on every run, a line per defect
// and per point not proven on stderr; exit 0 for valid and unproven, 1 for
// defect, 2 for a mistake of the input without a verdict on stdout. The
// function behind it, and once the script as a process.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { kumbukaDcr } from "../../index";
import { FIXTURES, fixture } from "./helpers";
import { edit } from "./rules-helpers";

const BASE = path.join(FIXTURES, "verdict-base.xml");
const UNBOUNDED = path.join(FIXTURES, "search-unbounded.xml");
const DEADLOCK = edit(fixture("verdict-base.xml"), ["<responses>\n", '<responses>\n        <response sourceId="k" targetId="m"/>\n']);
const USAGE = "usage: kumbuka-dcr run <model.xml> <case.json>\n       kumbuka-dcr validate <model.xml> [--state-limit <n>] [--instance-limit <n>]\n";

function files(extra: { [name: string]: string } = {}) {
  return (p: string) => (Object.prototype.hasOwnProperty.call(extra, p) ? new TextEncoder().encode(extra[p]) : new Uint8Array(readFileSync(p)));
}
const validate = (args: string[], extra?: { [name: string]: string }) => kumbukaDcr(["validate", ...args], files(extra));

describe("kumbuka-dcr validate: exit 0", () => {
  it("a valid model: the verdict on stdout, keys sorted, nothing on stderr", async () => {
    const result = await validate([BASE]);
    expect(result.exit).toBe(0);
    expect(result.stderr).toBe("");
    const v = JSON.parse(result.stdout);
    expect(Object.keys(v)).toEqual(["answers", "defects", "format", "options", "unproven", "verdict"]);
    expect(Object.keys(v.answers)).toEqual(["accepting", "complete", "deadEvents", "deadlockFree", "deadlocks", "events", "limits", "states", "stuck"]);
    expect(Object.keys(v.answers.events[0])).toEqual(["acted", "event", "id", "model", "reachable", "restsOn", "witness"]);
    expect(Object.keys(v.answers.events[0].witness)).toEqual(["acts", "assumptions", "replayable", "start"]);
    expect(v).toMatchObject({ format: "kumbuka.validator-verdict/1", verdict: "valid", defects: [], unproven: [] });
    expect(result.stdout.endsWith("}\n")).toBe(true);
    expect(result.stdout).not.toContain(FIXTURES);
  });

  it("an unproven model: exit 0, with a line per point not proven on stderr", async () => {
    const result = await validate([UNBOUNDED]);
    expect(result.exit).toBe(0);
    expect(JSON.parse(result.stdout).verdict).toBe("unproven");
    expect(result.stderr).toMatch(/^unproven: limit: the search reached the limit instances/);
    expect(result.stderr.split("\n").filter((l) => l)).toHaveLength(1);
  });

  it("takes the limits it is given, before or after the model", async () => {
    const result = await validate(["--instance-limit", "1", UNBOUNDED, "--state-limit", "7"]);
    expect(result.exit).toBe(0);
    expect(JSON.parse(result.stdout).options).toEqual({ instanceLimit: 1, stateLimit: 7 });
    const limited = JSON.parse((await validate([BASE, "--state-limit", "1"])).stdout);
    expect(limited).toMatchObject({ verdict: "unproven", answers: { complete: false, limits: ["states"] } });
  });

  it("prints the same bytes on two runs", async () => {
    const first = await validate(["m.xml"], { "m.xml": DEADLOCK });
    const second = await validate(["m.xml"], { "m.xml": DEADLOCK });
    expect(Buffer.from(second.stdout)).toEqual(Buffer.from(first.stdout));
    expect(second.stderr).toBe(first.stderr);
    expect(first.stdout.length).toBeGreaterThan(0);
  });
});

describe("kumbuka-dcr validate: exit 1", () => {
  it("a model with a defect: the verdict on stdout, a line per defect on stderr", async () => {
    const result = await validate(["m.xml"], { "m.xml": DEADLOCK });
    expect(result.exit).toBe(1);
    expect(JSON.parse(result.stdout).verdict).toBe("defect");
    expect(result.stderr).toMatch(/^defect: deadlock: a run reaches a state/);
  });

  it("a model the import refuses: a verdict with the findings of the import on stdout", async () => {
    const result = await validate(["m.xml"], { "m.xml": '<dcrgraph xmlns:k="urn:kumbuka:process-model:1"><k:process' });
    expect(result.exit).toBe(1);
    const v = JSON.parse(result.stdout);
    expect(v).toMatchObject({ verdict: "defect", answers: null, unproven: null });
    expect(v.defects[0].kind).toBe("import");
    expect(result.stderr).toMatch(/^defect: /);
  });

  it("a rule finding beside the answers names its model on stderr", async () => {
    const xml = edit(fixture("verdict-call.xml"), ['<condition sourceId="y" targetId="y"/>', '<condition sourceId="y" targetId="y"/>\n              <condition sourceId="y" targetId="d__return"/>']);
    const result = await validate(["m.xml"], { "m.xml": xml });
    expect(result.exit).toBe(1);
    expect(result.stderr).toContain("defect: rule-call-dead: the return d/return of the call d is dead: the search is complete and no run reaches it (model c__section:)\n");
  });
});

describe("kumbuka-dcr validate: exit 2, a mistake of the input", () => {
  const mistake = async (args: string[], message: RegExp) => {
    const result = await validate(args);
    expect(result).toMatchObject({ exit: 2, stdout: "" });
    expect(result.stderr).toMatch(message);
  };

  it("a file without the Kumbuka root gets no verdict", async () => {
    await mistake([path.join(FIXTURES, "upstream-portal.xml")], /^input: .*upstream-portal\.xml: the file carries no Kumbuka root/);
  });

  it("a file that cannot be read", async () => {
    await mistake([path.join(FIXTURES, "nicht-da.xml")], /^input: .*nicht-da\.xml is not readable/);
  });

  it("no model, two models", async () => {
    await mistake([], /^input: validate takes one model file, not 0\nusage:/);
    await mistake([BASE, BASE], /^input: validate takes one model file, not 2\n/);
  });

  it("an unknown option, also in the form --state-limit=<n>", async () => {
    await mistake([BASE, "--depth", "3"], /^input: unknown option --depth\n/);
    await mistake([BASE, "--state-limit=3"], /^input: unknown option --state-limit=3\n/);
  });

  it("an option given twice", async () => {
    await mistake([BASE, "--state-limit", "3", "--state-limit", "4"], /^input: the option --state-limit is given twice\n/);
    await mistake(["--instance-limit", "3", BASE, "--instance-limit", "3"], /^input: the option --instance-limit is given twice\n/);
  });

  it("a limit that is no positive integer, or none at all", async () => {
    for (const value of ["0", "-1", "1.5", "abc", "01", "1e3", "", " 3", "99999999999999999999"])
      await mistake([BASE, "--state-limit", value], /^input: the option --state-limit takes a positive integer, not /);
    await mistake([BASE, "--instance-limit"], /^input: the option --instance-limit takes a positive integer, not nothing\n/);
  });

  it("the usage names both commands", async () => {
    expect(await kumbukaDcr(["check", BASE], files())).toEqual({ exit: 2, stdout: "", stderr: USAGE });
    expect((await validate([])).stderr.endsWith(USAGE)).toBe(true);
  });
});

describe("kumbuka-dcr validate: the script as a process", () => {
  it("writes the verdict on stdout and sets the exit status", () => {
    const bin = path.join(__dirname, "../../../node_modules/.bin/vite-node");
    const script = path.join(__dirname, "../../scripts/kumbuka-dcr.ts");
    const valid = spawnSync(bin, [script, "validate", BASE], { encoding: "utf8" });
    expect(valid.status).toBe(0);
    expect(JSON.parse(valid.stdout).verdict).toBe("valid");
    const defect = spawnSync(bin, [script, "validate", path.join(FIXTURES, "search-classes.xml")], { encoding: "utf8" });
    expect(defect.status).toBe(1);
    expect(JSON.parse(defect.stdout).verdict).toBe("defect");
    const input = spawnSync(bin, [script, "validate", BASE, "--state-limit", "0"], { encoding: "utf8" });
    expect(input.status).toBe(2);
    expect(input.stdout).toBe("");
  }, 60000);
});
