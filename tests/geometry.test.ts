import { describe, expect, it } from "vitest";
import {
  computeNextSliceScroll,
  computeSingleScrollTarget,
  computeSliceGeometry,
  computeTabPosition,
  isPointerInStickyZone,
} from "../src/shared/geometry";

describe("geometry", () => {
  describe("computeSingleScrollTarget", () => {
    it("returns null when post is already cleanly visible", () => {
      expect(computeSingleScrollTarget({ top: 100, bottom: 500 }, 200, 800, 2000)).toBeNull();
    });

    it("scrolls up when post top is clipped", () => {
      expect(computeSingleScrollTarget({ top: -40, bottom: 360 }, 200, 800, 2000, 8)).toBe(152);
    });

    it("scrolls down when post bottom is clipped", () => {
      expect(computeSingleScrollTarget({ top: 500, bottom: 860 }, 200, 800, 2000, 8)).toBe(268);
    });

    it("clamps to 0 and maxScrollTop", () => {
      expect(computeSingleScrollTarget({ top: -50, bottom: 200 }, 10, 800, 2000, 8)).toBe(0);
      expect(computeSingleScrollTarget({ top: 600, bottom: 950 }, 1950, 800, 2000, 8)).toBe(2000);
    });
  });

  describe("computeNextSliceScroll", () => {
    it("aligns uncaptured portion to marginTop", () => {
      expect(computeNextSliceScroll(8, 780, 100, 5000, 8)).toBe(880);
    });

    it("clamps at bottom of scrollable page", () => {
      expect(computeNextSliceScroll(8, 1600, 500, 1200, 8)).toBe(1200);
    });
  });

  describe("computeSliceGeometry", () => {
    it("computes consecutive slices for a tall post without overlap or gaps", () => {
      const postHeight = 1600;
      const vpW = 1280;
      const vpH = 800;

      // Slice 1: post starts at y=8
      const s1 = computeSliceGeometry(
        { left: 360, top: 8, right: 915, bottom: 1608, width: 555, height: postHeight },
        0,
        postHeight,
        vpW,
        vpH
      );
      expect(s1).not.toBeNull();
      expect(s1!.slice).toEqual({
        srcX: 360,
        srcY: 8,
        srcWidth: 555,
        srcHeight: 792,
        destY: 0,
        viewportWidth: vpW,
        viewportHeight: vpH,
      });
      expect(s1!.nextCapturedHeight).toBe(792);

      // Slice 2: scrolled so uncaptured top (y=792 of post) sits at viewport y=8 => rect.top = -784
      const s2 = computeSliceGeometry(
        { left: 360, top: -784, right: 915, bottom: 816, width: 555, height: postHeight },
        792,
        postHeight,
        vpW,
        vpH
      );
      expect(s2).not.toBeNull();
      expect(s2!.slice.srcY).toBe(8);
      expect(s2!.slice.srcHeight).toBe(792);
      expect(s2!.slice.destY).toBe(792);
      expect(s2!.nextCapturedHeight).toBe(1584);

      // Slice 3: final 16px at bottom-of-page clamp (rect.top = -800)
      const s3 = computeSliceGeometry(
        { left: 360, top: -800, right: 915, bottom: 800, width: 555, height: postHeight },
        1584,
        postHeight,
        vpW,
        vpH
      );
      expect(s3).not.toBeNull();
      expect(s3!.slice.srcY).toBe(784);
      expect(s3!.slice.srcHeight).toBe(16);
      expect(s3!.slice.destY).toBe(1584);
      expect(s3!.nextCapturedHeight).toBe(1600);

      // Done
      expect(
        computeSliceGeometry(
          { left: 360, top: -800, right: 915, bottom: 800, width: 555, height: postHeight },
          1600,
          postHeight,
          vpW,
          vpH
        )
      ).toBeNull();
    });

    it("handles non-integer viewport sizes cleanly", () => {
      const res = computeSliceGeometry(
        { left: 100.5, top: 10.25, right: 655.75, bottom: 410.75, width: 555.25, height: 400.5 },
        0,
        400.5,
        1163.6,
        727.2
      );
      expect(res).not.toBeNull();
      expect(res!.slice.viewportWidth).toBe(1163.6);
      expect(res!.slice.viewportHeight).toBe(727.2);
      expect(res!.slice.srcHeight).toBeCloseTo(400.5, 5);
    });

    it("clamps slices and scroll targets to modal container clipBounds", () => {
      const modalBounds = { left: 330, top: 80, right: 950, bottom: 720 };

      // Single scroll target honors modal top/bottom margins.
      expect(computeSingleScrollTarget({ top: 40, bottom: 400 }, 200, 800, 1000, 8, 80, 720)).toBe(
        152
      );
      expect(computeSingleScrollTarget({ top: 200, bottom: 740 }, 200, 800, 1000, 8, 80, 720)).toBe(
        228
      );

      // Slice 1 of a tall post inside modal starts at y=80 and ends at y=720 (640px).
      const s1 = computeSliceGeometry(
        { left: 362, top: 20, right: 917, bottom: 1036, width: 555, height: 1016 },
        0,
        1016,
        1280,
        800,
        modalBounds
      );
      expect(s1).not.toBeNull();
      expect(s1!.slice.srcY).toBe(80);
      expect(s1!.slice.srcHeight).toBe(640);
      expect(s1!.slice.destY).toBe(60);
      // Viewport dimensions stay full window size for exact DPR scaling.
      expect(s1!.slice.viewportWidth).toBe(1280);
      expect(s1!.slice.viewportHeight).toBe(800);
    });
  });

  describe("computeTabPosition", () => {
    it("places tab flush outside the right edge when gutter space exists", () => {
      const pos = computeTabPosition(
        { left: 360, top: 120, right: 915, bottom: 520, width: 555, height: 400 },
        1280,
        800,
        "right",
        28,
        36
      );
      expect(pos.visible).toBe(true);
      expect(pos.inside).toBe(false);
      expect(pos.left).toBe(915);
      expect(pos.top).toBe(144);
    });

    it("aligns tab vertically with author name anchor below a top banner", () => {
      const pos = computeTabPosition(
        { left: 360, top: 120, right: 915, bottom: 520, width: 555, height: 400 },
        1280,
        800,
        "right",
        28,
        36,
        186 // center of author name sitting 66px below post top (under a "Followed by" banner)
      );
      expect(pos.visible).toBe(true);
      expect(pos.top).toBe(168); // 186 - 36/2
    });

    it("clamps author-aligned tab to clear top navbar when scrolled down", () => {
      const pos = computeTabPosition(
        { left: 360, top: 10, right: 915, bottom: 410, width: 555, height: 400 },
        1280,
        800,
        "right",
        28,
        36,
        50
      );
      expect(pos.top).toBe(64);
    });

    it("tucks tab inside the corner when viewport is too narrow", () => {
      const pos = computeTabPosition(
        { left: 10, top: 100, right: 390, bottom: 500, width: 380, height: 400 },
        400,
        800,
        "right",
        28,
        36
      );
      expect(pos.visible).toBe(true);
      expect(pos.inside).toBe(true);
      expect(pos.left).toBe(354);
    });

    it("supports left-side placement outside and inside fallback", () => {
      const outside = computeTabPosition(
        { left: 360, top: 120, right: 915, bottom: 520, width: 555, height: 400 },
        1280,
        800,
        "left",
        28,
        36
      );
      expect(outside.inside).toBe(false);
      expect(outside.left).toBe(332);

      const inside = computeTabPosition(
        { left: 10, top: 120, right: 565, bottom: 520, width: 555, height: 400 },
        800,
        800,
        "left",
        28,
        36
      );
      expect(inside.inside).toBe(true);
      expect(inside.left).toBe(18);
    });

    it("hides tab when post is offscreen", () => {
      const pos = computeTabPosition(
        { left: 360, top: -500, right: 915, bottom: 10, width: 555, height: 510 },
        1280,
        800,
        "right",
        28,
        36
      );
      expect(pos.visible).toBe(false);
    });
  });

  describe("isPointerInStickyZone", () => {
    const postRect = { left: 360, top: 120, right: 915, bottom: 520, width: 555, height: 400 };
    const rightTabRect = { left: 915, top: 168, right: 943, bottom: 204, width: 28, height: 36 };
    const leftTabRect = { left: 332, top: 168, right: 360, bottom: 204, width: 28, height: 36 };

    it("keeps zone active inside right gutter corridor and 24px buffer around tab", () => {
      expect(isPointerInStickyZone(960, 185, postRect, rightTabRect, "right")).toBe(true);
      expect(isPointerInStickyZone(965, 225, postRect, rightTabRect, "right")).toBe(true);
      expect(isPointerInStickyZone(995, 260, postRect, rightTabRect, "right")).toBe(false);
    });

    it("keeps zone active inside left gutter corridor when tab is on the left", () => {
      expect(isPointerInStickyZone(310, 185, postRect, leftTabRect, "left")).toBe(true);
      expect(isPointerInStickyZone(280, 300, postRect, leftTabRect, "left")).toBe(false);
    });
  });
});
