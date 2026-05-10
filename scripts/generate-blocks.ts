// Generate skeleton BlockEntry source for every model in seed.json.
// Run: pnpm tsx scripts/generate-blocks.ts
// Output: src/registry/blocks.generated.ts (review before swapping in for blocks.ts).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SeedFile } from "../src/registry/seed.ts";

const ROOT = join(import.meta.dirname, "..");
const seed = JSON.parse(
  readFileSync(join(ROOT, "src/registry/seed.json"), "utf-8")
) as SeedFile;
const catalog = JSON.parse(
  readFileSync(join(ROOT, "src/registry/manual-catalog.json"), "utf-8")
) as Record<string, unknown>;

interface CatalogEntry {
  name: string;
  basedOn: string;
  page: number;
  category: string;
}

const CATEGORIES = ["amp", "cab", "distortion", "dynamics", "eq", "modulation", "delay", "reverb", "pitch", "filter", "wah"];

function normalize(s: string): string {
  return s.toLowerCase().replace(/[\s!?.,'"()/–—-]/g, "");
}

const catalogIndex = new Map<string, CatalogEntry>();
const catalogList: CatalogEntry[] = [];
for (const cat of CATEGORIES) {
  const entries = catalog[cat] as Array<{ name: string; basedOn: string; page: number }> | undefined;
  if (!entries) continue;
  for (const e of entries) {
    const ce: CatalogEntry = { ...e, category: cat };
    catalogList.push(ce);
    const k = normalize(e.name);
    if (!catalogIndex.has(k)) catalogIndex.set(k, ce);
  }
}

// Manual aliases for IDs whose extracted name doesn't match the catalog literally.
// Maps normalized stripped-modelId → canonical catalog name.
const MANUAL_NAME_OVERRIDES: Record<string, string> = {
  dynroom: "Dynamic Room",
  dynhall: "Dynamic Hall",
  dynplate: "Dynamic Plate",
  dynambience: "Dynamic Ambience",
  graphic10band: "10 Band Graphic",
  caliqgraphic: "Cali Q Graphic",
  caliq: "Cali Q Graphic",
  lowcuthighcut: "Low and High Cut",
  parametric: "Parametric",
  simple3band: "Simple EQ",
  ukwah846: "UK Wah 846",
  fassel: "Fassel",
  weeper: "Weeper",
  teardrop310: "Teardrop 310",
  pitchwham: "Pitch Wham",
  simplepitch: "Simple Pitch",
  opticaltrem: "Optical Trem",
  ubiquitousvibe: "Ubiquitous Vibe",
  trinitychorus: "Trinity Chorus",
  "70schorus": "70s Chorus",
  chorus: "Chorus",
  transistortape: "Transistor Tape",
  fxloop: "FX Loop",
  // DM4/MM4 are legacy stomp modelers — not in the manual catalog as-is.
  dm4tubedrive: "Tube Drive",
  mm4analogflanger: "Gray Flanger",
  compulsivedrive: "Compulsive Drive",
  minotaur: "Minotaur",
  teemah: "Teemah!",
  hedgehogd9: "Hedgehog D9",
  deezonevintage: "Deez One Vintage",
  deezonemod: "Deez One Mod",
  trianglefuzz: "Triangle Fuzz",
  deluxecomp: "Deluxe Comp",
  kinkycomp: "Kinky Comp",
  lastudiocomp: "LA Studio Comp",
  plate: "Plate",
  plateaux: "Plateaux",
  glitz: "Glitz",
  ganymede: "Ganymede",
  doubletank: "Double Tank",
  hall: "Hall",
  room: "Room",
  spring: "Spring",
  chamber: "Chamber",
};

// Strip HD2_/VIC_ prefix, category prefix, Mono/Stereo suffix.
const CATEGORY_PREFIXES = [
  "Amp", "Cab", "CabMicIr_", "Cab4x", "Cab2x", "Cab1x",
  "Dist", "Compressor", "Tremolo", "Chorus", "Phaser",
  "Delay", "Reverb", "Pitch", "Wah", "VolPan",
  "EQ_STATIC_", "EQ",
  "FXLoop",
  "DM4", "MM4",
];

function stripModelName(modelId: string): string {
  let s = modelId.replace(/^HD2_/, "").replace(/^VIC_/, "");
  for (const p of CATEGORY_PREFIXES) {
    if (s.startsWith(p)) {
      s = s.slice(p.length);
      break;
    }
  }
  s = s.replace(/(Mono|Stereo)(\d*)$/, "");
  return s;
}

function toFriendlyName(stripped: string): string {
  // Insert spaces between camelCase boundaries.
  return stripped
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([A-Z][a-z]+)(\d)/g, "$1 $2")
    .trim();
}

function categoryFromModelId(modelId: string): string | undefined {
  if (/Reverb/.test(modelId)) return "reverb";
  if (/Delay/.test(modelId)) return "delay";
  if (/Compressor|Comp/.test(modelId)) return "dynamics";
  if (/Dist|Drive|Fuzz|Boost/.test(modelId)) return "distortion";
  if (/Chorus|Phaser|Flanger|Tremolo|Vibe/.test(modelId)) return "modulation";
  if (/Pitch/.test(modelId)) return "pitch";
  if (/Wah/.test(modelId)) return "wah";
  if (/EQ/.test(modelId)) return "eq";
  if (/Amp/.test(modelId)) return "amp";
  if (/Cab/.test(modelId)) return "cab";
  return undefined;
}

function findCatalogFor(modelId: string): { entry?: CatalogEntry; fallbackName: string } {
  const stripped = stripModelName(modelId);
  const normStripped = normalize(stripped);

  // 1. Manual override.
  if (MANUAL_NAME_OVERRIDES[normStripped]) {
    const target = normalize(MANUAL_NAME_OVERRIDES[normStripped]);
    const hit = catalogIndex.get(target);
    if (hit) return { entry: hit, fallbackName: hit.name };
    return { fallbackName: MANUAL_NAME_OVERRIDES[normStripped] };
  }

  // 2. Direct match.
  const direct = catalogIndex.get(normStripped);
  if (direct) return { entry: direct, fallbackName: direct.name };

  // 3. Substring match — find any catalog entry whose normalized name appears in stripped.
  // Guard against empty stripped (e.g. HD2_FXLoopMono1 strips to nothing) — every string contains "".
  if (normStripped.length >= 4) {
    for (const e of catalogList) {
      const en = normalize(e.name);
      if (en.length >= 4 && (normStripped.includes(en) || en.includes(normStripped))) {
        return { entry: e, fallbackName: e.name };
      }
    }
  }

  // 4. No match — emit camelCase-spaced version as fallback.
  return { fallbackName: toFriendlyName(stripped) };
}

// Scaling-kind heuristic by parameter name + default value.
type ScalingKind =
  | { kind: "zeroToTen" }
  | { kind: "percent" }
  | { kind: "hz" }
  | { kind: "khz" }
  | { kind: "ms" }
  | { kind: "seconds" }
  | { kind: "db" }
  | { kind: "bool" }
  | { kind: "passthrough" }
  | { kind: "enum"; map: Record<string, number | boolean | string> };

function inferScaling(paramName: string, defaultValue: number | string | boolean, modelId: string): { scaling: ScalingKind; markdownName: string } {
  const n = paramName;
  const lower = paramName.toLowerCase();

  // Booleans first.
  if (typeof defaultValue === "boolean") {
    // Some bools map to enum (Version, LPHP, Mode toggles).
    if (n === "Version") {
      return { markdownName: "Version", scaling: { kind: "enum", map: { V1: false, V2: true } } };
    }
    if (n === "LPHP") {
      return { markdownName: "Peak Type", scaling: { kind: "enum", map: { Low: false, High: true } } };
    }
    return { markdownName: prettyParam(n), scaling: { kind: "bool" } };
  }

  // Hz patterns.
  if (/^Hz$/i.test(lower) || lower.endsWith("cut") || lower.endsWith("freq") || /^[0-9]+(p[0-9]+)?hz$/i.test(n)) {
    return { markdownName: prettyParam(n), scaling: { kind: "hz" } };
  }
  if (/^[0-9.]+khz$/i.test(n) || lower.endsWith("khz")) {
    return { markdownName: prettyParam(n), scaling: { kind: "khz" } };
  }

  // Time-based.
  if (lower === "time" || lower.startsWith("predelay") || lower === "predelay" || lower === "delay" || /^time\d*$/.test(lower)) {
    return { markdownName: prettyParam(n), scaling: { kind: "ms" } };
  }
  if (lower === "decay" && /reverb/i.test(modelId)) {
    // POD Go stores reverb Decay as a 0-1 normalized knob value (not raw seconds).
    return { markdownName: "Decay", scaling: { kind: "zeroToTen" } };
  }
  if (lower === "attack" || lower === "release") {
    return { markdownName: prettyParam(n), scaling: { kind: "ms" } };
  }
  if (lower === "threshold" || lower === "knee") {
    return { markdownName: prettyParam(n), scaling: { kind: "db" } };
  }

  // Mix-style percent.
  if (lower === "mix" || lower.endsWith("mix") || lower === "ratio") {
    return { markdownName: prettyParam(n), scaling: { kind: "percent" } };
  }

  // Pitch / cents are integer passthrough.
  if (lower.startsWith("pitch") || lower.startsWith("cents") || lower.startsWith("interval")) {
    return { markdownName: prettyParam(n), scaling: { kind: "passthrough" } };
  }

  // Tempo sync / wave shape / mode-style — likely enums; mark as passthrough w/ TODO.
  if (lower.startsWith("temposync") || lower.startsWith("syncselect") || lower === "waveshape" || lower === "mode" || lower === "type" || lower === "preset" || lower === "mic" || lower === "position" || lower === "clipping") {
    return { markdownName: prettyParam(n), scaling: { kind: "passthrough" } };
  }

  // Pedal / VolumeTaper — passthrough.
  if (lower === "pedal" || lower === "volumetaper") {
    return { markdownName: prettyParam(n), scaling: { kind: "passthrough" } };
  }

  // Default: 0-10 knob.
  return { markdownName: prettyParam(n), scaling: { kind: "zeroToTen" } };
}

// Convert internal jsonKey to a markdown-friendly param name.
function prettyParam(jsonKey: string): string {
  // Special-case known frequency-band labels.
  if (/^[0-9]+(p[0-9]+)?Hz$/.test(jsonKey)) return jsonKey.replace("p", ".") + "z";
  if (/^[0-9.]+kHz$/.test(jsonKey)) return jsonKey;
  if (jsonKey === "ChVol") return "Ch Vol";
  if (jsonKey === "BiasX") return "Bias X";
  if (jsonKey === "LPHP") return "Peak Type";
  if (jsonKey === "WowFlutter") return "Wow/Fluttr";
  if (jsonKey === "LowCut") return "Low Cut";
  if (jsonKey === "HighCut") return "High Cut";
  if (jsonKey === "LowFreq") return "Low Freq";
  if (jsonKey === "HighFreq") return "High Freq";
  if (jsonKey === "MidFreq") return "Mid Freq";
  if (jsonKey === "LowGain") return "Low Gain";
  if (jsonKey === "HighGain") return "High Gain";
  if (jsonKey === "MidGain") return "Mid Gain";
  if (jsonKey === "LampBias") return "Lamp Bias";
  if (jsonKey === "Mod Mix") return "Mod Mix";
  if (jsonKey === "Predelay" || jsonKey === "PreDelay") return "Predelay";
  if (jsonKey === "Time1") return "Time";
  if (jsonKey === "Cents1") return "Cents";
  if (jsonKey === "Cents2") return "Cents 2";
  if (jsonKey === "Pitch1") return "Pitch 1";
  if (jsonKey === "Pitch2") return "Pitch 2";
  if (jsonKey === "Interval1") return "Interval";
  if (jsonKey === "LevelVoice1") return "Shift Level";
  if (jsonKey === "PitchMix") return "Pitch Mix";
  if (jsonKey === "TempoSync1") return "Tempo Sync 1";
  if (jsonKey === "TempoSync2") return "Tempo Sync 2";
  if (jsonKey === "SyncSelect1") return "Sync Select 1";
  if (jsonKey === "SyncSelect2") return "Sync Select 2";
  if (jsonKey === "BassBoost") return "Bass Boost";
  if (jsonKey === "BassFreq") return "Bass Freq";
  if (jsonKey === "ERLevel") return "ER Level";
  if (jsonKey === "MatrFreq") return "Matrix Freq";
  if (jsonKey === "FcHigh") return "Fc High";
  if (jsonKey === "FcLow") return "Fc Low";
  return jsonKey;
}

// JSON.stringify scaling preserving the exact format of existing entries.
function stringifyScaling(s: ScalingKind): string {
  if (s.kind === "enum") return `{ kind: "enum", map: ${JSON.stringify(s.map)} }`;
  return `{ kind: "${s.kind}" }`;
}

// Type-number → POD Go block type used in the binary preset.
function typeFor(modelId: string, defaultType?: number): number {
  if (defaultType !== undefined) return defaultType;
  return 0;
}

interface GeneratedBlock {
  varName: string;
  modelId: string;
  friendlyName: string;
  catalog?: CatalogEntry;
  type: number;
  aliases: string[];
  params: Array<{ markdownName: string; jsonKey: string; scaling: ScalingKind }>;
  metaDefaults: Record<string, number | string | boolean>;
}

// Per-model overrides for scaling rules and aliases that the heuristic can't infer.
interface ModelOverride {
  name?: string;
  extraAliases?: string[];
  // Replace the scaling of an inferred markdown param.
  replaceScaling?: Record<string, ScalingKind>;
  // Add new markdown params that point to existing jsonKeys (often with different scaling).
  additions?: Array<{ markdownName: string; jsonKey: string; scaling: ScalingKind }>;
}
const MODEL_OVERRIDES: Record<string, ModelOverride> = {
  HD2_FXLoopMono1: {
    name: "FX Loop",
    extraAliases: ["Mono FX Loop", "Effects Loop"],
    additions: [
      { markdownName: "Send Level", jsonKey: "Send", scaling: { kind: "enum", map: { Instrument: 0, Line: 0 } } },
      { markdownName: "Return Level", jsonKey: "Return", scaling: { kind: "enum", map: { Instrument: 0, Line: 0 } } },
    ],
  },
  HD2_PhaserUbiquitousVibeStereo: {
    replaceScaling: {
      Mode: { kind: "enum", map: { Chorus: false, Vibrato: true } },
    },
  },
  HD2_DistCompulsiveDriveMono: {
    replaceScaling: {
      "Peak Type": { kind: "enum", map: { Low: false, High: true } },
      Version: { kind: "enum", map: { V1: false, V2: true } },
    },
  },
  HD2_DistDeezOneModMono: {
    replaceScaling: {
      Clipping: { kind: "enum", map: { Symmetric: 0, Asymmetric: 1 } },
    },
  },
  HD2_DistTeemahMono: {
    replaceScaling: {
      Clipping: { kind: "enum", map: { Symmetric: 0, Center: 1, Asymmetric: 2 } },
    },
  },
  HD2_ChorusTrinityChorusStereo: {
    replaceScaling: {
      Mode: { kind: "enum", map: { Stereo: 0, Mono: 1 } },
    },
  },
  HD2_ChorusStereo: { name: "Chorus" },
  HD2_VolPanVolStereo: { name: "Volume", extraAliases: ["Vol", "Vol Pedal"] },
  HD2_WahFasselStereo: { name: "Fassel" },
  HD2_WahWeeperStereo: { name: "Weeper" },
  HD2_WahUKWah846Stereo: { name: "UK Wah 846" },
  HD2_WahTeardrop310Stereo: { name: "Teardrop 310" },
  HD2_DM4TubeDrive: { name: "Tube Drive" },
  HD2_MM4AnalogFlanger: { name: "Gray Flanger", extraAliases: ["Analog Flanger"] },
  HD2_Cab4x12Greenback25: { extraAliases: ["Greenback 25", "4x12 Greenback", "Greenback"] },
};

function varNameFor(modelId: string, friendlyName: string): string {
  // SCREAMING_SNAKE_CASE from friendly name. Fallback to stripped modelId.
  const base = friendlyName || stripModelName(modelId);
  return base
    .replace(/[!?.,'"()/–—-]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .toUpperCase()
    .replace(/^([0-9])/, "_$1");
}

const generated: GeneratedBlock[] = [];
const todos: string[] = [];

for (const [modelId, model] of Object.entries(seed.models)) {
  const override = MODEL_OVERRIDES[modelId];
  const { entry, fallbackName } = findCatalogFor(modelId);
  const friendlyName = override?.name ?? entry?.name ?? fallbackName;
  if (!entry && !override?.name) {
    todos.push(`  // TODO: ${modelId} — no catalog match. Best guess: "${friendlyName}".`);
  }

  const aliases = new Set<string>();
  aliases.add(friendlyName);
  if (override?.extraAliases) for (const a of override.extraAliases) aliases.add(a);
  // Add a few common variants if catalog name has punctuation.
  if (friendlyName.includes("!")) aliases.add(friendlyName.replace(/!/g, ""));
  // Category-suffix aliases — markdown often writes "Plate Reverb" / "Reverb Plate" / "Transistor Tape Delay".
  const cat = entry?.category ?? categoryFromModelId(modelId);
  if (cat === "reverb") {
    aliases.add(`${friendlyName} Reverb`);
    aliases.add(`Reverb ${friendlyName}`);
  } else if (cat === "delay") {
    aliases.add(`${friendlyName} Delay`);
    aliases.add(`Delay ${friendlyName}`);
  } else if (cat === "dynamics") {
    aliases.add(`${friendlyName} Comp`);
  }

  const params: GeneratedBlock["params"] = [];
  for (const [jsonKey, value] of Object.entries(model.paramDefaults)) {
    const inferred = inferScaling(jsonKey, value, modelId);
    let scaling = inferred.scaling;
    if (override?.replaceScaling?.[inferred.markdownName]) {
      scaling = override.replaceScaling[inferred.markdownName];
    }
    params.push({ markdownName: inferred.markdownName, jsonKey, scaling });
  }
  if (override?.additions) {
    for (const add of override.additions) {
      params.push(add);
    }
  }

  generated.push({
    varName: varNameFor(modelId, friendlyName),
    modelId,
    friendlyName,
    catalog: entry,
    type: typeFor(modelId, model.type),
    aliases: [...aliases],
    params,
    metaDefaults: model.metaDefaults,
  });
}

// Deduplicate var names (in case two models normalize to the same friendly name).
const seenVars = new Map<string, number>();
for (const g of generated) {
  const count = (seenVars.get(g.varName) ?? 0) + 1;
  seenVars.set(g.varName, count);
  if (count > 1) g.varName = `${g.varName}_${count}`;
}

// Emit TS source.
const lines: string[] = [];
lines.push(`// AUTO-GENERATED by scripts/generate-blocks.ts`);
lines.push(`// Review before replacing src/registry/blocks.ts.`);
lines.push(`// Hand-tune scaling kinds for params marked TODO.`);
lines.push(`import type { BlockEntry, MissingBlockHint, Registry, ParamMapping, CatalogEntry } from "./types.ts";`);
lines.push(`import seedJson from "./seed.json" with { type: "json" };`);
lines.push(`import catalogJson from "./manual-catalog.json" with { type: "json" };`);
lines.push(`import type { SeedFile } from "./seed.ts";`);
lines.push(``);
lines.push(`const seed = seedJson as SeedFile;`);
lines.push(``);
lines.push(`interface ManualCatalog { source: string; [category: string]: unknown; }`);
lines.push(`const catalog = catalogJson as unknown as ManualCatalog;`);
lines.push(`const CATALOG_CATEGORIES = ["amp", "cab", "distortion", "dynamics", "eq", "modulation", "delay", "reverb", "pitch", "filter"];`);
lines.push(``);
lines.push(`function indexKeysFor(name: string): string[] {`);
lines.push(`  const a = name.toLowerCase().trim();`);
lines.push(`  return [...new Set([`);
lines.push(`    a,`);
lines.push(`    a.replace(/\\s+/g, ""),`);
lines.push(`    a.replace(/[!?.,]/g, ""),`);
lines.push(`    a.replace(/[!?.,]/g, "").replace(/\\s+/g, ""),`);
lines.push(`  ])];`);
lines.push(`}`);
lines.push(``);
lines.push(`function buildCatalogIndex(): Map<string, CatalogEntry> {`);
lines.push(`  const idx = new Map<string, CatalogEntry>();`);
lines.push(`  for (const cat of CATALOG_CATEGORIES) {`);
lines.push(`    const entries = catalog[cat] as Array<{ name: string; basedOn: string; page: number }> | undefined;`);
lines.push(`    if (!entries) continue;`);
lines.push(`    for (const e of entries) {`);
lines.push(`      const value: CatalogEntry = { ...e, category: cat };`);
lines.push(`      for (const k of indexKeysFor(e.name)) {`);
lines.push(`        if (!idx.has(k)) idx.set(k, value);`);
lines.push(`      }`);
lines.push(`    }`);
lines.push(`  }`);
lines.push(`  return idx;`);
lines.push(`}`);
lines.push(`const CATALOG_INDEX = buildCatalogIndex();`);
lines.push(``);
lines.push(`export const PRESET_META = {`);
lines.push(`  appversion: seed.presetMeta.appversion,`);
lines.push(`  deviceVersion: seed.presetMeta.deviceVersion,`);
lines.push(`  device: seed.presetMeta.device,`);
lines.push(`  buildSha: seed.presetMeta.buildSha,`);
lines.push(`};`);
lines.push(``);
lines.push(`function defaultsFor(modelId: string): {`);
lines.push(`  paramDefaults: Record<string, number | string | boolean>;`);
lines.push(`  metaDefaults: Record<string, number | string | boolean>;`);
lines.push(`} {`);
lines.push(`  const m = seed.models[modelId];`);
lines.push(`  if (!m) return { paramDefaults: {}, metaDefaults: {} };`);
lines.push(`  return { paramDefaults: m.paramDefaults, metaDefaults: m.metaDefaults };`);
lines.push(`}`);
lines.push(``);

// Emit each block.
for (const g of generated) {
  const cat = g.catalog;
  if (cat) {
    lines.push(`// ${cat.name} — ${cat.basedOn} (manual p.${cat.page}, ${cat.category})`);
  } else {
    lines.push(`// ${g.modelId} — no catalog match; aliases derived from modelId`);
  }
  lines.push(`const ${g.varName}: BlockEntry = (() => {`);
  lines.push(`  const d = defaultsFor("${g.modelId}");`);
  lines.push(`  return {`);
  lines.push(`    aliases: ${JSON.stringify(g.aliases)},`);
  lines.push(`    modelId: "${g.modelId}",`);
  lines.push(`    type: ${g.type},`);
  lines.push(`    metaDefaults: { ...d.metaDefaults },`);
  lines.push(`    paramDefaults: d.paramDefaults,`);
  lines.push(`    params: {`);
  for (const p of g.params) {
    const needsTodo = p.scaling.kind === "passthrough" && /Mode|Type|Preset|Mic|Position|Clipping|TempoSync|SyncSelect|WaveShape/i.test(p.jsonKey);
    const todoComment = needsTodo ? ` // TODO enum mapping` : "";
    if (p.markdownName === p.jsonKey) {
      lines.push(`      ${quoteIfNeeded(p.markdownName)}: { jsonKey: "${p.jsonKey}", scaling: ${stringifyScaling(p.scaling)} },${todoComment}`);
    } else {
      lines.push(`      ${quoteIfNeeded(p.markdownName)}: { jsonKey: "${p.jsonKey}", scaling: ${stringifyScaling(p.scaling)} },${todoComment}`);
    }
  }
  lines.push(`    },`);
  lines.push(`  };`);
  lines.push(`})();`);
  lines.push(``);
}

// Emit registry.
lines.push(`export const REGISTRY: Registry = {`);
lines.push(`  blocks: [`);
for (const g of generated) {
  lines.push(`    ${g.varName},`);
}
lines.push(`  ],`);
lines.push(`  missing: [],`);
lines.push(`};`);
lines.push(``);

// Emit helper functions (copied verbatim from existing blocks.ts).
lines.push(`const norm = (s: string): string => s.toLowerCase().trim();`);
lines.push(``);
lines.push(`export function findBlock(alias: string): BlockEntry | undefined {`);
lines.push(`  const target = norm(alias);`);
lines.push(`  return REGISTRY.blocks.find((b) => b.aliases.some((a) => norm(a) === target));`);
lines.push(`}`);
lines.push(``);
lines.push(`const REDUNDANT_SUFFIXES = [" delay", " reverb", " comp", " compressor", " eq", " filter", " fuzz", " od", " overdrive"];`);
lines.push(`const REDUNDANT_PREFIXES = ["reverb ", "delay ", "comp "];`);
lines.push(``);
lines.push(`export function findInCatalog(alias: string): CatalogEntry | undefined {`);
lines.push(`  for (const k of indexKeysFor(alias)) {`);
lines.push(`    const hit = CATALOG_INDEX.get(k);`);
lines.push(`    if (hit) return hit;`);
lines.push(`  }`);
lines.push(`  const lowered = alias.toLowerCase().trim();`);
lines.push(`  for (const suffix of REDUNDANT_SUFFIXES) {`);
lines.push(`    if (lowered.endsWith(suffix) && lowered.length > suffix.length) {`);
lines.push(`      const stripped = lowered.slice(0, -suffix.length).trim();`);
lines.push(`      for (const k of indexKeysFor(stripped)) {`);
lines.push(`        const hit = CATALOG_INDEX.get(k);`);
lines.push(`        if (hit) return hit;`);
lines.push(`      }`);
lines.push(`    }`);
lines.push(`  }`);
lines.push(`  for (const prefix of REDUNDANT_PREFIXES) {`);
lines.push(`    if (lowered.startsWith(prefix) && lowered.length > prefix.length) {`);
lines.push(`      const stripped = lowered.slice(prefix.length).trim();`);
lines.push(`      for (const k of indexKeysFor(stripped)) {`);
lines.push(`        const hit = CATALOG_INDEX.get(k);`);
lines.push(`        if (hit) return hit;`);
lines.push(`      }`);
lines.push(`    }`);
lines.push(`  }`);
lines.push(`  return undefined;`);
lines.push(`}`);
lines.push(``);
lines.push(`export function findMissing(alias: string): MissingBlockHint | undefined {`);
lines.push(`  const cat = findInCatalog(alias);`);
lines.push(`  if (!cat) return undefined;`);
lines.push(`  return { aliases: [cat.name], expectedParams: [], basedOn: cat.basedOn, manualPage: cat.page, category: cat.category };`);
lines.push(`}`);
lines.push(``);
lines.push(`export function findParam(block: BlockEntry, paramName: string): ParamMapping | undefined {`);
lines.push(`  const target = norm(paramName);`);
lines.push(`  for (const [name, mapping] of Object.entries(block.params)) {`);
lines.push(`    if (norm(name) === target) return mapping;`);
lines.push(`  }`);
lines.push(`  return undefined;`);
lines.push(`}`);
lines.push(``);

if (todos.length > 0) {
  lines.push(`// === Unmatched models (best-guess names) ===`);
  for (const t of todos) lines.push(t);
}

function quoteIfNeeded(name: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return name;
  return JSON.stringify(name);
}

const outPath = join(ROOT, "src/registry/blocks.generated.ts");
writeFileSync(outPath, lines.join("\n"));

console.log(`Generated ${generated.length} block entries → ${outPath}`);
console.log(`Catalog matched: ${generated.filter((g) => g.catalog).length}/${generated.length}`);
if (todos.length > 0) {
  console.log(`Unmatched (will need hand-tuning):`);
  for (const t of todos) console.log(t);
}
