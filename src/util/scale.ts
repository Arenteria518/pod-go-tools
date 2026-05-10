import type { ScalingKind } from "../registry/types.ts";

export class ScaleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScaleError";
  }
}

const NUM_RE = /^-?\d+(?:\.\d+)?/;

function takeNumber(input: string): number {
  const trimmed = input.trim();
  const match = trimmed.match(NUM_RE);
  if (!match) throw new ScaleError(`No number found in "${input}"`);
  return Number(match[0]);
}

export function parseRangeLow(value: string): string {
  const idx = value.search(/[–\-]/);
  if (idx <= 0) return value;
  const head = value.slice(0, idx).trim();
  const tail = value.slice(idx + 1).trim();
  if (NUM_RE.test(head) && NUM_RE.test(tail)) return head;
  return value;
}

export function scale(rawValue: string | number | boolean, scaling: ScalingKind): number | string | boolean {
  switch (scaling.kind) {
    case "zeroToTen": {
      const max = scaling.max ?? 10;
      // If the user wrote a percent (e.g. "25%"), respect it rather than dividing by 10.
      if (typeof rawValue === "string" && rawValue.includes("%")) {
        const n = takeNumber(parseRangeLow(rawValue.replace("%", "")));
        return Math.round((n / 100) * 1_000_000) / 1_000_000;
      }
      const n = typeof rawValue === "number" ? rawValue : takeNumber(parseRangeLow(String(rawValue)));
      return Math.round((n / max) * 1_000_000) / 1_000_000;
    }
    case "percent": {
      const s = typeof rawValue === "string" ? rawValue.replace("%", "") : String(rawValue);
      const n = takeNumber(parseRangeLow(s));
      const denom = String(rawValue).includes("%") ? 100 : n > 1 ? 100 : 1;
      return Math.round((n / denom) * 1_000_000) / 1_000_000;
    }
    case "hz": {
      const raw = String(rawValue);
      if (/k\s*Hz\s*$/i.test(raw)) {
        const s = raw.replace(/\s*k\s*Hz\s*$/i, "");
        return takeNumber(parseRangeLow(s)) * 1000;
      }
      const s = raw.replace(/\s*Hz\s*$/i, "");
      return takeNumber(parseRangeLow(s));
    }
    case "khz": {
      const raw = String(rawValue);
      if (/k\s*Hz\s*$/i.test(raw)) {
        const s = raw.replace(/\s*k\s*Hz\s*$/i, "");
        return takeNumber(parseRangeLow(s)) * 1000;
      }
      const s = raw.replace(/\s*Hz\s*$/i, "");
      return takeNumber(parseRangeLow(s));
    }
    case "ms": {
      const s = String(rawValue).replace(/\s*ms\s*$/i, "");
      return takeNumber(parseRangeLow(s)) / 1000;
    }
    case "msToSeconds": {
      const str = String(rawValue);
      if (/\bs\b|\bsec/i.test(str) && !/ms/i.test(str)) {
        return takeNumber(parseRangeLow(str.replace(/\s*s(ec(onds?)?)?\s*$/i, "")));
      }
      const cleaned = str.replace(/\s*ms\s*$/i, "");
      return takeNumber(parseRangeLow(cleaned)) / 1000;
    }
    case "seconds": {
      const s = String(rawValue).replace(/\s*s(ec(onds?)?)?\s*$/i, "");
      return takeNumber(parseRangeLow(s));
    }
    case "db": {
      const s = String(rawValue).replace(/\s*dB\s*$/i, "");
      return takeNumber(parseRangeLow(s));
    }
    case "bool": {
      if (typeof rawValue === "boolean") return rawValue;
      const s = String(rawValue).toLowerCase().trim();
      if (s === "on" || s === "true" || s === "yes" || s === "1") return true;
      if (s === "off" || s === "false" || s === "no" || s === "0") return false;
      throw new ScaleError(`Cannot interpret "${rawValue}" as boolean`);
    }
    case "enum": {
      const key = String(rawValue).trim();
      if (!(key in scaling.map)) {
        throw new ScaleError(
          `"${key}" not in enum map. Allowed: ${Object.keys(scaling.map).join(", ")}`,
        );
      }
      return scaling.map[key]!;
    }
    case "passthrough": {
      if (typeof rawValue === "number") return rawValue;
      return takeNumber(parseRangeLow(String(rawValue)));
    }
  }
}
