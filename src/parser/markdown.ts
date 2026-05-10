import { readFileSync } from "node:fs";
import type {
  BlockSettings,
  PatchSet,
  PatchSpec,
  RawValue,
  SnapshotOverride,
  FootswitchAssignment,
} from "../schema/patch.ts";

export class ParseError extends Error {
  constructor(message: string, public line: number) {
    super(`${message} (line ${line})`);
    this.name = "ParseError";
  }
}

interface Cursor {
  lines: string[];
  i: number;
}

function peek(c: Cursor): string | undefined {
  return c.lines[c.i];
}

function take(c: Cursor): string | undefined {
  const line = c.lines[c.i];
  c.i++;
  return line;
}

function skipBlank(c: Cursor): void {
  while (c.i < c.lines.length && c.lines[c.i]!.trim() === "") c.i++;
}

const PATCH_HEADING_RE = /^##\s+(?:(\d+)\.\s+)?(.+?)$/;

function splitNameArtist(headingTitle: string): { name: string; artist?: string } {
  const m = headingTitle.match(/^(.+?)\s+[—\-]\s+(.+)$/);
  if (!m) return { name: headingTitle.trim() };
  return { name: m[1]!.trim(), artist: m[2]!.trim() };
}

function isTableSeparator(line: string): boolean {
  return /^\|[\s\-:|]+\|\s*$/.test(line);
}

function isTableHeader(line: string): boolean {
  return /^\|.+\|.*\|\s*$/.test(line) && !isTableSeparator(line);
}

function tableCells(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.startsWith("|") ? trimmed.slice(1) : trimmed;
  const cleaned = inner.endsWith("|") ? inner.slice(0, -1) : inner;
  return cleaned.split("|").map((c) => c.trim());
}

const ROLE_RE = /\(([^)]+)\)/g;
const CATEGORY_PREFIX_WORDS = new Set([
  "amp",
  "pitch",
  "comp",
  "compressor",
  "drive",
  "od",
  "overdrive",
  "delay",
  "mod",
  "modulation",
  "eq",
  "reverb",
  "filter",
  "fuzz",
  "boost",
]);

interface ParsedBlockHeader {
  alias: string;
  role?: string;
  note?: string;
  rawHeader: string;
}

export function parseBlockHeader(rawHeader: string): ParsedBlockHeader {
  const original = rawHeader;
  let working = rawHeader;
  const roles: string[] = [];
  working = working.replace(ROLE_RE, (_m, content: string) => {
    roles.push(content.trim());
    return "";
  });
  working = working.replace(/\s+/g, " ").trim();

  const dashSplit = working.split(/\s+[—\-]\s+/);
  let alias: string;
  let note: string | undefined;
  if (dashSplit.length >= 2) {
    const firstWord = dashSplit[0]!.trim();
    const isBareCategory = CATEGORY_PREFIX_WORDS.has(firstWord.toLowerCase());
    if (isBareCategory) {
      alias = dashSplit[1]!.trim();
      note = dashSplit.slice(2).join(" — ").trim() || undefined;
    } else {
      alias = firstWord;
      note = dashSplit.slice(1).join(" — ").trim() || undefined;
    }
  } else {
    alias = working;
  }
  return {
    alias,
    role: roles.length > 0 ? roles.join("; ") : undefined,
    note,
    rawHeader: original,
  };
}

