export type ScalingKind =
  | { kind: "zeroToTen"; max?: number }
  | { kind: "percent" }
  | { kind: "hz" }
  | { kind: "khz" }
  | { kind: "ms" }
  | { kind: "msToSeconds" }
  | { kind: "seconds" }
  | { kind: "db" }
  | { kind: "bool" }
  | { kind: "enum"; map: Record<string, number | boolean | string> }
  | { kind: "passthrough" };

export interface ParamMapping {
  jsonKey: string;
  scaling: ScalingKind;
}

export interface BlockEntry {
  aliases: string[];
  modelId: string;
  type: number;
  metaDefaults?: Record<string, number | string | boolean>;
  paramDefaults?: Record<string, number | string | boolean>;
  params: Record<string, ParamMapping>;
}

export interface MissingBlockHint {
  aliases: string[];
  expectedParams: string[];
  note?: string;
  basedOn?: string;
  category?: string;
  manualPage?: number;
}

export interface CatalogEntry {
  name: string;
  basedOn: string;
  page: number;
  category: string;
}

export interface Registry {
  blocks: BlockEntry[];
  missing: MissingBlockHint[];
}
