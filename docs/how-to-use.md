# How to Use pod-go-tools

This is the practical, end-to-end guide for getting tones out of a markdown
patches doc and onto your POD Go device.

## What this tool actually does

You write guitar tones in a markdown file (typically with Claude). This tool
parses that markdown and emits one `.pgp` preset file per patch. POD Go
Edit reads `.pgp` files — drag a generated file into the app, save it to a
device slot, and the tone is on your pedal.

The drag-into-POD-Go-Edit step is the only manual part. POD Go Edit has no
CLI or scripting hooks, so we generate the file format directly (which is
plain JSON under the hood) and let the official app do the device sync.

```
patches.md  →  [pod-go convert]  →  .pgp files  →  drag into POD Go Edit  →  Save to Device
```

## One-time setup

```sh
cd ~/Dev/pod-go-tools
pnpm install
```

Verify it works:

```sh
pnpm test
pnpm pod-go --help
```

Both should run cleanly with no errors.

## The everyday workflow

You'll repeat this loop every time you finish a tone in your patches markdown:

```sh
# 1. (Optional but recommended) See what's recognized vs needs a sample.
pnpm pod-go validate ~/Downloads/Setlist_Patches_PodGo_Default.md

# 2. Generate .pgp files for all patches.
pnpm pod-go convert ~/Downloads/Setlist_Patches_PodGo_Default.md --out out

# 3. Or just one patch (case-insensitive substring match against the song name):
pnpm pod-go convert <patches.md> --patch "lonely boy" --out out
```

Generated files land in `out/` named like `01-lonely-boy.pgp`,
`02-doin-time.pgp`, etc.

Then in POD Go Edit:
1. Open POD Go Edit and connect your device via USB.
2. Open Finder, find the generated `.pgp` file.
3. Drag it into the POD Go Edit preset list (or use **File → Import Preset**).
4. Click **Save to Device** to write it to a preset slot.

## Writing patches in markdown

The parser walks your patches doc looking for a stable structure. Each
patch starts with a level-2 heading and has a few labeled sections.

### Required structure

```markdown
## 1. SONG NAME — Artist Name

**Vibe:** brief description of the tone goal
**Pickup:** which guitar pickup position
**Amp Model:** **Block Name** — friendly description

**Block Settings:**

| Amp — Brit 2204    |     |
|--------------------|-----|
| Drive              | 6.5 |
| Bass               | 5   |
| Mid                | 7   |

| Compulsive Drive (FX1) — fuzz boost |     |
|-------------------------------------|-----|
| Gain                                | 5.5 |
| Tone                                | 5.5 |

**Snapshots:**
- SS1: Verse rhythm — Compulsive Drive OFF
- SS4: Lead boost — Compulsive Drive ON
```

### What the parser looks for

- **Patch heading** — `## <number>. <NAME> — <Artist>`. Number and artist
  are optional but recommended. The em-dash separates name from artist.
- **Bold-label fields** — `**Vibe:**`, `**Pickup:**`, `**Amp Model:**`,
  `**Snapshots:**`, `**Stomp assignments:**`/`**Footswitches:**`.
- **Block tables** — one Markdown table per block. The header row is the
  block name, optionally with a category prefix and role hint.
- **Snapshot/footswitch bullet lists** — bullets starting with `SS1`,
  `SS2`, … or `FS1`, `FS2`, … followed by `:` or `—`.

### Block table header conventions

The parser is lenient about how you write block table headers. All of these
work:

| Header                                          | Resolved alias        |
| ----------------------------------------------- | --------------------- |
| `Compulsive Drive`                              | `Compulsive Drive`    |
| `Compulsive Drive (FX1)`                        | `Compulsive Drive`    |
| `Compulsive Drive (FX1) — fuzz boost`           | `Compulsive Drive`    |
| `Amp — Brit 2204`                               | `Brit 2204`           |
| `Pitch — Simple Pitch (FX2) — for octave riff`  | `Simple Pitch`        |
| `Glitz Reverb`                                  | `Glitz` (catalog hit) |
| `Reverb Room`                                   | `Room` (catalog hit)  |

The parser strips parenthesized role hints and treats common category
prefixes (`Amp`, `Pitch`, `Comp`, `Drive`, `Reverb`, etc.) specially when
they appear before an em-dash.

### Parameter values

Tables are two columns: parameter name on the left, value on the right.
Values can be written in any of these styles — the scaling layer normalizes
them:

| Markdown value | Becomes               | When to use            |
| -------------- | --------------------- | ---------------------- |
| `7`            | `0.7` (zeroToTen)     | Default for knob params|
| `25%`          | `0.25` (percent)      | Mix, depth, intensity  |
| `200Hz`        | `200` (raw)           | Low Cut, High Cut      |
| `6.6kHz`       | `6600` (raw)          | High Cut on shelf      |
| `130ms`        | `0.13` (msToSeconds)  | Delay Time             |
| `1.8s`         | `1.8` (raw)           | Reverb Decay           |
| `-30dB`        | `-30` (raw)           | Noise gate threshold   |
| `On` / `Off`   | `true` / `false`      | Trails, toggles        |
| `default`      | (skipped)             | Use registry default   |

Range values like `2.5–3` use the lower bound. The exact scaling per
parameter is defined in `src/registry/blocks.ts` — see "Wiring up a new
block" below.

### Snapshots

Snapshots are listed under `**Snapshots:**` as bullets. The number `1`-`4`
maps to POD Go's snapshot index `0`-`3`.

```markdown
**Snapshots:**
- SS1: Verse — Compulsive Drive OFF, Pitch OFF
- SS4: Lead — Compulsive Drive ON, Pitch ON
```

The parser pulls "BLOCK ON" / "BLOCK OFF" pairs out of each line and
applies them as overrides on top of the universal architecture defaults
(SS1 = Pod Go modeling, SS2 = Orange clean preamp, SS3 = Orange dirty
preamp, SS4 = lead boost). If you don't list a snapshot, it inherits the
default for that index.

### Footswitches

```markdown
**Stomp assignments:**
- FS1: Compulsive Drive
- FS2: Simple Pitch — toggle for the riff
- FS3: (open)
```

Each FS line maps a footswitch index (1-4) to a block alias. `(open)`
leaves the switch unassigned.

## Validating before you convert

`pnpm pod-go validate <patches.md>` reads the markdown but doesn't write any
files. It splits every block reference in your patches into three buckets:

- **Fully wired** (`✓`) — block is in `src/registry/blocks.ts` with full
  parameter mappings. Conversion produces a working `.pgp`.
- **In manual catalog, needs sample** (`◯`) — the block name matches a
  POD Go model in `src/registry/manual-catalog.json`. We know what it is
  (category, "based on" pedal, manual page) but need to extract its
  internal model ID and parameter shape from a real export.
- **Not in catalog** (`⚠`) — the name doesn't match any POD Go model.
  Almost always a typo. Compare against the manual or run
  `pnpm pod-go registry`.

Read the validate output before converting — it tells you exactly what to
expect and what would still be missing from the generated files.

## Wiring up a new block (the most common follow-up task)

When `validate` shows a block as `◯ In manual, needs sample export`,
generation skips it with a warning. To make it generate properly, you do
this once per block:

### Step 1: Export the block from POD Go Edit

1. Open POD Go Edit.
2. Create a temporary preset (or use any existing slot).
3. Drop in the block you want to add — `Kinky Comp`, `Teemah!`, whatever
   `validate` flagged.
4. Tweak any parameter so the block isn't all defaults (helps you see real
   values in the JSON).
5. **File → Export Preset…**, save it anywhere; e.g.
   `~/Downloads/teemah-template.pgp`.

### Step 2: Refresh the seed

```sh
pnpm pod-go extract ~/Downloads/teemah-template.pgp --update-registry
```

This reads the `.pgp`, pulls out every block model it contains
(`@model` strings, `@type` integers, default param values), and writes
them into `src/registry/seed.json`.

`extract` without `--update-registry` just prints what it found — useful
to inspect a file without modifying the project.

### Step 3: Wire up the friendly name and parameter scaling

Open [src/registry/blocks.ts](../src/registry/blocks.ts).

Add a new `BlockEntry`. Use the existing `FX_LOOP` and `CAB_GREENBACK`
entries as templates. The pattern:

```ts
const TEEMAH: BlockEntry = (() => {
  const d = defaultsFor("HD2_DistTeemahMono");  // model ID from the seed
  return {
    aliases: ["Teemah!", "Teemah"],
    modelId: "HD2_DistTeemahMono",
    type: 0,                              // distortion = 0
    metaDefaults: { ...d.metaDefaults },
    paramDefaults: d.paramDefaults,
    params: {
      "Drive":  { jsonKey: "Drive",  scaling: { kind: "zeroToTen" } },
      "Bass":   { jsonKey: "Bass",   scaling: { kind: "zeroToTen" } },
      "Treble": { jsonKey: "Treble", scaling: { kind: "zeroToTen" } },
      "Level":  { jsonKey: "Level",  scaling: { kind: "zeroToTen" } },
    },
  };
})();
```

Then add it to `REGISTRY.blocks` and **remove** the corresponding entry
from `REGISTRY.missing`.