function parseRawValue(s: string): RawValue {
  const trimmed = s.trim();
  if (trimmed === "") return "";
  const lower = trimmed.toLowerCase();
  if (lower === "true" || lower === "on") return true;
  if (lower === "false" || lower === "off") return false;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function parseBlockTable(c: Cursor): BlockSettings | null {
  const headerLine = peek(c);
  if (!headerLine || !isTableHeader(headerLine)) return null;
  const next = c.lines[c.i + 1];
  if (!next || !isTableSeparator(next)) return null;

  const cells = tableCells(headerLine);
  if (cells.length < 2) return null;
  const headerText = cells[0]!;

  const header = parseBlockHeader(headerText);
  c.i += 2;

  const params: Record<string, RawValue> = {};
  while (c.i < c.lines.length) {
    const line = c.lines[c.i]!;
    if (!isTableHeader(line)) break;
    const row = tableCells(line);
    if (row.length < 2) break;
    const [k, v] = [row[0]!, row[1]!];
    if (!k) {
      c.i++;
      continue;
    }
    params[k] = parseRawValue(v);
    c.i++;
  }

  return {
    alias: header.alias,
    rawHeader: header.rawHeader,
    role: header.role,
    note: header.note,
    params,
  };
}

const SNAPSHOT_LINE_RE = /^\s*-\s*\*?\*?(SS\d|Snapshot\s*\d|S\d)\*?\*?\s*[:\-]?\s*(.*)$/i;
const FS_LINE_RE = /^\s*-\s*\*?\*?(FS\s*\d)\*?\*?\s*[:\-]?\s*(.*)$/i;

function parseSnapshotLine(rawLine: string): SnapshotOverride | null {
  const m = rawLine.match(SNAPSHOT_LINE_RE);
  if (!m) return null;
  const tag = m[1]!.replace(/\s+/g, "").toUpperCase();
  const indexMatch = tag.match(/\d+/);
  if (!indexMatch) return null;
  const idx = Number(indexMatch[0]) - 1;
  if (idx < 0 || idx > 3) return null;
  const desc = m[2]!.trim();
  const dashSplit = desc.split(/\s+[—\-]\s+/);
  const name = dashSplit[0]!.trim() || `Snapshot ${idx + 1}`;
  const detail = dashSplit.slice(1).join(" — ").trim();

  const blocksOn: string[] = [];
  const blocksOff: string[] = [];
  const haystack = detail || desc;
  const onOffRe = /([A-Z][\w\s'!\-+]+?)\s+(ON|OFF)\b/gi;
  let mm: RegExpExecArray | null;
  while ((mm = onOffRe.exec(haystack)) !== null) {
    const block = mm[1]!.trim();
    const state = mm[2]!.toUpperCase();
    if (state === "ON") blocksOn.push(block);
    else blocksOff.push(block);
  }

  return {
    index: idx,
    name,
    description: detail || undefined,
    blocksOn: blocksOn.length > 0 ? blocksOn : undefined,
    blocksOff: blocksOff.length > 0 ? blocksOff : undefined,
  };
}

function parseFootswitchLine(rawLine: string): FootswitchAssignment | null {
  const m = rawLine.match(FS_LINE_RE);
  if (!m) return null;
  const tag = m[1]!.replace(/\s+/g, "").toUpperCase();
  const numMatch = tag.match(/\d+/);
  if (!numMatch) return null;
  const idx = Number(numMatch[0]);
  if (idx < 1 || idx > 4) return null;
  const desc = m[2]!.trim();
  if (!desc || desc.toLowerCase().includes("(open)")) {
    return { fsIndex: idx, blockAlias: "(open)" };
  }
  const dashSplit = desc.split(/\s+[—\-]\s+/);
  const block = dashSplit[0]!.trim();
  const label = dashSplit.slice(1).join(" — ").trim() || undefined;
  return { fsIndex: idx, blockAlias: block, label };
}

function parsePatch(c: Cursor): PatchSpec | null {
  const startLine = c.i + 1;
  const headingLine = take(c);
  if (!headingLine) return null;
  const m = headingLine.match(PATCH_HEADING_RE);
  if (!m) {
    throw new ParseError(`Expected patch heading, got: ${headingLine}`, startLine);
  }
  const number = m[1] ? Number(m[1]) : undefined;
  const headingTitle = m[2]!.replace(/[*_`]/g, "").trim();
  const { name, artist } = splitNameArtist(headingTitle);

  const patch: PatchSpec = {
    number,
    name,
    artist,
    blocks: [],
    snapshots: [],
    footswitches: [],
    notes: [],
    sourceLine: startLine,
  };

  while (c.i < c.lines.length) {
    skipBlank(c);
    const line = peek(c);
    if (line === undefined) break;
    if (line.startsWith("# ") || line.startsWith("## ") || /^---+\s*$/.test(line)) break;

    if (isTableHeader(line) && isTableSeparator(c.lines[c.i + 1] ?? "")) {
      const block = parseBlockTable(c);
      if (block) patch.blocks.push(block);
      continue;
    }

    const boldMeta = line.match(/^\s*\*\*([^:*]+?):\*\*\s*(.*)$/);
    if (boldMeta) {
      const key = boldMeta[1]!.toLowerCase().trim();
      const value = boldMeta[2]!.replace(/\*\*/g, "").trim();
      if (key === "vibe") patch.vibe = value;
      else if (key === "pickup") patch.pickup = value;
      else if (key === "amp model") patch.ampModel = value;
      else if (key === "snapshots") {
        c.i++;
        while (c.i < c.lines.length) {
          const nl = c.lines[c.i]!;
          if (nl.trim() === "") {
            c.i++;
            continue;
          }
          if (!nl.trim().startsWith("-")) break;
          const snap = parseSnapshotLine(nl);
          if (snap) patch.snapshots.push(snap);
          c.i++;
        }
        continue;
      } else if (key.includes("stomp") || key.includes("footswitch")) {
        c.i++;
        while (c.i < c.lines.length) {
          const nl = c.lines[c.i]!;
          if (nl.trim() === "") {
            c.i++;
            continue;
          }
          if (!nl.trim().startsWith("-")) break;
          const fs = parseFootswitchLine(nl);
          if (fs) patch.footswitches.push(fs);
          c.i++;
        }
        continue;
      } else if (key === "notes" || key === "note" || key === "playing tip") {
        if (value) patch.notes.push(value);
      }
      c.i++;
      continue;
    }

    if (line.startsWith(">")) {
      patch.notes.push(line.replace(/^>\s*/, "").replace(/\*\*/g, "").trim());
      c.i++;
      continue;
    }

    c.i++;
  }

  return patch;
}

export function parsePatchesMarkdown(source: string): PatchSet {
  const c: Cursor = { lines: source.split(/\r?\n/), i: 0 };
  let title: string | undefined;
  const patches: PatchSpec[] = [];

  while (c.i < c.lines.length) {
    const line = peek(c)!;
    if (line.startsWith("# ") && title === undefined) {
      title = line.replace(/^#\s+/, "").replace(/\*\*/g, "").replace(/[🎸🎵🔧]/g, "").trim();
      c.i++;
      continue;
    }
    if (line.startsWith("## ")) {
      const headingMatch = line.match(PATCH_HEADING_RE);
      if (headingMatch && /^\d+\.\s/.test(line.slice(3))) {
        const patch = parsePatch(c);
        if (patch) patches.push(patch);
        continue;
      }
    }
    c.i++;
  }

  return { title, patches };
}

export function parsePatchesFile(path: string): PatchSet {
  return parsePatchesMarkdown(readFileSync(path, "utf8"));
}
