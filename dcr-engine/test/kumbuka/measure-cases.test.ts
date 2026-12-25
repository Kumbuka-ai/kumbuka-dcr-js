// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The measurement over the cases (scripts/measure-cases.ts) as a process, on a
// corpus written to a temporary folder: a case file and a model file that
// cannot be read (a directory in their place) are each a row `input error`
// with the reason, the other cases run on, and the exit is not 0. Fixtures:
// cases/instances-green.json on case-instances.xml.

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { FIXTURES } from "./helpers";

const spec = mkdtempSync(path.join(tmpdir(), "measure-cases-"));
afterAll(() => rmSync(spec, { recursive: true, force: true }));

describe("measure-cases: a file that cannot be read", () => {
  it("is a row input error with its reason, the other cases run on, the exit is 1", () => {
    const v2 = path.join(spec, "design/process-corpus/v2");
    mkdirSync(path.join(v2, "cases"), { recursive: true });
    copyFileSync(path.join(FIXTURES, "case-instances.xml"), path.join(v2, "case-instances.xml"));
    const green = readFileSync(path.join(FIXTURES, "cases/instances-green.json"), "utf8");
    writeFileSync(path.join(v2, "cases/a-green.json"), green);
    // a directory where the case file should be
    mkdirSync(path.join(v2, "cases/b-directory.json"));
    // a case whose model is a directory
    mkdirSync(path.join(v2, "model-directory.xml"));
    const onDirectory = JSON.parse(green);
    onDirectory.id = "on-directory";
    onDirectory.model = "model-directory.xml";
    writeFileSync(path.join(v2, "cases/c-model-directory.json"), JSON.stringify(onDirectory));

    const bin = path.join(__dirname, "../../../node_modules/.bin/vite-node");
    const script = path.join(__dirname, "../../scripts/measure-cases.ts");
    const result = spawnSync(bin, [script, spec], { encoding: "utf8" });
    const row = (file: string) => result.stdout.split("\n").find((l) => l.startsWith(`| cases/${file} |`));
    expect(row("a-green.json")).toBe("| cases/a-green.json | instances-green | green | 2 |  |");
    expect(row("b-directory.json")).toMatch(/^\| cases\/b-directory\.json \|  \| input error \| 0 \| the case file cannot be read: EISDIR/);
    expect(row("c-model-directory.json")).toMatch(
      /^\| cases\/c-model-directory\.json \| on-directory \| input error \| 0 \| the model model-directory\.xml cannot be read: EISDIR/
    );
    expect(result.stdout).toContain("\ncases: 3\n");
    expect(result.stdout).toContain("\ngreen: 1\n");
    expect(result.stdout).toContain("\ninput error: 2\n");
    expect(result.status).toBe(1);
  }, 60000);
});
