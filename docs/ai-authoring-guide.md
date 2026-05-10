# AI Authoring Guide — POD Go Patches Markdown

This document tells an AI model (or anyone collaborating with one) exactly
how to write a patches markdown file that the `pod-go-tools` parser will
accept and convert into working `.pgp` preset files.

The intended workflow: paste this guide into your conversation with an AI,
then ask it to draft or extend the markdown. The AI's output should drop
into a single `.md` file that runs cleanly through
`pnpm pod-go convert <patches.md>`.

---

## What you're producing

A single Markdown file with a setlist of patches. Each patch is one POD Go
preset. The file is the canonical source — there is no separate config, no
HTML diagrams, no JSON. The Markdown *is* the spec.

The parser is strict on structure but lenient on values. Stick to the
patterns below and the file will round-trip cleanly.

---

## The hard rules (read first, follow always)

1. **Use real POD Go block names.** Every block referenced must be a model
   that POD Go actually has. Pull names from the catalog in
   `src/registry/manual-catalog.json` or the POD Go 2.50 Owner's Manual,
   pages 18–29. Do not invent or paraphrase model names. *"Tube Screamer"*
   is wrong — *"Scream 808"* is the actual POD Go name.
2. **Each patch starts with a level-2 heading** in this exact form:
   `## <number>. <SONG NAME> — <Artist>`. The em-dash (`—`, not a hyphen)
   separates song from artist.
3. **One block per Markdown table.** Two columns: parameter on the left,
   value on the right. Do not combine multiple blocks into one table.
4. **Snapshots are bullet lists** under `**Snapshots:**`, one bullet per
   snapshot, indexed `SS1`–`SS4`. Footswitches go under
   `**Stomp assignments:**`, indexed `FS1`–`FS4`.
5. **No HTML, no diagrams, no images, no embedded code blocks** other than
   the ones described below. Markdown only.
6. **No emojis in block names or values.** They are fine in prose but
   never inside a table or heading the parser uses.

If you can't follow rule 1 — i.e. you don't know a POD Go model that
matches the user's tone request — say so explicitly instead of guessing.

---

## File structure

```markdown
# Setlist Title (free-form, h1)

**Show:** Optional show date / venue
**Rig:** Brief rig description

---

## Universal Patch Architecture

(This section is informational only — the parser doesn't use it. Keep it
short. It documents conventions like 4CM and the snapshot scheme so
future patches stay consistent.)

---

## 1. SONG NAME — Artist

(... patch body — see "Patch body" below ...)

---

## 2. NEXT SONG — Other Artist

(... patch body ...)
```

Use `---` as horizontal rule between patches for readability. The parser
relies on the `## <number>.` heading shape, not the rule.

---

## Patch body

Inside each `## <number>. <SONG> — <Artist>` heading, include these sections
in this order. Anything not listed is ignored by the parser.

### 1. Bold-label fields (any order, all optional except where noted)

```markdown
**Vibe:** one-line description of the tone goal
**Pickup:** which guitar pickup position
**Amp Model:** **Block Name** — friendly description (parser uses this
                                 for context only; the actual amp comes
                                 from a block table below)
```

### 2. Block tables

One table per effect block in the signal chain. Each table has:

- **Header row** — the block name, optionally with a category prefix and
  parenthesized role hint.
- **Separator row** — standard Markdown table separator.
- **Param rows** — parameter name on the left, value on the right.

```markdown
| Compulsive Drive (FX1) — fuzz boost |     |
|-------------------------------------|-----|
| Gain                                | 5.5 |
| Tone                                | 5.5 |
| Level                               | 6   |
```

### 3. Snapshot bullets

```markdown
**Snapshots:**
- SS1: Verse rhythm — Compulsive Drive OFF, Pitch OFF
- SS4: Lead boost — Compulsive Drive ON, Pitch ON
```

The parser pulls `BLOCK ON` / `BLOCK OFF` pairs out of each line. Always
write block names in *exactly* the same form they appear in the block
table headers — case-insensitive but spelling matters.

### 4. Footswitch bullets (optional)

```markdown
**Stomp assignments:**
- FS1: Compulsive Drive
- FS2: Simple Pitch — toggle for the riff
- FS3: (open)
```

`(open)` leaves a switch unassigned. The text after the em-dash on each
line becomes the switch's display label.

### 5. Free-form notes (optional)

```markdown
**Notes:** any text — these are stored on the patch but don't affect
generation.

> Block-quote callouts also become notes.
```

---

## Block table header conventions

