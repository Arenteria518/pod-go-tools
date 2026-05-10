import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { L6Preset, type Block } from "../schema/pgp.ts";

export interface ExtractedModel {
  modelId: string;
  type?: number;
  paramDefaults: Record<string, number | string | boolean>;
  metaKeys: Record<string, number | string | boolean>;
  seenIn: string[];
}

export interface ExtractReport {
  models: Map<string, ExtractedModel>;
  presetMeta: {
    appversion: number;
    deviceVersion: number;
    device: number;
    buildSha?: string;
    source: string;
  } | null;
}

const PARAM_KEY = (k: string): boolean => !k.startsWith("@");

function pgpFilesIn(target: string): string[] {
  const stat = statSync(target);
  if (stat.isFile()) return [target];
  return readdirSync(target)
    .filter((f) => f.endsWith(".pgp"))
    .map((f) => join(target, f));
}

export function extract(target: string): ExtractReport {
  const files = pgpFilesIn(target);
  const models = new Map<string, ExtractedModel>();
  let latestMeta: ExtractReport["presetMeta"] = null;
  let latestModified = 0;

  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    const result = L6Preset.safeParse(parsed);
    if (!result.success) {
      console.warn(`skip ${file}: schema mismatch`);
      continue;
    }
    const preset = result.data;
    const modified = preset.data.meta.modifieddate ?? 0;
    if (modified >= latestModified) {
      latestModified = modified;
      latestMeta = {
        appversion: preset.data.meta.appversion,
        deviceVersion: preset.data.device_version,
        device: preset.data.device,
        buildSha: preset.data.meta.build_sha,
        source: file,
      };
    }

    for (const [blockKey, block] of Object.entries(preset.data.tone.dsp0)) {
      if (blockKey === "input" || blockKey === "output") continue;
      const b = block as Block;
      const modelId = b["@model"];
      if (!modelId) continue;

      const existing = models.get(modelId);
      const paramDefaults: ExtractedModel["paramDefaults"] = {};
      const metaKeys: ExtractedModel["metaKeys"] = {};
      for (const [k, v] of Object.entries(b)) {
        if (k === "@position" || k === "@enabled" || k === "@model") continue;
        if (typeof v !== "number" && typeof v !== "string" && typeof v !== "boolean") continue;
        if (PARAM_KEY(k)) paramDefaults[k] = v;
        else metaKeys[k] = v;
      }

      if (!existing) {
        models.set(modelId, {
          modelId,
          type: b["@type"],
          paramDefaults,
          metaKeys,
          seenIn: [file],
        });
      } else {
        existing.seenIn.push(file);
        for (const [k, v] of Object.entries(paramDefaults)) {
          if (!(k in existing.paramDefaults)) existing.paramDefaults[k] = v;
        }
        for (const [k, v] of Object.entries(metaKeys)) {
          if (!(k in existing.metaKeys)) existing.metaKeys[k] = v;
        }
      }
    }
  }

  return { models, presetMeta: latestMeta };
}

export function summarize(report: ExtractReport): string {
  const lines: string[] = [];
  lines.push(`Models found: ${report.models.size}`);
  if (report.presetMeta) {
    const m = report.presetMeta;
    lines.push(
      `Latest sample: ${m.source}`,
      `  appversion=${m.appversion} device_version=${m.deviceVersion} device=${m.device}` +
        (m.buildSha ? ` build_sha=${m.buildSha}` : ""),
    );
  }
  lines.push("");
  for (const m of [...report.models.values()].sort((a, b) => a.modelId.localeCompare(b.modelId))) {
    const params = Object.keys(m.paramDefaults).sort().join(", ");
    lines.push(`  ${m.modelId} [type=${m.type ?? "?"}] params=[${params}]`);
  }
  return lines.join("\n");
}
