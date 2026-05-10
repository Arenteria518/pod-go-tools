import type { PatchSpec, BlockSettings as PatchBlock } from "../schema/patch.ts";
import type { L6Preset } from "../schema/pgp.ts";
import { findBlock, findMissing, findParam, PRESET_META, REGISTRY } from "../registry/blocks.ts";
import { scale, ScaleError } from "../util/scale.ts";

export interface GenerateWarning {
  level: "warn" | "info";
  blockAlias?: string;
  paramName?: string;
  message: string;
}

export interface GenerateResult {
  preset: L6Preset;
  warnings: GenerateWarning[];
}

const VOL_BLOCK_INDEX = 0;
const WAH_BLOCK_INDEX = 1;
const FX_LOOP_BLOCK_INDEX = 4;
const AMP_BLOCK_INDEX = 5;
const CAB_BLOCK_INDEX = 6;
const PRE_LOOP_SLOTS = [2, 3];
const POST_LOOP_SLOTS = [7, 8, 9];
const FILLER_SLOTS: number[] = [];

function isAmpHeader(b: PatchBlock): boolean {
  if (b.rawHeader.toLowerCase().startsWith("amp")) return true;
  return false;
}

function isFxLoopHeader(b: PatchBlock): boolean {
  return /fx\s*loop|effects\s*loop/i.test(b.alias);
}

function isPostLoop(b: PatchBlock): boolean {
  const haystack = `${b.role ?? ""} ${b.note ?? ""}`.toLowerCase();
  if (/post.?loop|fx\s*[34]/.test(haystack)) return true;
  return /reverb|delay|chorus|trem|vibe|mod/i.test(b.alias);
}

interface AssignedBlock {
  blockIndex: number;
  patchBlock: PatchBlock;
}

function assignPositions(patch: PatchSpec): { assigned: AssignedBlock[]; ampPresent: boolean; fxLoopPresent: boolean } {
  const result: AssignedBlock[] = [];
  let ampPresent = false;
  let fxLoopPresent = false;
  const preLoop: PatchBlock[] = [];
  const postLoop: PatchBlock[] = [];

  for (const b of patch.blocks) {
    if (isAmpHeader(b)) {
      result.push({ blockIndex: AMP_BLOCK_INDEX, patchBlock: b });
      ampPresent = true;
    } else if (isFxLoopHeader(b)) {
      result.push({ blockIndex: FX_LOOP_BLOCK_INDEX, patchBlock: b });
      fxLoopPresent = true;
    } else if (isPostLoop(b)) {
      postLoop.push(b);
    } else {
      preLoop.push(b);
    }
  }

  for (let i = 0; i < preLoop.length && i < PRE_LOOP_SLOTS.length; i++) {
    result.push({ blockIndex: PRE_LOOP_SLOTS[i]!, patchBlock: preLoop[i]! });
  }
  for (let i = 0; i < postLoop.length && i < POST_LOOP_SLOTS.length; i++) {
    result.push({ blockIndex: POST_LOOP_SLOTS[i]!, patchBlock: postLoop[i]! });
  }

  return { assigned: result, ampPresent, fxLoopPresent };
}

function emptyBlock(position: number): Record<string, unknown> {
  return { "@position": position };
}