The parser is lenient about how the table header is written. Pick whichever
form reads best for the block in question:

| You write…                                          | Parser resolves to    |
| --------------------------------------------------- | --------------------- |
| `Compulsive Drive`                                  | `Compulsive Drive`    |
| `Compulsive Drive (FX1)`                            | `Compulsive Drive`    |
| `Compulsive Drive (FX1) — fuzz boost`               | `Compulsive Drive`    |
| `Amp — Brit 2204`                                   | `Brit 2204`           |
| `Pitch — Simple Pitch (FX2) — for octave riff`      | `Simple Pitch`        |
| `Glitz Reverb`                                      | `Glitz`               |
| `Reverb Room`                                       | `Room`                |

Rules the parser applies, in order:

1. Strip parenthesized role hints like `(FX1)`, `(FX post-loop)`.
2. Split on em-dash. If the first segment is a category word (`Amp`,
   `Pitch`, `Comp`, `Drive`, `Reverb`, `Delay`, `Mod`, `EQ`, `Filter`,
   `Fuzz`, `OD`, `Overdrive`, `Boost`, `Modulation`, `Compressor`), the
   second segment is the block name.
3. Otherwise the first segment is the block name; the rest is a note.
4. For names that include a redundant category suffix (e.g.
   `Glitz Reverb`) or prefix (e.g. `Reverb Room`), the parser tolerates
   it and matches the bare model name from the catalog.

---

## Parameter value formats

Tables are two columns: parameter name on the left, value on the right.
Values can be written in any of these styles — the scaling layer
normalizes them automatically.

| Markdown value | Meaning                | Use for                              |
| -------------- | ---------------------- | ------------------------------------ |
| `7`            | Knob position 0–10     | Drive, Bass, Treble, Level, Mid, etc.|
| `5.5`          | Decimal knob position  | Same as above, when half-steps matter|
| `25%`          | Percentage             | Mix, Depth, Intensity                |
| `200Hz`        | Raw frequency          | Low Cut, High Cut, Frequency         |
| `6.6kHz`       | Kilohertz              | High Cut on shelf EQs                |
| `130ms`        | Milliseconds           | Delay Time, Predelay                 |
| `1.8s`         | Seconds                | Reverb Decay                         |
| `-30dB`        | Decibels               | Noise gate Threshold, Level          |
| `0.0 dB`       | Decibels (zero)        | Same                                 |
| `On` / `Off`   | Boolean                | Trails, On/off toggles               |
| `Center`, etc. | Enum string            | Multi-position switches              |
| `+12`          | Integer (positive)     | Pitch Interval                       |
| `2.5–3`        | Range                  | When you want to give a try-this range |
| `default`      | Use registry default   | Skip this parameter                  |

Notes:

- **Don't mix units within one table cell.** Write `130ms` or `0.13s`,
  not `130 ms / 0.13s`.
- **Range values** (`2.5–3`) take the lower bound when scaling. Use them
  to suggest "try between these values."
- **`default`** explicitly skips a parameter and uses the registry's
  default value. Useful when a knob doesn't matter for the tone.
- **Use the en-dash `–` (or hyphen `-`) for ranges**, not the em-dash `—`.

---

## Block name reference (use these exactly)

The full catalog of valid POD Go model names is in
[`src/registry/manual-catalog.json`](../src/registry/manual-catalog.json).
Below is the most common subset. **Use these names exactly as written** —
case, spaces, punctuation all matter (case is normalized internally, but
spelling is not).

### Amps (a small selection — see manual pp. 18-20 for the full list)

`WhoWatt 100`, `Soup Pro`, `Tweed Blues Nrm`, `US Princess`,
`US Deluxe Nrm`, `US Deluxe Vib`, `US Double Nrm`, `US Double Vib`,
`Jazz Rivet 120`, `Essex A15`, `Essex A30`, `Mandarin 80`,
`Brit J45 Nrm`, `Brit J45 Brt`, `Brit Plexi Nrm`, `Brit Plexi Brt`,
`Brit 2203`, `Brit 2204`, `Placater Clean`, `Placater Dirty`,
`Cali Texas Ch 1`, `Cali Texas Ch 2`, `Cali IV Lead`, `Cali Rectifire`,
`Archetype Clean`, `Archetype Lead`, `Solo Lead OD`, `PV Panama`,
`Revv Gen Red`, `Line 6 Litigator`.

### Distortion / Overdrive / Fuzz

