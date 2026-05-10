import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { L6Preset } from "../src/schema/pgp.ts";

const samplesDir = join(import.meta.dirname, "..", "fixtures", "samples");
const samples = readdirSync(samplesDir).filter((f) => f.endsWith(".pgp"));

describe("L6Preset schema", () => {
  it("finds at least one sample", () => {
    expect(samples.length).toBeGreaterThan(0);
  });

  for (const file of samples) {
    describe(file, () => {
      const raw = readFileSync(join(samplesDir, file), "utf8");
      const parsed = JSON.parse(raw) as unknown;

      it("validates against the schema", () => {
        const result = L6Preset.safeParse(parsed);
        if (!result.success) {
          throw new Error(
            `Schema validation failed:\n${JSON.stringify(result.error.issues, null, 2)}`,
          );
        }
      });

      it("round-trips key fields without loss", () => {
        const v = L6Preset.parse(parsed);
        expect(v.schema).toBe("L6Preset");
        expect(v.version).toBe(6);
        expect(v.data.tone.dsp0).toBeDefined();
        expect(v.data.meta.application).toBe("POD Go Edit");
      });
    });
  }
});
