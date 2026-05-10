import { describe, it, expect } from "vitest";
import { join } from "node:path";
import { extract } from "../src/registry/extract.ts";

const samplesDir = join(import.meta.dirname, "..", "fixtures", "samples");

describe("extract", () => {
  const report = extract(samplesDir);

  it("finds at least one preset's metadata", () => {
    expect(report.presetMeta).not.toBeNull();
    expect(report.presetMeta?.appversion).toBeGreaterThan(0);
    expect(report.presetMeta?.deviceVersion).toBeGreaterThan(0);
  });

  it("finds the FX Loop block model", () => {
    expect(report.models.has("HD2_FXLoopMono1")).toBe(true);
    const fxLoop = report.models.get("HD2_FXLoopMono1")!;
    expect(fxLoop.type).toBe(5);
    expect(Object.keys(fxLoop.paramDefaults)).toEqual(
      expect.arrayContaining(["Send", "Return", "Mix"]),
    );
  });

  it("finds at least one amp model", () => {
    const amps = [...report.models.values()].filter((m) => m.type === 1);
    expect(amps.length).toBeGreaterThan(0);
  });

  it("extracts cab model with raw-Hz params (LowCut/HighCut)", () => {
    const cab = report.models.get("HD2_Cab4x12Greenback25");
    expect(cab).toBeDefined();
    expect(typeof cab!.paramDefaults["LowCut"]).toBe("number");
    expect((cab!.paramDefaults["LowCut"] as number) > 1).toBe(true);
  });
});