`Kinky Boost`, `Minotaur`, `Teemah!`, `Heir Apparent`, `Compulsive Drive`,
`Dhyana Drive`, `Valve Driver`, `Top Secret OD`, `Scream 808`, `Pillars`,
`Hedgehog D9`, `Stupor OD`, `Deez One Vintage`, `Deez One Mod`,
`Vermin Dist`, `Triangle Fuzz`, `Bighorn Fuzz`, `Industrial Fuzz`.

### Dynamics

`Deluxe Comp`, `Red Squeeze`, `Kinky Comp`, `LA Studio Comp`,
`3-Band Comp`, `Noise Gate`, `Hard Gate`, `Autoswell`.

### EQ

`Simple EQ`, `Low and High Cut`, `Low/High Shelf`, `Parametric`, `Tilt`,
`10 Band Graphic`, `Cali Q Graphic`, `Acoustic Sim`.

### Modulation

`Optical Trem`, `Tremolo/Autopan`, `Harmonic Tremolo`, `Script Mod Phase`,
`Pebble Phaser`, `Ubiquitous Vibe`, `Deluxe Phaser`, `Gray Flanger`,
`Chorus`, `70s Chorus`, `Trinity Chorus`, `4-Voice Chorus`,
`Bubble Vibrato`, `Vibe Rotary`, `122 Rotary`.

### Delay

`Simple Delay`, `Mod/Chorus Echo`, `Dual Delay`, `Multitap 4`, `Ping Pong`,
`Sweep Echo`, `Ducked Delay`, `Reverse Delay`, `Vintage Digital`,
`Pitch Echo`, `Transistor Tape`, `Bucket Brigade`, `Elephant Man`.

### Reverb

`Dynamic Hall`, `Dynamic Plate`, `Dynamic Room`, `Dynamic Ambience`,
`Shimmer`, `Hot Springs`, `Glitz`, `Ganymede`, `Searchlights`, `Plateaux`,
`Double Tank`, plus legacy: `Plate`, `Room`, `Chamber`, `Hall`, `Cave`,
`Spring`, `Particle Verb`.

### Pitch / Filter

`Pitch Wham`, `Twin Harmony`, `Simple Pitch`, `Dual Pitch`, `Boctaver`,
`Mutant Filter`, `Mystery Filter`, `Autofilter`, `Asheville Pattrn`.

### Always present (4CM rigs)

- **`FX Loop`** — required for 4CM rigs that route through an external
  amp. Always include this block at its proper position in the chain.

If you need a model that isn't on this list, search
`src/registry/manual-catalog.json` first. Only suggest a name that's
actually there.

---

## Parameter name reference (most-used blocks)

Use exact parameter names. Capitalisation matters less than spelling.

- **Common:** `Drive`, `Bass`, `Mid`, `Treble`, `Level`, `Mix`, `Low Cut`,
  `High Cut`, `Depth`, `Speed`, `Rate`, `Time`, `Feedback`, `Decay`,
  `Predelay`, `Spread`, `Scale`, `Headroom`, `Trails`.
- **Kinky Comp:** `Sensitivity`, `Mix`, `Attack`, `Release`, `Level`.
- **Compulsive Drive (OCD):** `Gain`, `Tone`, `Peak Type`, `Version`, `Level`.
- **Teemah!:** `Drive`, `Bass`, `Treble`, `Level`.
- **Hedgehog D9:** `Drive`, `Tone`, `Level`.
- **Ubiquitous Vibe:** `Speed`, `Depth`, `Mix`.
- **Transistor Tape:** `Time`, `Feedback`, `Wow/Fluttr`, `Scale`,
  `Spread`, `Mix`, `Low Cut`, `High Cut`.
- **Plateaux (full 12 params):** `Decay`, `Predelay`, `Tone`, `Modulation`,
  `Mix`, `Level`, `Pitch 1`, `Cents 1`, `Pitch 2`, `Cents 2`, `Pitch Mix`,
  `Trails`.
- **FX Loop:** `Send Level` (Instrument/Line), `Return Level`
  (Instrument/Line), `Mix`.
- **Input block (Noise Gate):** `Gate` (on/off), `Threshold` (-dB), `Decay`.

If a parameter isn't listed for a block you're writing, leave it out (or
write `default` for the value) rather than guessing the name.

---

## Anthony's universal architecture (when applicable)

If you're writing patches for the rig that uses an Orange amp via 4 Cable
Method, follow this snapshot convention so muscle memory stays consistent:

- **SS1 (Pod Go modeling)** — Amp ON, Cab OFF (real cab handles it),
  FX Loop ON.
