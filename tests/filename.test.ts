import { describe, expect, it } from "vitest";
import { buildScreenshotFilename, slugifyAuthor } from "../src/shared/filename";

describe("filename", () => {
  it("builds a clean filename with timestamp", () => {
    const date = new Date(2026, 11, 26, 9, 5, 7); // 2026-12-26 09:05:07 local
    expect(buildScreenshotFilename("Jane Doe", date)).toBe(
      "linkedin-jane-doe-2026-12-26-090507.png"
    );
  });

  it("normalizes unicode accents, emojis, and punctuation", () => {
    expect(slugifyAuthor("José María — Staff Eng 🚀")).toBe("jose-maria-staff-eng");
    expect(slugifyAuthor("🔥🔥🔥")).toBe("post");
  });

  it("falls back to 'post' when author is missing", () => {
    expect(slugifyAuthor(null)).toBe("post");
    expect(slugifyAuthor(undefined)).toBe("post");
    expect(slugifyAuthor("   ")).toBe("post");
  });

  it("caps long author names at 40 chars without trailing hyphen", () => {
    const longName = "Very Long Company Name That Definitely Exceeds Forty Characters Here";
    const slug = slugifyAuthor(longName);
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith("-")).toBe(false);
  });
});
