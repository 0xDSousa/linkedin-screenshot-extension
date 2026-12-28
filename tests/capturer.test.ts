import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExtensionContextInvalidatedError, capturePost } from "../src/content/capturer";
import type { PostTabOverlay } from "../src/content/overlay";
import { DEFAULT_SETTINGS, type RuntimeMessage } from "../src/shared/types";

function createFakeOverlay(): PostTabOverlay {
  const hostElement = document.createElement("div");
  hostElement.id = "li-screenshot-ext-root";
  document.body.appendChild(hostElement);
  return { hostElement } as unknown as PostTabOverlay;
}

describe("capturer", () => {
  const origRaf = globalThis.requestAnimationFrame;
  const origScrollTo = window.scrollTo;

  beforeEach(() => {
    document.body.innerHTML = "";
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    };
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = origRaf;
    window.scrollTo = origScrollTo;
    vi.unstubAllGlobals();
  });

  it("throws ExtensionContextInvalidatedError when chrome.runtime.id is missing", async () => {
    vi.stubGlobal("chrome", {
      runtime: {},
    });

    const post = document.createElement("div");
    post.innerHTML = '<a href="/in/jane/">Jane Doe</a><p>Hello</p>';
    post.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 50,
        right: 650,
        bottom: 350,
        width: 550,
        height: 300,
        x: 100,
        y: 50,
        toJSON: () => {},
      }) as DOMRect;
    document.body.appendChild(post);

    const overlay = createFakeOverlay();
    await expect(capturePost(post, DEFAULT_SETTINGS, overlay)).rejects.toBeInstanceOf(
      ExtensionContextInvalidatedError
    );
  });

  it("performs corrective scroll when layout shifts upward mid-capture so tall-post slices have no gap", async () => {
    const messages: RuntimeMessage[] = [];
    let currentScrollY = 0;
    let layoutShiftApplied = false;

    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      get: () => currentScrollY,
    });
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: 3000,
    });

    window.scrollTo = ((opts: ScrollToOptions | number) => {
      const targetTop = typeof opts === "number" ? opts : (opts.top ?? 0);
      currentScrollY = targetTop;
      // Simulate lazy content above the post shrinking by 120px on the second slice scroll.
      if (targetTop > 400 && !layoutShiftApplied) {
        layoutShiftApplied = true;
      }
    }) as typeof window.scrollTo;

    vi.stubGlobal("chrome", {
      runtime: {
        id: "test-ext-id",
        lastError: null,
        sendMessage: (
          msg: RuntimeMessage,
          cb: (resp: { ok: true; downloadId?: number }) => void
        ) => {
          messages.push(msg);
          cb({ ok: true, downloadId: 1 });
        },
      },
    });

    const post = document.createElement("div");
    post.innerHTML = '<a href="/in/diogo/">Diogo Sousa</a><p>Very tall post</p>';
    const postHeight = 1400;
    const basePostTop = 100;
    let shiftInjectedOnce = false;

    post.getBoundingClientRect = () => {
      let top = basePostTop - currentScrollY;
      // After scrolling down for slice 2, simulate an upward shift of 120px on the FIRST read only,
      // until the corrective scroll runs and settles currentScrollY.
      if (layoutShiftApplied && !shiftInjectedOnce && currentScrollY > 400) {
        shiftInjectedOnce = true;
        top -= 120;
      }
      return {
        left: 360,
        top,
        right: 915,
        bottom: top + postHeight,
        width: 555,
        height: postHeight,
        x: 360,
        y: top,
        toJSON: () => {},
      } as DOMRect;
    };
    document.body.appendChild(post);

    const overlay = createFakeOverlay();
    await capturePost(post, DEFAULT_SETTINGS, overlay);

    const slices = messages.filter((m) => m.type === "CAPTURE_SLICE");
    expect(slices.length).toBeGreaterThanOrEqual(2);

    // Every consecutive slice must start at or before the previous slice ended (zero gap).
    let covered = 0;
    for (const s of slices) {
      expect(s.slice.destY).toBeLessThanOrEqual(covered + 0.5);
      covered = Math.max(covered, s.slice.destY + s.slice.srcHeight);
    }
    expect(covered).toBeCloseTo(postHeight, 1);

    // Original scroll position must be restored.
    expect(currentScrollY).toBe(0);
  });
});
