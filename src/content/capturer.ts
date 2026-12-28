import { buildScreenshotFilename } from "../shared/filename";
import {
  type ClipBounds,
  computeNextSliceScroll,
  computeSingleScrollTarget,
  computeSliceGeometry,
} from "../shared/geometry";
import type { ExtensionSettings, RuntimeMessage, RuntimeResponse } from "../shared/types";
import { findSocialContextHeader, prepareForCapture } from "./cleaner";
import { extractAuthorName } from "./detector";
import type { PostTabOverlay } from "./overlay";

const MAX_SLICES = 20;
const SINGLE_VIEWPORT_MARGIN = 16;

function waitFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      if (--remaining <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

async function waitForImages(container: HTMLElement, timeoutMs = 1500): Promise<void> {
  const imgs = Array.from(container.querySelectorAll("img"));
  const pending = imgs.filter((img) => !img.complete || img.naturalWidth === 0);
  if (pending.length === 0) return;

  const loadPromises = pending.map((img) =>
    typeof img.decode === "function"
      ? img.decode().catch(() => {})
      : new Promise<void>((res) => {
          img.addEventListener("load", () => res(), { once: true });
          img.addEventListener("error", () => res(), { once: true });
        })
  );

  await Promise.race([
    Promise.all(loadPromises),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function getScrollContainer(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight + 4
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function getScrollMetrics(container: HTMLElement | null) {
  if (container) {
    return {
      top: container.scrollTop,
      maxTop: Math.max(0, container.scrollHeight - container.clientHeight),
      setTop: (y: number) => {
        container.scrollTop = y;
      },
    };
  }
  const docEl = document.scrollingElement || document.documentElement;
  return {
    top: window.scrollY || docEl.scrollTop,
    maxTop: Math.max(0, docEl.scrollHeight - window.innerHeight),
    setTop: (y: number) => {
      window.scrollTo({ top: y, left: window.scrollX, behavior: "auto" });
    },
  };
}

export class ExtensionContextInvalidatedError extends Error {
  constructor() {
    super("Extension context invalidated");
    this.name = "ExtensionContextInvalidatedError";
  }
}

function sendRuntimeMessage(message: RuntimeMessage): Promise<RuntimeResponse> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.id) {
      reject(new ExtensionContextInvalidatedError());
      return;
    }

    try {
      chrome.runtime.sendMessage(message, (response: RuntimeResponse | undefined) => {
        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          const msg = lastErr.message || "Extension messaging error";
          if (/extension context invalidated/i.test(msg)) {
            reject(new ExtensionContextInvalidatedError());
          } else {
            reject(new Error(msg));
          }
          return;
        }
        if (!response) {
          reject(new Error("Empty response from background worker"));
          return;
        }
        resolve(response);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/extension context invalidated/i.test(msg)) {
        reject(new ExtensionContextInvalidatedError());
      } else {
        reject(err instanceof Error ? err : new Error(msg));
      }
    }
  });
}

function getEffectiveClipBounds(scrollContainer: HTMLElement | null): ClipBounds {
  const vpW = window.innerWidth;
  const vpH = window.innerHeight;
  if (!scrollContainer) {
    return { left: 0, top: 0, right: vpW, bottom: vpH };
  }
  const cRect = scrollContainer.getBoundingClientRect();
  return {
    left: Math.max(0, cRect.left),
    top: Math.max(0, cRect.top),
    right: Math.min(vpW, cRect.right),
    bottom: Math.min(vpH, cRect.bottom),
  };
}

function makeCaptureId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cap-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function capturePost(
  postEl: HTMLElement,
  settings: ExtensionSettings,
  overlay: PostTabOverlay
): Promise<void> {
  const captureId = makeCaptureId();
  const socialHeader = settings.hideSocialContext ? findSocialContextHeader(postEl) : null;
  const author = extractAuthorName(postEl, socialHeader);
  const filename = buildScreenshotFilename(author);

  const scrollContainer = getScrollContainer(postEl);
  const scroller = getScrollMetrics(scrollContainer);
  const originalScrollTop = scroller.top;

  const prep = await prepareForCapture(postEl, settings, overlay.hostElement, scrollContainer);
  let capturedAnySlice = false;
  let totalWidth = 0;
  let totalHeight = 0;
  let borderRadius = 0;

  try {
    await waitFrames(2);

    const initialRect = postEl.getBoundingClientRect();
    if (initialRect.width <= 0 || initialRect.height <= 0) {
      throw new Error("Could not measure post dimensions.");
    }

    totalWidth = initialRect.width;
    totalHeight = initialRect.height;

    if (settings.roundedCorners) {
      const rawRadius = parseFloat(window.getComputedStyle(postEl).borderTopLeftRadius || "0");
      borderRadius = Number.isFinite(rawRadius) ? Math.max(0, rawRadius) : 0;
    }

    const clipBounds = getEffectiveClipBounds(scrollContainer);
    const visibleHeight = clipBounds.bottom - clipBounds.top;
    const viewportHeight = window.innerHeight;

    if (totalHeight <= visibleHeight - SINGLE_VIEWPORT_MARGIN) {
      // Single-viewport capture.
      const scrollTarget = computeSingleScrollTarget(
        initialRect,
        getScrollMetrics(scrollContainer).top,
        viewportHeight,
        getScrollMetrics(scrollContainer).maxTop,
        8,
        clipBounds.top,
        clipBounds.bottom
      );
      if (scrollTarget !== null) {
        scroller.setTop(scrollTarget);
        await waitFrames(2);
      }

      await waitForImages(postEl);
      if (prep.hideOccludingOverlays()) {
        await waitFrames(2);
      }
      const rect = postEl.getBoundingClientRect();
      const sliceResult = computeSliceGeometry(
        rect,
        0,
        rect.height,
        window.innerWidth,
        window.innerHeight,
        clipBounds
      );
      if (!sliceResult) {
        throw new Error("Post is outside the visible viewport.");
      }

      sliceResult.slice.destY = 0;
      totalWidth = sliceResult.slice.srcWidth;
      totalHeight = sliceResult.slice.srcHeight;

      const resp = await sendRuntimeMessage({
        type: "CAPTURE_SLICE",
        captureId,
        slice: sliceResult.slice,
      });
      if (!resp.ok) throw new Error(resp.error);
      capturedAnySlice = true;
    } else {
      // Scroll-and-stitch capture for tall posts (clamped to scrollContainer bounds when in a modal).
      let capturedHeight = 0;
      let sliceCount = 0;
      const marginTop = clipBounds.top + 8;

      while (capturedHeight < totalHeight - 0.5 && sliceCount < MAX_SLICES) {
        const currentRect = postEl.getBoundingClientRect();
        const metrics = getScrollMetrics(scrollContainer);
        const targetScroll = computeNextSliceScroll(
          currentRect.top,
          capturedHeight,
          metrics.top,
          metrics.maxTop,
          marginTop
        );

        if (Math.abs(targetScroll - metrics.top) >= 1) {
          metrics.setTop(targetScroll);
        }
        await waitFrames(2);
        await waitForImages(postEl);

        let settledRect = postEl.getBoundingClientRect();
        // If lazy layout shifts above the post pushed the uncaptured top edge above the visible
        // scroll container top, perform one corrective scroll up so stitched slices never have a gap.
        if (settledRect.top + capturedHeight < clipBounds.top - 0.5) {
          const retryMetrics = getScrollMetrics(scrollContainer);
          const correctedScroll = Math.max(
            0,
            retryMetrics.top + settledRect.top + capturedHeight - marginTop
          );
          if (Math.abs(correctedScroll - retryMetrics.top) >= 1) {
            retryMetrics.setTop(correctedScroll);
            await waitFrames(2);
            settledRect = postEl.getBoundingClientRect();
          }
        }
        if (prep.hideOccludingOverlays()) {
          await waitFrames(2);
        }
        totalHeight = settledRect.height;

        const sliceResult = computeSliceGeometry(
          settledRect,
          capturedHeight,
          totalHeight,
          window.innerWidth,
          window.innerHeight,
          clipBounds
        );
        if (!sliceResult) {
          break;
        }

        if (sliceCount === 0) {
          totalWidth = sliceResult.slice.srcWidth;
        }

        const resp = await sendRuntimeMessage({
          type: "CAPTURE_SLICE",
          captureId,
          slice: sliceResult.slice,
        });
        if (!resp.ok) throw new Error(resp.error);

        capturedAnySlice = true;
        capturedHeight = sliceResult.nextCapturedHeight;
        sliceCount++;
      }

      if (!capturedAnySlice) {
        throw new Error("Could not capture any slices of the post.");
      }
      totalHeight = Math.min(totalHeight, capturedHeight);
    }
  } catch (err) {
    if (capturedAnySlice) {
      void sendRuntimeMessage({ type: "ABORT_CAPTURE", captureId }).catch(() => {});
    }
    throw err;
  } finally {
    // Always restore page chrome & scroll before finalizing the image.
    prep.restore();
    scroller.setTop(originalScrollTop);
  }

  const finalizeResp = await sendRuntimeMessage({
    type: "FINALIZE_CAPTURE",
    captureId,
    totalWidth,
    totalHeight,
    dpr: window.devicePixelRatio || 1,
    borderRadius,
    filename,
  });
  if (!finalizeResp.ok) {
    throw new Error(finalizeResp.error);
  }
}
