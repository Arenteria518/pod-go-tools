#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { join, basename } from "node:path";
import { parsePatchesFile } from "./parser/markdown.ts";
import { generate, summarizeRegistry } from "./generate/pgp.ts";
import { extract, summarize } from "./registry/extract.ts";
import { writeSeed } from "./registry/seed.ts";
import { findBlock, findInCatalog } from "./registry/blocks.ts";

interface ParsedArgs {
  command: string;
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const command = argv[0] ?? "help";
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags[a.slice(2)] = next;
          i++;
        } else {
          flags[a.slice(2)] = true;
        }
      }
    } else {
      positional.push(a);
    }
  }
  return { command, positional, flags };
}

function safeFilename(name: string): string {
  return name
    .replace(/[/\\:*?"<>|]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function cmdConvert(args: ParsedArgs): number {
  const file = args.positional[0];
  if (!file) {
    console.error("usage: pod-go convert <patches.md> [--patch <name>] [--out <dir>]");
    return 1;
  }
  const outDir = (args.flags.out as string | undefined) ?? "out";
  const onlyPatch = args.flags.patch as string | undefined;
  mkdirSync(outDir, { recursive: true });

  const set = parsePatchesFile(file);
  console.log(`Parsed: ${set.title ?? "(no title)"}`);
  console.log(`Patches: ${set.patches.length}`);
  console.log();

  let totalOk = 0;
  let totalSkipped = 0;
  for (const p of set.patches) {
    if (onlyPatch && !p.name.toLowerCase().includes(onlyPatch.toLowerCase())) {
      continue;
    }
    const result = generate(p);
    const filename = `${p.number ? `${String(p.number).padStart(2, "0")}-` : ""}${safeFilename(p.name)}.pgp`;
    const outPath = join(outDir, filename);
    writeFileSync(outPath, JSON.stringify(result.preset));
    console.log(`✓ ${outPath}`);
    if (p.artist) console.log(`    ${p.name} — ${p.artist}`);
    for (const w of result.warnings) {
      const tag = w.level === "warn" ? "⚠ " : "  ";
      console.log(`    ${tag}${w.message}`);
    }
    console.log();
    totalOk++;
    totalSkipped += result.warnings.filter((w) => w.level === "warn" && w.blockAlias).length;
  }

  console.log(`Wrote ${totalOk} preset(s) to ${outDir}/`);
  if (totalSkipped > 0) {
    console.log(`${totalSkipped} block(s) skipped — see warnings above.`);
    console.log("Next: export presets containing those blocks from POD Go Edit, then run `pod-go extract <file> --update-registry`.");
  }
  return 0;
}

function cmdExtract(args: ParsedArgs): number {
  const target = args.positional[0];
  if (!target) {
    console.error("usage: pod-go extract <file-or-dir> [--update-registry]");
    return 1;
  }
  const report = extract(target);
  console.log(summarize(report));
  if (args.flags["update-registry"]) {
    const seedPath = join("src", "registry", "seed.json");
    writeSeed(report, seedPath);
    console.log(`\nUpdated ${seedPath} with ${report.models.size} models.`);
    console.log("Note: friendly-name aliases and parameter scaling rules are still hand-edited in src/registry/blocks.ts.");
  }
  return 0;
}

function cmdValidate(args: ParsedArgs): number {
  const file = args.positional[0];
  if (!file) {
    console.error("usage: pod-go validate <patches.md>");
    return 1;
  }
  const set = parsePatchesFile(file);
  console.log(`Title: ${set.title ?? "(no title)"}`);
  console.log(`Patches: ${set.patches.length}`);
  console.log();

  const fullyWired = new Map<string, number>();
  const inCatalog = new Map<string, { count: number; basedOn: string; page: number; category: string }>();
  const unknown = new Map<string, number>();

  const bump = <T>(m: Map<string, T>, key: string, init: T, mut: (v: T) => T): void => {
    m.set(key, mut(m.get(key) ?? init));
  };

  for (const p of set.patches) {
    for (const b of p.blocks) {
      if (findBlock(b.alias)) {
        bump(fullyWired, b.alias, 0, (n) => n + 1);
      } else {
        const cat = findInCatalog(b.alias);
        if (cat) {
          bump(
            inCatalog,
            b.alias,
            { count: 0, basedOn: cat.basedOn, page: cat.page, category: cat.category },
            (v) => ({ ...v, count: v.count + 1 }),
          );
        } else {
          bump(unknown, b.alias, 0, (n) => n + 1);
        }
      }
    }
  }

  console.log(`✓ Fully wired (${fullyWired.size}) — can generate now:`);
  for (const [alias, count] of [...fullyWired.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ✓ ${alias} (used in ${count} patch${count === 1 ? "" : "es"})`);
  }
  console.log();
  console.log(`◯ In manual, needs sample export (${inCatalog.size}):`);
  for (const [alias, v] of [...inCatalog.entries()].sort((a, b) => b[1].count - a[1].count)) {
    console.log(`  ◯ ${alias} [${v.category}, based on ${v.basedOn}, manual p.${v.page}] — used in ${v.count} patch${v.count === 1 ? "" : "es"}`);
  }
  console.log();
  if (unknown.size > 0) {
    console.log(`⚠ Not in manual catalog (${unknown.size}) — possible typo:`);
    for (const [alias, count] of [...unknown.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  ⚠ ${alias} (used in ${count} patch${count === 1 ? "" : "es"})`);
    }
  }
  return 0;
}

function cmdRegistry(): number {
  console.log(summarizeRegistry());
  return 0;
}

function help(): number {
  console.log(`pod-go — convert markdown patch docs into POD Go .pgp files

USAGE
  pod-go convert <patches.md> [--patch <name>] [--out <dir>]
      Generate one .pgp file per patch.

  pod-go extract <file-or-dir> [--update-registry]
      Inspect .pgp file(s); print discovered model IDs and parameter shapes.
      With --update-registry, refresh src/registry/seed.json from the input.

  pod-go validate <patches.md>
      Parse the markdown and report which blocks are recognized vs. need
      a sample export from POD Go Edit.

  pod-go registry
      Print known and known-but-unsampled block aliases.
`);
  return 0;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  let code = 0;
  switch (args.command) {
    case "convert":
      code = cmdConvert(args);
      break;
    case "extract":
      code = cmdExtract(args);
      break;
    case "validate":
      code = cmdValidate(args);
      break;
    case "registry":
      code = cmdRegistry();
      break;
    case "help":
    case "--help":
    case "-h":
    default:
      code = help();
      break;
  }
  process.exit(code);
}

main();
