# pod-go-tools

Convert markdown patch docs into Line 6 POD Go `.pgp` preset files.

POD Go Edit has no CLI, but `.pgp` files turn out to be plain JSON
(`schema: "L6Preset"`). This tool parses a markdown setlist (the format you
already use with Claude) and emits one `.pgp` per patch. Drag the files into
POD Go Edit and save to a device slot — the drag is the only manual step.

> **Full walkthrough:** [docs/how-to-use.md](docs/how-to-use.md) covers the
> markdown format, the convert/extract/validate workflow, and how to wire up
> new blocks step-by-step.
>
> **Authoring with an AI:** [docs/ai-authoring-guide.md](docs/ai-authoring-guide.md)
> is the prompt-ready spec for asking Claude (or any model) to draft
> patches. Paste it into the conversation and let the AI work from a
> fixed, parser-friendly format.
>
> **Architecture & stack:** [docs/architecture.md](docs/architecture.md)
> explains how the project is put together and calls out the TypeScript /
> Node patterns worth learning from it (zod, discriminated unions, tsx,
> strict TS settings, layered registries, warnings-as-data).

## Install

```sh
pnpm install
```

## Workflow

```sh
# 1. See what blocks the markdown uses and which still need a sample.
pnpm pod-go validate ~/Downloads/Setlist_Patches_PodGo_Default.md

# 2. Generate one .pgp per patch.
pnpm pod-go convert ~/Downloads/Setlist_Patches_PodGo_Default.md --out out

# 3. Single patch only (case-insensitive substring).
pnpm pod-go convert <patches.md> --patch "lonely boy"

# 4. Inspect a .pgp file (or directory of them).
pnpm pod-go extract ~/Downloads
```

Each generated `.pgp` validates against the L6Preset schema before being
written. Drag the file into POD Go Edit; it loads as a normal preset.

## What `validate` tells you

`validate` sorts every block in your patches markdown into three buckets:

- **✓ Fully wired** — block model + parameters are in the registry; conversion
  produces a working `.pgp`.
- **◯ In manual, needs sample export** — block name is confirmed against the
  POD Go 2.50 Owner's Manual (`src/registry/manual-catalog.json`); we know
  what it is and what it's based on, but we don't yet have the internal
  model ID. Solved by exporting one preset containing the block.
- **⚠ Not in manual catalog** — almost certainly a typo. Compare against
  the manual or `pnpm pod-go registry`.

## Adding a new block to the registry

The registry only knows blocks that have appeared in a real `.pgp` export.
Anything else falls into "needs sample export" but is still recognized via
the manual catalog (the friendly-name list in
`src/registry/manual-catalog.json`).

To add a block:

1. **Open POD Go Edit** and create a temporary preset. Drop in the block
   you want to add — Kinky Comp, Teemah!, whatever. Tweak any param so the
   block isn't all defaults.
2. **Export** the preset (`File → Export Preset…`). Save it anywhere; e.g.
   `~/Downloads/teemah-template.pgp`.
3. **Refresh the seed** — pulls the new model ID and default param values
   into `src/registry/seed.json`:

   ```sh
   pnpm pod-go extract ~/Downloads/teemah-template.pgp --update-registry
   ```

4. **Wire up the friendly name and scaling** in
   [`src/registry/blocks.ts`](src/registry/blocks.ts). Move the block from
   the `missing` list into a new `BlockEntry`. For each param, pick a
   scaling kind from [`src/util/scale.ts`](src/util/scale.ts):

   | Markdown reads like… | `scaling` to use |
   | -------------------- | ---------------- |
   | `7` (out of 10)      | `{ kind: "zeroToTen" }` |
   | `25%`                | `{ kind: "percent" }` |
   | `200Hz`              | `{ kind: "hz" }` |
   | `6.6kHz`             | `{ kind: "khz" }` |
   | `130ms` (delay time) | `{ kind: "msToSeconds" }` |
   | `1.8s` (reverb decay)| `{ kind: "seconds" }` |
   | `-30dB`              | `{ kind: "db" }` |
   | `On` / `Off`         | `{ kind: "bool" }` |
   | `Center` / `High`    | `{ kind: "enum", map: { ... } }` |

5. **Re-run** `pnpm pod-go convert …`. The block now resolves; `validate`
   moves it from the unknown list to recognized.

## Tests

```sh
pnpm test
pnpm typecheck
```

## Out of scope

- Auto-import into POD Go Edit (no public hook — drag-and-drop is the path).
- MIDI CC live tweaking (use `sendmidi` separately if needed).
- HTML diagrams (deprecated; markdown is the source of truth now).
- `.pgb` setlist bundles (single presets first).

## Layout

```
src/
  cli.ts              # convert / extract / validate / registry
  schema/
    pgp.ts            # L6Preset zod schema (validates every .pgp we touch)
    patch.ts          # PatchSpec — output of the markdown parser
  parser/
    markdown.ts       # patches.md → PatchSpec[]
  registry/
    types.ts          # BlockEntry, ParamMapping, ScalingKind
    blocks.ts         # hand-curated friendly-name map
    seed.json         # auto-generated model defaults from samples
    seed.ts           # extractor → seed.json writer
    extract.ts        # .pgp → ExtractReport
  generate/
    pgp.ts            # PatchSpec → L6Preset
  util/
    scale.ts          # value scaling (0-10 → 0-1, %, Hz, ms, etc.)
fixtures/samples/     # real .pgp exports used to seed the registry
tests/                # vitest specs (schema, parser, scale, generate)
```
