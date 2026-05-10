# Architecture & Stack Walkthrough

This document explains how `pod-go-tools` is put together and calls out the
TypeScript/Node patterns that did the heavy lifting. It's written for
someone who already knows TypeScript and wants to learn the higher-leverage
techniques used here — the kind of patterns you can lift into bigger
codebases.

## The big picture

The whole tool is one data pipeline:

```
patches.md  ─►  parsePatchesMarkdown ─►  PatchSpec[]
                                            │
                                            ▼
.pgp samples ─► extract ─► seed.json ──┐    │
manual.pdf   ─► hand-coded catalog ────┼──► generate ─► L6Preset JSON ─► out/*.pgp
                                       │    │
                            blocks.ts (registry)
```

Two things to notice up front:

1. **Every boundary is typed and validated.** Markdown → `PatchSpec`
   (zod-validated), JSON → `L6Preset` (zod-validated), and the registry →
   typed `BlockEntry`. The pipeline can't silently produce garbage because
   each stage refuses to accept malformed input from the previous one.
2. **Configuration is layered.** The extracted samples, the hand-coded
   registry, and the manual catalog are *three independent sources of
   truth* that compose at runtime. If any one of them is wrong or
   missing, the others still work. This is a pattern worth internalizing
   — it shows up everywhere from compilers to ML pipelines.

---

## File-by-file walkthrough (dependency order)

### `src/schema/pgp.ts` — the L6Preset zod schema

This is the foundation. POD Go's `.pgp` format isn't documented anywhere;
we reverse-engineered it from real exports. The zod schema codifies what
we learned:

```typescript
const Block = z.object({
  "@enabled": z.boolean().optional(),
  "@position": z.number(),
  "@model": z.string().optional(),
  "@type": z.number().optional(),
  // ... well-known meta fields
}).passthrough();   // ← key word
```

**`.passthrough()` vs `.strict()`** is the big design choice in zod
schemas. We chose passthrough because each block model (Brit Plexi,
Greenback cab, Plateaux reverb) has different per-model parameters we
can't enumerate. We validate the *structural* keys we know about and let
unknown fields ride along. If we'd used `.strict()`, every new firmware
revision would break us.

The `z.infer` pattern at the bottom of the file is one of the
highest-leverage tricks in TypeScript:

```typescript
export const L6Preset = z.object({ /* ... */ });
export type L6Preset = z.infer<typeof L6Preset>;
```

**Why this matters:** the `L6Preset` type is *automatically derived* from
the runtime validator. There's no chance of the type and the validator
drifting apart, because they're the same object. This is the core
"schema-first" approach you'll see in Prisma, tRPC, Drizzle, and most
modern TS data tools.

### `src/registry/extract.ts` — reading reality

This is a pure function: directory of `.pgp` files in, structured report
out. Nothing about it knows about markdown, the CLI, or the generator.
That's the test for whether you've factored a module right — can you
describe its job in one sentence with no "and then"?

The pattern worth noting:

```typescript
const result = L6Preset.safeParse(parsed);
if (!result.success) {
  console.warn(`skip ${file}: schema mismatch`);
  continue;
}
const preset = result.data;   // ← typed as L6Preset, no casting
```

**`safeParse` over `parse`** when you're processing a batch and want to
keep going on errors. After this `if` guard, `result.data` is fully typed
because zod's TypeScript types are *narrowed* by the discriminated union
`{ success: true, data } | { success: false, error }`. No `as` casts.
This is exactly the pattern you'd use in a NestJS service that parses
webhook payloads — much safer than class-validator's exception-based flow.

### `src/registry/seed.ts` + `seed.json` — generated data

`seed.ts` runs once per registry refresh and writes `seed.json`. The JSON
is committed to the repo. The TS imports it back with:

```typescript
import seedJson from "./seed.json" with { type: "json" };
```

That `with { type: "json" }` is **import attributes** — a relatively new
feature that became standard ECMAScript. It tells the runtime that this
is JSON, not JS. Required in modern Node ESM. You'll start seeing it
everywhere as the ecosystem moves off CommonJS.

The pattern of "code that generates a committed config file" is
underrated. Beats running the extraction at startup time (slow, breaks
builds, hides errors).

### `src/registry/types.ts` — the load-bearing interface

```typescript
export type ScalingKind =
  | { kind: "zeroToTen"; max?: number }
  | { kind: "percent" }
  | { kind: "hz" }
  | { kind: "msToSeconds" }
  | { kind: "enum"; map: Record<string, number | boolean | string> }
  | { kind: "passthrough" };
```

This is a **discriminated union**, and it's one of the most important
TypeScript patterns to master. Each variant has a `kind` field that the
type narrower can branch on. Compare this to a class hierarchy in Java or
a base class with optional fields — the discriminated union catches more
bugs and reads more naturally.

In `src/util/scale.ts`, this becomes:

