import { z } from "zod";

const ParamValue = z.union([z.number(), z.string(), z.boolean()]);

const BlockBase = z.object({
  "@enabled": z.boolean().optional(),
  "@position": z.number(),
  "@model": z.string().optional(),
  "@type": z.number().optional(),
  "@no_snapshot_bypass": z.boolean().optional(),
  "@trails": z.boolean().optional(),
  "@mic": z.number().optional(),
  "@bypassvolume": z.number().optional(),
}).passthrough();

export type Block = z.infer<typeof BlockBase>;

const InputBlock = z.object({
  "@input": z.number(),
  "@model": z.literal("P34_AppDSPFlowInput"),
  noiseGate: z.boolean(),
  threshold: z.number(),
  decay: z.number(),
}).passthrough();

const OutputBlock = z.object({
  "@output": z.number(),
  "@model": z.literal("P34_AppDSPFlowOutput"),
  pan: z.number(),
  gain: z.number(),
}).passthrough();

const Dsp = z.object({
  input: InputBlock.optional(),
  output: OutputBlock.optional(),
}).catchall(BlockBase);

const NumOrBool = z.union([z.number(), z.boolean()]);

const ControllerBinding = z.object({
  "@controller": z.number(),
  "@max": NumOrBool,
  "@min": NumOrBool,
});

const ControllerSection = z.object({
  dsp0: z.record(z.string(), z.record(z.string(), ControllerBinding)),
}).partial();

const SnapshotControllerValue = z.object({
  "@value": NumOrBool,
  "@fs_enabled": z.boolean(),
});

const Snapshot = z.object({
  "@tempo": z.number(),
  "@valid": z.boolean(),
  "@pedalstate": z.number(),
  "@name": z.string(),
  "@ledcolor": z.number(),
  blocks: z.object({
    dsp0: z.record(z.string(), z.boolean()),
  }),
  controllers: z.object({
    dsp0: z.record(z.string(), z.record(z.string(), SnapshotControllerValue)),
  }).partial(),
}).passthrough();

const FootswitchAssignment = z.object({
  "@fs_ledcolor": z.number(),
  "@fs_label": z.string(),
  "@fs_momentary": z.boolean(),
  "@fs_primary": z.boolean().optional(),
  "@fs_index": z.number(),
  "@fs_enabled": z.boolean(),
});

const Footswitch = z.object({
  dsp0: z.record(z.string(), FootswitchAssignment),
}).partial();

const Global = z.object({
  "@pedalstate": z.number(),
  "@model": z.literal("@global_params"),
  "@tempo": z.number(),
  "@cursor_group": z.string(),
  "@current_snapshot": z.number(),
});

const Tone = z.object({
  controller: ControllerSection.optional(),
  dsp0: Dsp,
  dsp1: z.record(z.string(), z.unknown()).optional(),
  global: Global,
  footswitch: Footswitch.optional(),
  snapshot0: Snapshot,
  snapshot1: Snapshot,
  snapshot2: Snapshot,
  snapshot3: Snapshot,
}).passthrough();

const Meta = z.object({
  song: z.string().optional(),
  author: z.string().optional(),
  application: z.string(),
  build_sha: z.string().optional(),
  modifieddate: z.number().optional(),
  appversion: z.number(),
  name: z.string(),
  tnid: z.number().optional(),
  band: z.string().optional(),
}).passthrough();

const Data = z.object({
  meta: Meta,
  device_version: z.number(),
  tone: Tone,
  device: z.number(),
});

export const L6Preset = z.object({
  version: z.number(),
  meta: z.object({
    original: z.number(),
    premium: z.number(),
    pbn: z.number(),
  }).passthrough(),
  schema: z.literal("L6Preset"),
  data: Data,
});

export type L6Preset = z.infer<typeof L6Preset>;
export type ParamValue = z.infer<typeof ParamValue>;
