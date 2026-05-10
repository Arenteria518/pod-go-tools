import { describe, it, expect } from "vitest";
import { parsePatchesMarkdown } from "../src/parser/markdown.ts";
import { generate } from "../src/generate/pgp.ts";
import { L6Preset } from "../src/schema/pgp.ts";

const SAMPLE_MD = `
# Test Set

## 1. TEST SONG — Test Artist

**Vibe:** crunchy
**Pickup:** bridge

| FX Loop |   |
|---------|---|
| Mix     | 100% |
| Send Level | Instrument |
| Return Level | Line |

| Greenback (FX post-loop) |   |
|--------------------------|---|
| Low Cut  | 80Hz |
| High Cut | 8kHz |

**Snapshots:**
- SS1: Default
- SS4: Lead — FX Loop ON
`;

describe("generate", () => {
  const set = parsePatchesMarkdown(SAMPLE_MD);
  it("parses one patch", () => {
    expect(set.patches).toHaveLength(1);
    expect(set.patches[0]!.name).toBe("TEST SONG");
  });

  const { preset, warnings } = generate(set.patches[0]!);

  it("output validates against L6Preset schema", () => {
    const result = L6Preset.safeParse(preset);
    if (!result.success) {
      throw new Error(JSON.stringify(result.error.issues, null, 2));
    }
  });

  it("includes the FX Loop block at index 4", () => {
    const dsp0 = preset.data.tone.dsp0 as Record<string, unknown>;
    const block = dsp0["block4"] as { "@model"?: string };
    expect(block?.["@model"]).toBe("HD2_FXLoopMono1");
  });

  it("includes the Greenback cab at index 6, disabled", () => {
    const dsp0 = preset.data.tone.dsp0 as Record<string, unknown>;
    const cab = dsp0["block6"] as { "@model"?: string; "@enabled"?: boolean };
    expect(cab?.["@model"]).toBe("HD2_Cab4x12Greenback25");
    expect(cab?.["@enabled"]).toBe(false);
  });

  // Note: scaling unit tests for Hz/kHz/ms/percent live in scale.test.ts.
  // This file covers end-to-end block assignment + snapshot wiring.

  it("emits a warning summary about unknown blocks", () => {
    const summaries = warnings.filter((w) => w.message.includes("blocks resolved"));
    expect(summaries.length).toBeGreaterThan(0);
  });

  it("snapshot 0 has FX Loop ON and amp slot OFF when no amp recognized", () => {
    const s0 = preset.data.tone.snapshot0 as { blocks: { dsp0: Record<string, boolean> } };
    expect(s0.blocks.dsp0["block4"]).toBe(true);
    expect(s0.blocks.dsp0["block5"]).toBe(false);
  });

  it("auto-populates Volume pedal at block0 and Wah at block1", () => {
    const dsp0 = preset.data.tone.dsp0 as Record<string, unknown>;
    const vol = dsp0["block0"] as { "@model"?: string; "@enabled"?: boolean };
    const wah = dsp0["block1"] as { "@model"?: string; "@enabled"?: boolean };
    expect(vol?.["@model"]).toBe("HD2_VolPanVolStereo");
    expect(vol?.["@enabled"]).toBe(true);
    expect(wah?.["@model"]).toBe("HD2_WahFasselStereo");
    expect(wah?.["@enabled"]).toBe(false);
  });
});