### Step 4: Pick the right scaling for each parameter

The scaling kind depends on what the parameter is *meant* to be. Look at
the markdown values you write for that block, and pick from this table:

| Parameter looks like… | `scaling`                     |
| --------------------- | ----------------------------- |
| `7` (out of 10)       | `{ kind: "zeroToTen" }`       |
| `25%`                 | `{ kind: "percent" }`         |
| `200Hz`               | `{ kind: "hz" }`              |
| `6.6kHz`              | `{ kind: "khz" }`             |
| `130ms` (delay time)  | `{ kind: "msToSeconds" }`     |
| `1.8s` (reverb decay) | `{ kind: "seconds" }`         |
| `-30dB`               | `{ kind: "db" }`              |
| `On` / `Off`          | `{ kind: "bool" }`            |
| `Center`, `High`, etc.| `{ kind: "enum", map: { ... } }` |

If you're unsure, look at the *value* in the seed JSON. If it's between 0
and 1, the parameter is normalized — use `zeroToTen` for params written as
0–10 in markdown, or `percent` for ones written as 0–100%. If it's a
larger number (e.g. `80`, `5000`), it's likely raw Hz or ms.

### Step 5: Regenerate

```sh
pnpm pod-go convert <patches.md> --out out
pnpm pod-go validate <patches.md>
```

The block moves from `◯` to `✓`. Every patch that uses it now generates a
proper `.pgp` instead of leaving an empty slot.

## Inspecting an existing .pgp file

```sh
pnpm pod-go extract ~/Downloads/SomePreset.pgp
```

Prints every block model in the file, its `@type`, and its parameter list.
Useful to:
- See what model IDs a community-shared preset uses.
- Diff against your registry to find new models.
- Confirm parameter spelling against what the device actually writes.

For a directory:

```sh
pnpm pod-go extract ~/Downloads
```

Aggregates across every `.pgp` it finds.

## Troubleshooting

**"Schema validation failed" when running tests** —
The L6Preset schema is strict on shape. If you're working with a `.pgp`
from a much older or newer firmware, it may have new keys we haven't
modeled. Look at the failing field path in the error and either add it to
[src/schema/pgp.ts](../src/schema/pgp.ts) or use `.passthrough()` on the
relevant section.

**`Unknown block "X" [not in manual catalog — possible typo]`** —
The name doesn't match anything in the POD Go 2.50 manual. Either:
1. You typo'd a model name (compare against `pnpm pod-go registry`).
2. The block is from a firmware newer than 2.50 — update
   `src/registry/manual-catalog.json` from the current manual.

**Generated `.pgp` won't import into POD Go Edit** —
The most likely culprits:
1. `appversion` / `device_version` mismatch with your firmware. The
   generator copies these from the most recent file in
   `fixtures/samples/`. To refresh: copy a current export from POD Go
   Edit into `fixtures/samples/` and run
   `pnpm pod-go extract fixtures/samples --update-registry`.
2. A model ID in your registry no longer exists. POD Go renames models
   between major firmware versions (e.g. v2.00 added new cab models).
   Re-export the affected block and re-extract.

**Parser misses a patch** —
Check the heading. The parser only treats `## <number>. <name>` as a
patch boundary. Headings like `## Some Section` are skipped.

**Snapshot toggles aren't applied** —
The "BLOCK ON / BLOCK OFF" extraction is regex-based. Make sure each
state pair is uppercase ON/OFF and the block name comes immediately
before. `- SS4: Compulsive Drive ON` works; `- SS4: turn on the comp`
doesn't.

## When to grow which file

| You want to…                                    | Edit                          |
| ----------------------------------------------- | ----------------------------- |
| Add a new model the device supports             | `src/registry/manual-catalog.json` |
| Wire up a block's friendly name + param scaling | `src/registry/blocks.ts`      |
| Refresh model defaults from real exports        | (none — run `extract --update-registry`) |
| Tighten the L6Preset schema                     | `src/schema/pgp.ts`           |
| Change how the markdown is parsed               | `src/parser/markdown.ts`      |
| Change how blocks get assigned to slots         | `src/generate/pgp.ts`         |
| Add a new scaling kind                          | `src/util/scale.ts` and `src/registry/types.ts` |

## Useful CLI patterns

```sh
# Convert one patch by partial name match.
pnpm pod-go convert <md> --patch "lonely"

# Convert all patches into a custom directory.
pnpm pod-go convert <md> --out ~/Desktop/setlist-presets

# See every block known to the registry (wired + missing).
pnpm pod-go registry

# Run tests in watch mode while wiring up new blocks.
pnpm test:watch

# Strict TypeScript check before committing.
pnpm typecheck
```
