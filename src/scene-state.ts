import type { Metadata } from "@owlbear-rodeo/sdk";

export const SETTINGS_KEY = "com.ruslan-sh.owlbear-copy-counter/settings";
export const RESET_KEY = "com.ruslan-sh.owlbear-copy-counter/reset";
export const COUNTERS_KEY = "com.ruslan-sh.owlbear-copy-counter/counters";
export const SOURCE_KEY = "com.ruslan-sh.owlbear-copy-counter/source";

export type Settings = {
  enabled: boolean;
  mode: "gap" | "continuous";
};

const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  mode: "gap",
};

export type SerializedCounters = {
  resetId: string;
  counters: [string, number][];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readSettings(metadata: Metadata): Settings {
  const parsed = metadata[SETTINGS_KEY];
  if (!isRecord(parsed)) return { ...DEFAULT_SETTINGS };

  return {
    enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : DEFAULT_SETTINGS.enabled,
    mode: parsed.mode === "gap" || parsed.mode === "continuous" ? parsed.mode : DEFAULT_SETTINGS.mode,
  };
}

export function readResetId(metadata: Metadata): string {
  const resetId = metadata[RESET_KEY];
  return typeof resetId === "string" ? resetId : "";
}

export function readCounters(metadata: Metadata, resetId: string): Map<string, number> {
  const parsed = metadata[COUNTERS_KEY];
  if (!isRecord(parsed) || parsed.resetId !== resetId || !Array.isArray(parsed.counters)) {
    return new Map();
  }

  const counters = new Map<string, number>();
  for (const pair of parsed.counters) {
    if (
      Array.isArray(pair) &&
      pair.length === 2 &&
      typeof pair[0] === "string" &&
      typeof pair[1] === "number" &&
      Number.isSafeInteger(pair[1]) &&
      pair[1] > 0
    ) {
      counters.set(pair[0], pair[1]);
    }
  }
  return counters;
}

export function serializeCounters(
  counters: ReadonlyMap<string, number>,
  resetId: string,
): SerializedCounters {
  const serializedCounters: [string, number][] = [];
  for (const [base, value] of counters) {
    if (Number.isSafeInteger(value) && value > 0) serializedCounters.push([base, value]);
  }

  return { resetId, counters: serializedCounters };
}