- **SS2 (Orange Clean preamp)** — Amp OFF, Cab OFF, FX Loop ON.
- **SS3 (Orange Dirty preamp)** — Amp OFF, Cab OFF, FX Loop ON.
- **SS4 (Lead boost)** — same as SS1 plus a drive/level boost.

Signal chain order:
`Guitar → Wah → Vol → [FX1: Comp/Drive] → [FX2: Drive/Boost] → Amp+Cab → FX Loop → [FX3: Mod/Delay] → [FX4: Reverb] → Out`

Use `(FX1)`, `(FX2)`, `(FX post-loop)`, `(FX4 — post-loop)` etc. as role
hints in your block table headers so the generator can place them in the
right slot. The parser uses these hints to assign block positions.

---

## Things to avoid

- **Don't invent model names.** "Marshall JCM" or "OCD Drive" — wrong.
  Use `Brit 2203` and `Compulsive Drive`.
- **Don't include HTML, SVG, or any diagram.** The diagram template is
  deprecated.
- **Don't put two blocks in one table.** One block, one table.
- **Don't write parameter values without context.** Always include the
  unit (`130ms`, `200Hz`, `25%`) when the value type isn't a 0–10 knob.
- **Don't reference firmware features newer than POD Go 2.50** unless
  you're sure the user has updated and the catalog has been refreshed.
- **Don't generate multiple `.pgp`s into the same patch heading.** One
  song = one `## N. SONG — Artist` heading. If you need more than one
  preset for a song (e.g. acoustic vs electric), make them two separate
  numbered patches.

---

## A complete example (use this as a template)

```markdown
## 7. EXAMPLE SONG — Some Artist

**Vibe:** Punchy mid-gain rhythm with a single-coil bite. Solo lifts via
snapshot to a saturated lead with delay tails.
**Pickup:** Bridge for verses, position 4 for clean intro
**Amp Model:** **Brit 2204** (JCM800 50W) — chosen for chunky mid-range

**Block Settings:**

| Amp — Brit 2204 |     |
|-----------------|-----|
| Drive           | 5.5 |
| Bass            | 5   |
| Mid             | 7   |
| Treble          | 6   |
| Presence        | 5.5 |
| Master          | 6   |
| Channel Vol     | 5   |

| Kinky Comp (FX1) |     |
|------------------|-----|
| Sensitivity      | 4.5 |
| Mix              | 60% |
| Attack           | 2.5 |
| Release          | 6.5 |
| Level            | 5.0 |

| Compulsive Drive (FX2) — solo boost |     |
|-------------------------------------|-----|
| Gain                                | 6.5 |
| Tone                                | 5.5 |
| Peak Type                           | High |
| Version                             | V2  |
| Level                               | 7.0 |

| Transistor Tape (FX3 — post-loop) |     |
|-----------------------------------|-----|
| Time                              | 380ms |
| Feedback                          | 22% |
| Wow/Fluttr                        | 1.0 |
| Mix                               | 18% |
| Trails                            | On  |

| Plateaux (FX4 — post-loop) |     |
|----------------------------|-----|
| Decay                      | 1.6s |
| Predelay                   | 20ms |
| Tone                       | 5.5  |
| Modulation                 | 3.0  |
| Mix                        | 22%  |
| Pitch 1                    | +12  |
| Cents 1                    | 0    |
| Pitch Mix                  | 30%  |
| Trails                     | On   |

**Snapshots:**
- SS1: Verse rhythm — Compulsive Drive OFF, Plateaux mix at 22%
- SS4: Lead boost — Compulsive Drive ON, Plateaux mix at 30%

**Stomp assignments:**
- FS1: Kinky Comp
- FS2: Compulsive Drive
- FS3: Transistor Tape
- FS4: (open)

**Notes:** Pick close to the bridge for the verse riff; soften your
attack for the lead so the boost stays musical.
```

---

## Self-check before you finish

Before delivering the markdown, verify:

1. Every `## N. SONG — ARTIST` heading has the em-dash and a number.
2. Every block name appears in the catalog list above (or in
   `src/registry/manual-catalog.json`).
3. Every block has its own table with at least one parameter row.
4. Snapshot bullets use uppercase `ON` / `OFF` for state changes.
5. No HTML, no images, no diagrams.
6. Parameter values include their unit suffix where relevant
   (`%`, `Hz`, `kHz`, `ms`, `s`, `dB`).

If you're unsure whether a block name is real, say so explicitly — the
user would rather hear "I don't know which POD Go reverb matches your
description; here are three options that might fit" than have you make
something up that won't generate.