function buildBlockJson(
  patchBlock: PatchBlock,
  position: number,
  warnings: GenerateWarning[],
): Record<string, unknown> | null {
  const entry = findBlock(patchBlock.alias);
  if (!entry) {
    const missing = findMissing(patchBlock.alias);
    const tag = missing
      ? missing.category && missing.basedOn && missing.manualPage
        ? `[${missing.category}, based on ${missing.basedOn}, manual p.${missing.manualPage}]`
        : missing.basedOn
          ? `[based on ${missing.basedOn}]`
          : "[in manual catalog]"
      : "[not in manual catalog — possible typo]";
    const expected = missing && missing.expectedParams.length > 0
      ? ` Expected params: ${missing.expectedParams.join(", ")}.`
      : "";
    warnings.push({
      level: "warn",
      blockAlias: patchBlock.alias,
      message:
        `Unknown block "${patchBlock.alias}" ${tag}. Skipped. ` +
        `Export a preset containing this block from POD Go Edit, then run ` +
        `\`pod-go extract <file>.pgp --update-registry\`.${expected}`,
    });
    return null;
  }
  const block: Record<string, unknown> = {
    "@enabled": true,
    "@position": position,
    "@model": entry.modelId,
    "@type": entry.type,
  };
  for (const [k, v] of Object.entries(entry.metaDefaults ?? {})) {
    block[k] = v;
  }
  for (const [k, v] of Object.entries(entry.paramDefaults ?? {})) {
    block[k] = v;
  }

  for (const [paramName, rawValue] of Object.entries(patchBlock.params)) {
    if (rawValue === "" || (typeof rawValue === "string" && rawValue.toLowerCase() === "default")) {
      continue;
    }
    const mapping = findParam(entry, paramName);
    if (!mapping) {
      warnings.push({
        level: "warn",
        blockAlias: patchBlock.alias,
        paramName,
        message: `Param "${paramName}" not in registry for block "${patchBlock.alias}". Ignored.`,
      });
      continue;
    }
    try {
      block[mapping.jsonKey] = scale(rawValue, mapping.scaling);
    } catch (e) {
      const msg = e instanceof ScaleError ? e.message : String(e);
      warnings.push({
        level: "warn",
        blockAlias: patchBlock.alias,
        paramName,
        message: `Failed to scale "${paramName}"="${rawValue}": ${msg}. Ignored.`,
      });
    }
  }
  return block;
}

function buildSnapshot(
  index: number,
  name: string,
  blocksOnByIndex: Record<number, boolean>,
  ledColor: number,
  pedalState: number,
  validForRendering: boolean,
): Record<string, unknown> {
  const blocks: Record<string, boolean> = {};
  for (let i = 0; i <= 9; i++) {
    blocks[`block${i}`] = blocksOnByIndex[i] ?? false;
  }
  return {
    "@tempo": 120,
    "@valid": validForRendering,
    "@pedalstate": pedalState,
    "@name": name,
    "@ledcolor": ledColor,
    blocks: { dsp0: blocks },
    controllers: { dsp0: {} },
  };
}

const SNAPSHOT_DEFAULTS = [
  { name: "Pod Go Modeling", led: 2 },
  { name: "Orange Clean", led: 6 },
  { name: "Orange Dirty", led: 11 },
  { name: "Lead Boost", led: 0 },
];

function applyOverrides(
  baseOn: Record<number, boolean>,
  overrides: PatchSpec["snapshots"][number] | undefined,
  aliasToIndex: Map<string, number>,
): Record<number, boolean> {
  const out = { ...baseOn };
  if (!overrides) return out;
  const norm = (s: string): string => s.toLowerCase().trim();
  for (const onAlias of overrides.blocksOn ?? []) {
    const idx = aliasToIndex.get(norm(onAlias));
    if (idx !== undefined) out[idx] = true;
  }
  for (const offAlias of overrides.blocksOff ?? []) {
    const idx = aliasToIndex.get(norm(offAlias));
    if (idx !== undefined) out[idx] = false;
  }
  return out;
}

