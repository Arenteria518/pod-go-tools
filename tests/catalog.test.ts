import { describe, it, expect } from "vitest";
import { findInCatalog, findMissing } from "../src/registry/blocks.ts";

describe("findInCatalog", () => {
  it("finds amps Anthony uses", () => {
    expect(findInCatalog("Brit 2204")?.basedOn).toContain("Marshall JCM-800");
    expect(findInCatalog("Essex A30")?.basedOn).toContain("Vox AC-30");
    expect(findInCatalog("Jazz Rivet 120")?.basedOn).toContain("Roland JC-120");
  });

  it("finds distortion blocks Anthony uses", () => {
    expect(findInCatalog("Teemah!")?.basedOn).toContain("Timmy");
    expect(findInCatalog("Compulsive Drive")?.basedOn).toContain("OCD");
    expect(findInCatalog("Hedgehog D9")?.basedOn).toContain("SD9");
  });

  it("finds reverb blocks", () => {
    expect(findInCatalog("Plateaux")?.category).toBe("reverb");
    expect(findInCatalog("Glitz")?.category).toBe("reverb");
    expect(findInCatalog("Dynamic Room")?.category).toBe("reverb");
  });

  it("returns undefined for typos / unknown names", () => {
    expect(findInCatalog("Plateaus")).toBeUndefined();
    expect(findInCatalog("Brit 2205")).toBeUndefined();
  });

  it("matches across whitespace and punctuation variants", () => {
    expect(findInCatalog("teemah")).toBeDefined();
    expect(findInCatalog("brit2204")).toBeDefined();
  });

  it("tolerates redundant category suffixes", () => {
    expect(findInCatalog("Transistor Tape Delay")?.category).toBe("delay");
    expect(findInCatalog("Glitz Reverb")?.category).toBe("reverb");
    expect(findInCatalog("Plateaux Reverb")?.category).toBe("reverb");
  });

  it("tolerates redundant category prefixes", () => {
    expect(findInCatalog("Reverb Room")?.category).toBe("reverb");
    expect(findInCatalog("Reverb Plate")?.category).toBe("reverb");
    expect(findInCatalog("Reverb Hall")?.category).toBe("reverb");
    expect(findInCatalog("Hall Reverb")?.category).toBe("reverb");
  });
});

describe("findMissing fallback to catalog", () => {
  it("returns enriched hint for catalog-only blocks", () => {
    const hit = findMissing("Brit 2204");
    expect(hit).toBeDefined();
    expect(hit!.basedOn).toContain("Marshall");
    expect(hit!.manualPage).toBe(19);
    expect(hit!.category).toBe("amp");
  });

  it("merges catalog data into hand-curated entries", () => {
    const hit = findMissing("Plateaux");
    expect(hit).toBeDefined();
    expect(hit!.expectedParams.length).toBeGreaterThan(5);
    expect(hit!.basedOn).toContain("Line 6 Original");
  });
});