```typescript
switch (scaling.kind) {
  case "zeroToTen": {
    const max = scaling.max ?? 10;   // ← TS knows `max` is valid here
    // ...
  }
  case "enum": {
    return scaling.map[key]!;        // ← TS knows `map` is valid here
  }
}
```

TypeScript's exhaustiveness checker will flag you if you add a new
`ScalingKind` variant and forget to handle it in the switch. **This is
type-driven control flow** — your tests are checking values, but your
types are checking your branches.

If you've used Rust enums or OCaml/Haskell sum types, this is the same
idea. If you haven't, this is the gateway pattern. Once you start seeing
problems as "what are the variants" instead of "what are the optional
fields," your type design changes a lot.

### `src/registry/blocks.ts` — three sources composed

This is where the layering pays off:

```typescript
export function findMissing(alias: string): MissingBlockHint | undefined {
  const explicit = REGISTRY.missing.find(/* hand-curated */);
  if (explicit) {
    if (!explicit.basedOn || !explicit.manualPage) {
      const cat = findInCatalog(alias);
      if (cat) return { ...explicit, ...cat };  // merge
    }
    return explicit;
  }
  const cat = findInCatalog(alias);              // catalog fallback
  return cat
    ? { aliases: [cat.name], expectedParams: [], ...cat }
    : undefined;
}
```

Lookup order: **hand-curated → catalog → not found.** Each layer is
allowed to enrich what the previous layer found. The `...explicit, ...cat`
spread merge is doing a lot of work — it's an explicit data flow, not
inheritance.

Compare to how a `class CompulsiveDrive extends Pedal` would model this.
The composition approach scales better when you have hundreds of variants
and three orthogonal sources of information.

### `src/parser/markdown.ts` — hand-rolled parser

I deliberately did not use a Markdown AST library here. The patches doc
is structured enough that a line walker with a `Cursor` is simpler than
learning `unified`/`remark`'s API. About 200 lines, no dependencies.

The pattern worth stealing:

```typescript
interface Cursor { lines: string[]; i: number; }
function take(c: Cursor): string | undefined { return c.lines[c.i++]; }
function skipBlank(c: Cursor): void { /* ... */ }
```

This is a stateful "pointer at position" abstraction. It's how every
hand-rolled parser, lexer, or stream consumer works (look at
`serde_json`'s parser, V8's tokenizer, etc.). If you ever need to parse a
custom format and the AST library feels like overkill, this is the
pattern.

### `src/generate/pgp.ts` — composition with warnings

The generator is interesting because **errors aren't fatal.** It returns
`{ preset, warnings[] }`. The CLI shows the warnings; the user sees what
was generated and what was skipped, in one pass.

Compare this to a generator that throws on the first unknown block. You'd
run it, fix one error, run it, fix another — that's `n` round trips for
`n` errors. Returning a list of warnings with the partial result is a
much better UX. Compilers do this (TypeScript reports many errors per
compile, not one).

### `src/cli.ts` — argv parsing

I deliberately did NOT use `commander`/`yargs`/`cac`. ~30 lines of
hand-rolled flag parsing handles every case we need. **Reach for
libraries when they save substantial complexity, not when they save 20
lines.** This is opinionated — many TS teams add `commander` reflexively.
Look at the dependency tree of any well-loved CLI tool you admire and
you'll often find it's smaller than you'd expect.

---

## The tooling stack — what's worth learning

### `tsx`

```json
"scripts": { "pod-go": "tsx src/cli.ts" }
```

`tsx` runs TypeScript directly with no build step. It's a thin wrapper
over `esbuild`. For tools, scripts, tests, and most server code in 2026,
**you don't need a build step at all.** Just run the source.

This was painful with `ts-node` for years. `tsx` made it boring and fast
(esbuild is ~100x faster than tsc for transpilation). Worth using
everywhere you'd previously have a `dist/` folder.

### Strict TS settings worth turning on

From our `tsconfig.json`:

```json
{
  "noUncheckedIndexedAccess": true,
  "noImplicitOverride": true,
  "verbatimModuleSyntax": true,
  "allowImportingTsExtensions": true,
  "isolatedModules": true
}
```

- **`noUncheckedIndexedAccess`** is the most underused setting in
  TypeScript. By default, `arr[0]` is typed as the element type. With
  this on, it's `T | undefined` — which is the truth. You'll write more
  `arr[0]!` non-null assertions, and that's the point: each one is a
  place you've audited that the access is safe.
- **`verbatimModuleSyntax`** forces you to write `import type { Foo }`
  for type-only imports. Stops bundlers and TS from accidentally
  stripping or keeping the wrong things. Great for tree-shaking.
- **`allowImportingTsExtensions`** lets you write
  `import { x } from "./foo.ts"`. The TS team is moving toward this
  being the standard. Combined with `tsx`/Bun/modern Node, you no longer
  need fictional `.js` extensions in your `.ts` source.

### vitest

