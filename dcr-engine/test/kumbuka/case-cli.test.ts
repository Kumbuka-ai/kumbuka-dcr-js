// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The command line `kumbuka-dcr run <model.xml> <case.json>` (the order,
// point 4): the trace on stdout with sorted keys, the same bytes on every run;
// deviations and fields not measured on stderr; exit 0, 1 and 2. The function
// behind it, and once the script as a process.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { kumbukaDcr } from "../../index";
import { FIXTURES } from "./helpers";
import { changed } from "./case-helpers";

const GREEN = path.join(FIXTURES, "cases/instances-green.json");
const MODEL = path.join(FIXTURES, "case-instances.xml");

// files from the fixtures, and texts a test gives under a name of its own
function files(extra: { [name: string]: string } = {}) {
  return (p: string) => (Object.prototype.hasOwnProperty.call(extra, p) ? new TextEncoder().encode(extra[p]) : new Uint8Array(readFileSync(p)));
}

const run = (model: string, kase: string, extra?: { [name: string]: string }) => kumbukaDcr(["run", model, kase], files(extra));

describe("kumbuka-dcr run: exit 0", () => {
  it("prints the trace with its two fields, sorted keys, and names the fields not measured on stderr", async () => {
    const result = await run(MODEL, GREEN);
    expect(result.exit).toBe(0);
    expect(result.stderr).toBe(
      "not measured: end.label: the end label stands in k:blocks, which the fork does not read\n" +
        "not measured: end.journalContains: the fork keeps no journal; a journal comes with the layer B\n"
    );
    const trace = JSON.parse(result.stdout);
    expect(Object.keys(trace)).toEqual(["entries", "format"]);
    expect(trace.format).toBe("kumbuka.process-trace/1");
    expect(trace.entries).toHaveLength(7);
    expect(Object.keys(trace.entries[0])).toEqual(["code", "executable", "marking", "result", "step"]);
    expect(Object.keys(trace.entries[1].marking)).toEqual([
      "fertig",
      "v",
      "v/body",
      "v/body[1]/v/body/deep",
      "v/body[1]/v/body/end",
      "v/body[1]/v/body/s",
      "v/body[1]/v/body/sub",
      "v/spawn",
      "v/stop",
    ]);
    expect(Object.keys(trace.entries[1].marking.v)).toEqual(["executed", "included", "pending"]);
    expect(result.stdout.endsWith("}\n")).toBe(true);
  });

  it("prints the same bytes on two runs", async () => {
    const first = await run(MODEL, GREEN);
    const second = await run(MODEL, GREEN);
    expect(Buffer.from(second.stdout)).toEqual(Buffer.from(first.stdout));
    expect(first.stdout.length).toBeGreaterThan(0);
  });
});

describe("kumbuka-dcr run: exit 1", () => {
  it("prints the trace and the deviation", async () => {
    const result = await run(MODEL, "c.json", { "c.json": changed("instances-green.json", (c) => (c.steps[1].expect.variables["sys.v.started"] = 2)) });
    expect(result.exit).toBe(1);
    expect(result.stderr.split("\n")[0]).toBe("deviation: step 1 variables.sys.v.started: expected 2, observed 1");
    expect(JSON.parse(result.stdout).entries).toHaveLength(7);
  });
});

describe("kumbuka-dcr run: exit 2, a mistake of the input", () => {
  it("a file that cannot be read", async () => {
    const result = await run(MODEL, path.join(FIXTURES, "cases/nicht-da.json"));
    expect(result).toMatchObject({ exit: 2, stdout: "" });
    expect(result.stderr).toMatch(/^input: .*nicht-da\.json is not readable/);
  });

  it("a case that is invalid, and one that is not of the layer A", async () => {
    const invalid = await run(MODEL, "c.json", { "c.json": changed("instances-green.json", (c) => c.steps.push({ tick: "2027-01-04T09:00:00Z" })) });
    expect(invalid).toMatchObject({ exit: 2, stdout: "" });
    expect(invalid.stderr).toMatch(/case-step-kind/);
    const layer = await run(MODEL, path.join(FIXTURES, "cases/not-layer-a.json"));
    expect(layer).toMatchObject({ exit: 2, stdout: "" });
    expect(layer.stderr).toMatch(/not-layer-a/);
  });

  it("a model the import refuses, and a model without the Kumbuka root", async () => {
    const refused = await run("m.xml", GREEN, { "m.xml": '<dcrgraph xmlns:k="urn:kumbuka:process-model:1"><k:process' });
    expect(refused).toMatchObject({ exit: 2, stdout: "" });
    expect(refused.stderr).toMatch(/the model is refused/);
    const upstream = await run(path.join(FIXTURES, "upstream-portal.xml"), GREEN);
    expect(upstream).toMatchObject({ exit: 2, stdout: "" });
    expect(upstream.stderr).toMatch(/carries no Kumbuka root/);
  });

  it("a start the run refuses", async () => {
    const result = await run(MODEL, "c.json", { "c.json": changed("instances-green.json", (c) => (c.start.values = { "sys.v.length": 2 })) });
    expect(result).toMatchObject({ exit: 2, stdout: "" });
    expect(result.stderr).toMatch(/the start is refused: start-value-unknown/);
  });

  it("other arguments than run, a model and a case", async () => {
    expect(await kumbukaDcr(["check", MODEL], files())).toEqual({
      exit: 2,
      stdout: "",
      stderr: "usage: kumbuka-dcr run <model.xml> <case.json>\n       kumbuka-dcr validate <model.xml> [--state-limit <n>] [--instance-limit <n>]\n",
    });
  });
});

describe("kumbuka-dcr run: the model of the argument", () => {
  it("runs on the argument and names the case's model only where the file name differs", async () => {
    const result = await run(path.join(FIXTURES, "run-instances.xml"), "c.json", {
      "c.json": changed("instances-green.json", (c) => (c.start = { values: {} })),
    });
    expect(result.stderr.split("\n")[0]).toBe(`note: the case names the model case-instances.xml; it runs on ${path.join(FIXTURES, "run-instances.xml")}`);
    expect(result.exit).toBe(0);
    expect((await run(MODEL, GREEN)).stderr).not.toMatch(/^note:/m);
  });
});

describe("kumbuka-dcr run: the script as a process", () => {
  it("writes the trace on stdout and sets the exit status", () => {
    const bin = path.join(__dirname, "../../../node_modules/.bin/vite-node");
    const script = path.join(__dirname, "../../scripts/kumbuka-dcr.ts");
    const ok = spawnSync(bin, [script, "run", MODEL, GREEN], { encoding: "utf8" });
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).format).toBe("kumbuka.process-trace/1");
    const bad = spawnSync(bin, [script, "run", MODEL, path.join(FIXTURES, "cases/not-layer-a.json")], { encoding: "utf8" });
    expect(bad.status).toBe(2);
    expect(bad.stdout).toBe("");
  }, 60000);
});