export function generate(patch: PatchSpec): GenerateResult {
  const warnings: GenerateWarning[] = [];
  const { assigned, ampPresent } = assignPositions(patch);

  const dsp0: Record<string, unknown> = {
    input: {
      noiseGate: true,
      "@input": 1,
      "@model": "P34_AppDSPFlowInput",
      threshold: -52,
      decay: 0.5,
    },
    output: {
      pan: 0.5,
      "@model": "P34_AppDSPFlowOutput",
      gain: 0,
      "@output": 1,
    },
  };

  const aliasToIndex = new Map<string, number>();
  const populatedIndexes = new Set<number>();

  const volEntry = findBlock("Volume");
  if (volEntry) {
    dsp0[`block${VOL_BLOCK_INDEX}`] = {
      "@enabled": true,
      "@position": VOL_BLOCK_INDEX,
      "@model": volEntry.modelId,
      "@type": volEntry.type,
      ...volEntry.metaDefaults,
      ...volEntry.paramDefaults,
    };
    populatedIndexes.add(VOL_BLOCK_INDEX);
    aliasToIndex.set("volume", VOL_BLOCK_INDEX);
    aliasToIndex.set("vol", VOL_BLOCK_INDEX);
  }

  const wahEntry = findBlock("Fassel");
  if (wahEntry) {
    dsp0[`block${WAH_BLOCK_INDEX}`] = {
      "@enabled": false,
      "@position": WAH_BLOCK_INDEX,
      "@model": wahEntry.modelId,
      "@type": wahEntry.type,
      ...wahEntry.metaDefaults,
      ...wahEntry.paramDefaults,
    };
    populatedIndexes.add(WAH_BLOCK_INDEX);
    aliasToIndex.set("wah", WAH_BLOCK_INDEX);
    aliasToIndex.set("fassel", WAH_BLOCK_INDEX);
  }

  const fxLoopEntry = findBlock("FX Loop");
  if (fxLoopEntry) {
    const block: Record<string, unknown> = {
      "@enabled": true,
      "@position": FX_LOOP_BLOCK_INDEX,
      "@model": fxLoopEntry.modelId,
      "@type": fxLoopEntry.type,
      ...fxLoopEntry.metaDefaults,
      ...fxLoopEntry.paramDefaults,
    };
    dsp0[`block${FX_LOOP_BLOCK_INDEX}`] = block;
    populatedIndexes.add(FX_LOOP_BLOCK_INDEX);
    aliasToIndex.set("fx loop", FX_LOOP_BLOCK_INDEX);
  }

  const cabEntry = findBlock("Greenback");
  if (cabEntry) {
    const block: Record<string, unknown> = {
      "@enabled": false,
      "@position": CAB_BLOCK_INDEX,
      "@model": cabEntry.modelId,
      "@type": cabEntry.type,
      ...cabEntry.metaDefaults,
      ...cabEntry.paramDefaults,
    };
    dsp0[`block${CAB_BLOCK_INDEX}`] = block;
    populatedIndexes.add(CAB_BLOCK_INDEX);
    aliasToIndex.set("cab", CAB_BLOCK_INDEX);
    aliasToIndex.set("greenback", CAB_BLOCK_INDEX);
  }

  for (const a of assigned) {
    if (populatedIndexes.has(a.blockIndex)) continue;
    const json = buildBlockJson(a.patchBlock, a.blockIndex, warnings);
    if (json) {
      dsp0[`block${a.blockIndex}`] = json;
      populatedIndexes.add(a.blockIndex);
      aliasToIndex.set(a.patchBlock.alias.toLowerCase().trim(), a.blockIndex);
    }
  }

  for (const i of [...PRE_LOOP_SLOTS, ...POST_LOOP_SLOTS, ...FILLER_SLOTS, AMP_BLOCK_INDEX]) {
    if (!populatedIndexes.has(i)) {
      dsp0[`block${i}`] = emptyBlock(i);
    }
  }

  const baseOn: Record<number, boolean> = {};
  for (let i = 0; i <= 9; i++) baseOn[i] = populatedIndexes.has(i);

  const ss1On = { ...baseOn };
  if (populatedIndexes.has(AMP_BLOCK_INDEX)) ss1On[AMP_BLOCK_INDEX] = true;
  if (populatedIndexes.has(CAB_BLOCK_INDEX)) ss1On[CAB_BLOCK_INDEX] = false;
  if (populatedIndexes.has(FX_LOOP_BLOCK_INDEX)) ss1On[FX_LOOP_BLOCK_INDEX] = true;

  const ss2On = { ...ss1On };
  if (populatedIndexes.has(AMP_BLOCK_INDEX)) ss2On[AMP_BLOCK_INDEX] = false;
  const ss3On = { ...ss2On };
  const ss4On = { ...ss1On };

  const userSnapshotMap = new Map<number, PatchSpec["snapshots"][number]>();
  for (const s of patch.snapshots) userSnapshotMap.set(s.index, s);

  const snap0 = applyOverrides(ss1On, userSnapshotMap.get(0), aliasToIndex);
  const snap1 = applyOverrides(ss2On, userSnapshotMap.get(1), aliasToIndex);
  const snap2 = applyOverrides(ss3On, userSnapshotMap.get(2), aliasToIndex);
  const snap3 = applyOverrides(ss4On, userSnapshotMap.get(3), aliasToIndex);

  const snapshotName = (i: number): string =>
    userSnapshotMap.get(i)?.name ?? SNAPSHOT_DEFAULTS[i]!.name;

  const tone: Record<string, unknown> = {
    dsp0,
    dsp1: {},
    global: {
      "@pedalstate": 1,
      "@model": "@global_params",
      "@tempo": 120,
      "@cursor_group": "block5",
      "@current_snapshot": 0,
    },
    footswitch: { dsp0: {} },
    snapshot0: buildSnapshot(0, snapshotName(0), snap0, SNAPSHOT_DEFAULTS[0]!.led, 1, true),
    snapshot1: buildSnapshot(1, snapshotName(1), snap1, SNAPSHOT_DEFAULTS[1]!.led, 1, userSnapshotMap.has(1)),
    snapshot2: buildSnapshot(2, snapshotName(2), snap2, SNAPSHOT_DEFAULTS[2]!.led, 1, userSnapshotMap.has(2)),
    snapshot3: buildSnapshot(3, snapshotName(3), snap3, SNAPSHOT_DEFAULTS[3]!.led, 1, userSnapshotMap.has(3)),
  };

  for (const fs of patch.footswitches) {
    if (fs.blockAlias === "(open)") continue;
    const idx = aliasToIndex.get(fs.blockAlias.toLowerCase().trim());
    if (idx === undefined) {
      warnings.push({
        level: "info",
        blockAlias: fs.blockAlias,
        message: `Footswitch FS${fs.fsIndex} references unknown block "${fs.blockAlias}". Ignored.`,
      });
      continue;
    }
    const fwSection = (tone.footswitch as { dsp0: Record<string, unknown> }).dsp0;
    fwSection[`block${idx}`] = {
      "@fs_ledcolor": 0,
      "@fs_label": fs.label ?? fs.blockAlias,
      "@fs_momentary": false,
      "@fs_primary": true,
      "@fs_index": fs.fsIndex,
      "@fs_enabled": true,
    };
  }

  if (!ampPresent) {
    warnings.push({
      level: "info",
      message: "No amp block recognized for this patch — block4 left empty.",
    });
  }
  const knownBlockCount = patch.blocks.filter((b) => findBlock(b.alias) !== undefined).length;
  warnings.push({
    level: "info",
    message: `${knownBlockCount}/${patch.blocks.length} blocks resolved. ${patch.blocks.length - knownBlockCount} need samples exported from POD Go Edit.`,
  });

  const preset: L6Preset = {
    version: 6,
    meta: { original: 0, premium: 0, pbn: 0 },
    schema: "L6Preset",
    data: {
      meta: {
        application: "POD Go Edit",
        appversion: PRESET_META.appversion,
        name: patch.name.slice(0, 32),
        song: patch.name,
        author: "pod-go-tools",
        band: patch.artist ?? "",
        ...(PRESET_META.buildSha ? { build_sha: PRESET_META.buildSha } : {}),
        modifieddate: Math.floor(Date.now() / 1000),
      },
      device_version: PRESET_META.deviceVersion,
      tone: tone as L6Preset["data"]["tone"],
      device: PRESET_META.device,
    },
  };

  return { preset, warnings };
}

export function summarizeRegistry(): string {
  const lines: string[] = [];
  lines.push(`Registry: ${REGISTRY.blocks.length} known blocks, ${REGISTRY.missing.length} known-but-unsampled.`);
  lines.push("Known blocks:");
  for (const b of REGISTRY.blocks) {
    lines.push(`  ✓ ${b.aliases[0]} → ${b.modelId}`);
  }
  lines.push("Need samples (export from POD Go Edit, then `pod-go extract`):");
  for (const m of REGISTRY.missing) {
    lines.push(`  · ${m.aliases.join(" / ")} — params: ${m.expectedParams.join(", ")}`);
  }
  return lines.join("\n");
}
