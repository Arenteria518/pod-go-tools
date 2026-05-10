import { z } from "zod";

const RawValue = z.union([z.string(), z.number(), z.boolean()]);
export type RawValue = z.infer<typeof RawValue>;

export const BlockSettings = z.object({
  alias: z.string(),
  rawHeader: z.string(),
  role: z.string().optional(),
  note: z.string().optional(),
  params: z.record(z.string(), RawValue),
});
export type BlockSettings = z.infer<typeof BlockSettings>;

export const SnapshotOverride = z.object({
  index: z.number().int().min(0).max(3),
  name: z.string(),
  description: z.string().optional(),
  blocksOn: z.array(z.string()).optional(),
  blocksOff: z.array(z.string()).optional(),
  paramOverrides: z.array(z.object({
    blockAlias: z.string(),
    paramName: z.string(),
    value: RawValue,
  })).optional(),
});
export type SnapshotOverride = z.infer<typeof SnapshotOverride>;

export const FootswitchAssignment = z.object({
  fsIndex: z.number().int().min(1).max(4),
  blockAlias: z.string(),
  label: z.string().optional(),
});
export type FootswitchAssignment = z.infer<typeof FootswitchAssignment>;

export const PatchSpec = z.object({
  number: z.number().int().optional(),
  name: z.string(),
  artist: z.string().optional(),
  vibe: z.string().optional(),
  pickup: z.string().optional(),
  ampModel: z.string().optional(),
  blocks: z.array(BlockSettings),
  snapshots: z.array(SnapshotOverride),
  footswitches: z.array(FootswitchAssignment),
  notes: z.array(z.string()),
  sourceLine: z.number().int(),
});
export type PatchSpec = z.infer<typeof PatchSpec>;

export const PatchSet = z.object({
  title: z.string().optional(),
  patches: z.array(PatchSpec),
});
export type PatchSet = z.infer<typeof PatchSet>;
