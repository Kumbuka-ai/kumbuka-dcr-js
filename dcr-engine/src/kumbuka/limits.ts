// Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
// SPDX-License-Identifier: MIT

// The limits of reading safely (FORMAT 10c). The values are the defaults of
// the reference reader check.py; they are recommendations, an installation
// sets its own values and passes them per call.

export type LimitName =
  | "max-bytes"
  | "max-depth"
  | "max-events"
  | "max-embedded"
  | "max-attribute"
  | "max-text"
  | "max-variables"
  | "max-relations"
  | "max-span";

export type Limits = Record<LimitName, number>;

export const DEFAULT_LIMITS: Readonly<Limits> = Object.freeze({
  "max-bytes": 4 * 1024 * 1024,
  "max-depth": 64,
  "max-events": 5000,
  "max-embedded": 64,
  "max-attribute": 4096,
  "max-text": 16384,
  "max-variables": 2000,
  "max-relations": 50000,
  "max-span": 1000000,
});

export function resolveLimits(overrides?: Partial<Limits>): Limits {
  const limits: Limits = { ...DEFAULT_LIMITS };
  for (const [name, value] of Object.entries(overrides ?? {})) {
    if (!(name in DEFAULT_LIMITS)) throw new Error(`unknown limit ${name}`);
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0)
      throw new Error(`limit ${name} must be a non-negative integer`);
    limits[name as LimitName] = value;
  }
  return limits;
}
