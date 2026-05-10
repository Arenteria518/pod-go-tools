import { describe, it, expect } from "vitest";
import { scale, parseRangeLow } from "../src/util/scale.ts";

describe("parseRangeLow", () => {
  it("returns the lower bound of a range", () => {
    expect(parseRangeLow("2.5–3")).toBe("2.5");
    expect(parseRangeLow("0.5-1")).toBe("0.5");
  });
  it("passes single values through", () => {
    expect(parseRangeLow("7")).toBe("7");
    expect(parseRangeLow("130ms")).toBe("130ms");
  });
});

describe("scale", () => {
  it("zeroToTen: 7 → 0.7", () => {
    expect(scale("7", { kind: "zeroToTen" })).toBe(0.7);
    expect(scale(7, { kind: "zeroToTen" })).toBe(0.7);
    expect(scale("2.5–3", { kind: "zeroToTen" })).toBe(0.25);
  });

  it("percent: '25%' → 0.25", () => {
    expect(scale("25%", { kind: "percent" })).toBe(0.25);
    expect(scale("70%", { kind: "percent" })).toBe(0.7);
  });

  it("percent: bare number > 1 treated as 0-100", () => {
    expect(scale("70", { kind: "percent" })).toBe(0.7);
  });

  it("hz: '200Hz' → 200", () => {
    expect(scale("200Hz", { kind: "hz" })).toBe(200);
    expect(scale("250 Hz", { kind: "hz" })).toBe(250);
  });

  it("khz: '6kHz' → 6000", () => {
    expect(scale("6kHz", { kind: "khz" })).toBe(6000);
  });

  it("msToSeconds: '130ms' → 0.13", () => {
    expect(scale("130ms", { kind: "msToSeconds" })).toBe(0.13);
    expect(scale("80ms", { kind: "msToSeconds" })).toBe(0.08);
  });

  it("seconds: '1.8s' → 1.8", () => {
    expect(scale("1.8s", { kind: "seconds" })).toBe(1.8);
    expect(scale("0.6s", { kind: "seconds" })).toBe(0.6);
  });

  it("db: '-75dB' → -75", () => {
    expect(scale("-75dB", { kind: "db" })).toBe(-75);
    expect(scale("-30 dB", { kind: "db" })).toBe(-30);
  });

  it("bool: on/off, true/false", () => {
    expect(scale("on", { kind: "bool" })).toBe(true);
    expect(scale("OFF", { kind: "bool" })).toBe(false);
    expect(scale(true, { kind: "bool" })).toBe(true);
  });

  it("enum: looks up key", () => {
    const enumScaling = { kind: "enum" as const, map: { Instrument: 0, Line: 1 } };
    expect(scale("Instrument", enumScaling)).toBe(0);
    expect(scale("Line", enumScaling)).toBe(1);
  });

  it("enum: throws on unknown key", () => {
    const enumScaling = { kind: "enum" as const, map: { Instrument: 0, Line: 1 } };
    expect(() => scale("Foo", enumScaling)).toThrow(/Allowed: Instrument, Line/);
  });
});
