import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { extract, type ExtractReport } from "./extract.ts";

export interface SeedFile {
  generatedFrom: string[];
  presetMeta: {
    appversion: number;
    deviceVersion: number;
    device: number;
    buildSha?: string;
  };
  models: Record<
    string,
    {
      type?: number;
      paramDefaults: Record<string, number | string | boolean>;
      metaDefaults: Record<string, number | string | boolean>;
    }
  >;
}

export function buildSeed(report: ExtractReport): SeedFile {
  if (!report.presetMeta) {
    throw new Error("No presets found to seed from");
  }
  const seed: SeedFile = {
    generatedFrom: [...new Set([...report.models.values()].flatMap((m) => m.seenIn))].sort(),
    presetMeta: {
      appversion: report.presetMeta.appversion,
      deviceVersion: report.presetMeta.deviceVersion,
      device: report.presetMeta.device,
      buildSha: report.presetMeta.buildSha,
    },
    models: {},
  };
  for (const m of report.models.values()) {
    seed.models[m.modelId] = {
      type: m.type,
      paramDefaults: m.paramDefaults,
      metaDefaults: m.metaKeys,
    };
  }
  return seed;
}

export function writeSeed(report: ExtractReport, outPath: string): void {
  const seed = buildSeed(report);
  writeFileSync(outPath, JSON.stringify(seed, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const target = process.argv[2] ?? "fixtures/samples";
  const out = process.argv[3] ?? join("src", "registry", "seed.json");
  const report = extract(target);
  writeSeed(report, out);
  console.log(`Wrote ${report.models.size} models to ${out}`);
}