If you've used Jest, vitest is Jest with a faster engine and ESM-native.
The test discovery, the API (`describe`/`it`/`expect`), the watch mode —
all the same. The wins are speed and zero config.

The `import.meta.dirname` trick we used:

```typescript
const samplesDir = join(import.meta.dirname, "..", "fixtures", "samples");
```

`import.meta` is the ESM replacement for `__dirname`/`__filename`. Worth
getting reflexive about.

### zod

If you've used class-validator on NestJS, zod is the same idea but as a
runtime DSL rather than decorators. The killer features:

- **`z.infer<typeof Schema>`** — types and validators are one source.
- **Composability** — `z.union`, `z.intersection`, `.and()`, `.or()`,
  `.partial()`, `.extend()`. Lego blocks for schemas.
- **`.transform()`** — validate AND coerce in one step. Great for
  boundary parsing.
- **`safeParse`** — discriminated-union return type. No try/catch noise.

For NestJS specifically, look at `nestjs-zod` or `@anatine/zod-nestjs` —
they replace class-validator with zod and you get DTO inference for
free.

If you're on Drizzle, you already get zod schemas auto-generated for
free. Same with tRPC. Same with most modern TS frameworks. It's becoming
the de facto runtime validation layer.

---

## Design decisions worth understanding

### Why not use a class hierarchy for blocks?

Because the data model is shaped like a registry, not an inheritance
tree. There's no natural "is-a" relationship between, say, the Plateaux
reverb and the Triangle Fuzz. They're variants of `BlockEntry`, not
subclasses of `Block`.

When the answer to "should I subclass or compose?" isn't obvious,
**compose** — it's almost always more flexible and reads better in TS
where structural typing is the default.

### Why is `seed.json` checked into git?

Because it's deterministic output of a process that can fail (file
reads, schema validation), and we want git to record when the registry's
understanding of POD Go changes. If the seed produces different output
after a firmware update, we see that in a commit diff and can think
about it.

Generated-but-committed config is a legit pattern; "always regenerate at
build time" is more religion than wisdom.

### Why are tests data-driven (loops over fixtures)?

```typescript
for (const file of samples) {
  describe(file, () => {
    it("validates against the schema", () => { /* ... */ });
  });
}
```

The fixtures *are* the test cases. Adding a new sample preset → new
test case automatically. This shifts the maintenance cost from writing
tests to gathering examples, which is exactly what you want for a
project where the format isn't documented and reality is the spec.

### Why warnings instead of exceptions in `generate.ts`?

A generator that throws on the first unknown block forces `n` round
trips for `n` errors. Returning a list of warnings with a partial result
is a much better UX. The same instinct shows up in:

- TypeScript reporting many errors per compile, not one.
- ESLint reporting all violations, not the first.
- HTTP responses with multiple validation errors in the body.

If your generator/validator/linter throws on first failure, you're
implicitly forcing the user into a slow, frustrating loop. Collect
errors, return them all, let the caller decide what to do.

---

## Further reading

- **Type-Level TypeScript** (typelevel.dev) — free book on conditional
  types, mapped types, and template literal types. Once you understand
  these, zod's API stops feeling magical.
- **Zod docs**, especially the `discriminatedUnion`, `transform`, `pipe`,
  and `brand` sections.
- **The TypeScript handbook's "Narrowing" page** — discriminated unions,
  `in` checks, type predicates, exhaustiveness checking. The most
  undersold chapter in the docs.
- **Effect (effect.website)** — if you like the warnings-as-data
  approach in our generator, Effect is the ergonomic version. It's how
  the TS world is rediscovering Result/Either monads. Probably overkill
  for a CLI but transformative for backend services.
- **`tsx`, `esbuild`, and Node 20+ ESM docs** — modern Node/TS workflow.
  The 2018-era "set up a build, eject from CRA, configure ts-loader"
  mental model is fully obsolete.
- **Crafting Interpreters** (free online, by Bob Nystrom) — for the
  parsing side. The first half teaches hand-rolled parsing in a way
  that makes any future parser obvious.

---

## Quick reference: where to look when…

| You want to understand…                          | Open                              |
| ------------------------------------------------ | --------------------------------- |
| The shape of `.pgp` files                        | `src/schema/pgp.ts`               |
| How real preset exports are read                 | `src/registry/extract.ts`         |
| The friendly-name → model-id mapping             | `src/registry/blocks.ts`          |
| Every POD Go model the catalog knows about       | `src/registry/manual-catalog.json`|
| How markdown values become normalized numbers    | `src/util/scale.ts`               |
| The PatchSpec the parser produces                | `src/schema/patch.ts`             |
| How a patch becomes an L6Preset JSON             | `src/generate/pgp.ts`             |
| Argv handling and CLI command dispatch           | `src/cli.ts`                      |
| Test fixtures driving schema/parser/generator    | `tests/`, `fixtures/`             |
