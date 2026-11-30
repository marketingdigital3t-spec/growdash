import { describe, expect, it } from "vitest";
import { extractCreativeTokenFromMedium } from "./creativeTokenFromUtmMedium";

describe("extractCreativeTokenFromMedium", () => {
  it("extracts the deterministic AD creative token from utm_medium", () => {
    expect(extractCreativeTokenFromMedium("AD08_VIDEO_SP")).toBe("AD08_VIDEO_SP");
    expect(extractCreativeTokenFromMedium("meta / AD12_REELS_2026 / placement")).toBe("AD12_REELS_2026");
  });

  it("does not invent a creative from an unrelated campaign name", () => {
    expect(extractCreativeTokenFromMedium(null)).toBe("");
    expect(extractCreativeTokenFromMedium("organic")).toBe("");
  });

  it("normalizes a matched token without changing its deterministic value", () => {
    expect(extractCreativeTokenFromMedium("ad03_story_a")).toBe("AD03_STORY_A");
  });
});
