// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The step and the code of an error event, read from its k:id (C 12): an event
// of class `error` is named `<s>/err/<c>`, the error of code c of the step s,
// or `<b>/forced`, the forced exit of the loop or checked step b thrown as
// error, of the reserved code `forced_exit` (C 6, C 9, C 12 "Reserved
// codes"). Used by the run (runExecute.ts, an error that leaves a section) and
// by the rules (rules.ts), so that both read one name the same way.

export interface ErrorName {
  step: string;
  code: string;
}

const ERR = /^(.+)\/err\/([^/]+)$/;
const FORCED = /^(.+)\/forced$/;

export const FORCED_EXIT = "forced_exit";

// null for a k:id of neither form
export function errorName(kumbukaId: string): ErrorName | null {
  const err = ERR.exec(kumbukaId);
  if (err) return { step: err[1], code: err[2] };
  const forced = FORCED.exec(kumbukaId);
  if (forced) return { step: forced[1], code: FORCED_EXIT };
  return null;
}
