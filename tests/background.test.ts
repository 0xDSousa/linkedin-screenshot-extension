import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeMessage, RuntimeResponse } from "../src/shared/types";

type MessageListener = (
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: RuntimeResponse) => void
) => boolean | undefined;

interface DrawCall {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

describe("background worker", () => {
  let listener: MessageListener;
  let captureVisibleTab: ReturnType<typeof vi.fn>;
  let download: ReturnType<typeof vi.fn>;
  let closeCalls: number;
  let drawCalls: DrawCall[];
  let roundRectCalls: Array<[number, number, number, number, number]>;
  let clipCalled: boolean;
  let createdCanvasSize: { width: number; height: number } | null;

  const FAKE_PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

  function send(msg: RuntimeMessage, windowId = 7): Promise<RuntimeResponse> {
    return new Promise((resolve) => {
      const keepOpen = listener(
        msg,
        { tab: { windowId } } as chrome.runtime.MessageSender,
        resolve
      );
      if (keepOpen === false) {
        // Response already sent synchronously.
      }
    });
  }

  beforeEach(async () => {
    vi.resetModules();
    closeCalls = 0;
    drawCalls = [];
    roundRectCalls = [];
    clipCalled = false;
    createdCanvasSize = null;

    captureVisibleTab = vi.fn(async () => "data:image/png;base64,AAAA");
    download = vi.fn(async () => 42);

    vi.stubGlobal("chrome", {
      runtime: {
        onMessage: {
          addListener: (fn: MessageListener) => {
            listener = fn;
          },
        },
      },
      tabs: {
        captureVisibleTab,
      },
      downloads: {
        download,
      },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        blob: async () => new Blob([FAKE_PNG_BYTES], { type: "image/png" }),
      }))
    );

    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({
        width: 2560, // 2x DPR for 1280 viewport
        height: 1600, // 2x DPR for 800 viewport
        close: () => {
          closeCalls++;
        },
      }))
    );

    vi.stubGlobal(
      "OffscreenCanvas",
      class MockOffscreenCanvas {
        public width: number;
        public height: number;
        constructor(width: number, height: number) {
          this.width = width;
          this.height = height;
          createdCanvasSize = { width, height };
        }
        getContext() {
          return {
            beginPath: () => {},
            closePath: () => {},
            roundRect: (x: number, y: number, w: number, h: number, r: number) => {
              roundRectCalls.push([x, y, w, h, r]);
            },
            clip: () => {
              clipCalled = true;
            },
            drawImage: (
              _img: unknown,
              sx: number,
              sy: number,
              sw: number,
              sh: number,
              dx: number,
              dy: number,
              dw: number,
              dh: number
            ) => {
              drawCalls.push({ sx, sy, sw, sh, dx, dy, dw, dh });
            },
          };
        }
        async convertToBlob() {
          return {
            arrayBuffer: async () => FAKE_PNG_BYTES.buffer.slice(0),
          };
        }
      }
    );

    await import("../src/background/index");
    expect(listener).toBeTypeOf("function");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("captures a single slice, clips rounded corners, downloads PNG, and closes bitmaps", async () => {
    const captureResp = await send({
      type: "CAPTURE_SLICE",
      captureId: "cap-1",
      slice: {
        srcX: 300,
        srcY: 50,
        srcWidth: 555,
        srcHeight: 400,
        destY: 0,
        viewportWidth: 1280,
        viewportHeight: 800,
      },
    });
    expect(captureResp).toEqual({ ok: true });

    const finalResp = await send({
      type: "FINALIZE_CAPTURE",
      captureId: "cap-1",
      totalWidth: 555,
      totalHeight: 400,
      dpr: 2,
      borderRadius: 8,
      filename: "linkedin-jane-doe-2026-12-26-101500.png",
    });

    expect(finalResp).toEqual({
      ok: true,
      downloadId: 42,
      filename: "linkedin-jane-doe-2026-12-26-101500.png",
    });
    expect(createdCanvasSize).toEqual({ width: 1110, height: 800 });
    expect(clipCalled).toBe(true);
    expect(roundRectCalls).toEqual([[0, 0, 1110, 800, 16]]);
    expect(drawCalls).toEqual([
      { sx: 600, sy: 100, sw: 1110, sh: 800, dx: 0, dy: 0, dw: 1110, dh: 800 },
    ]);
    expect(closeCalls).toBe(1);

    expect(download).toHaveBeenCalledTimes(1);
    const downloadArg = download.mock.calls[0][0];
    expect(downloadArg.filename).toBe("linkedin-jane-doe-2026-12-26-101500.png");
    expect(downloadArg.saveAs).toBe(false);
    expect(downloadArg.url.startsWith("data:image/png;base64,")).toBe(true);
    const decoded = Buffer.from(downloadArg.url.replace("data:image/png;base64,", ""), "base64");
    expect(new Uint8Array(decoded)).toEqual(FAKE_PNG_BYTES);
  });

  it("paces consecutive captureVisibleTab calls and stitches multiple slices at destY", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T10:00:00.000Z"));

    await send({
      type: "CAPTURE_SLICE",
      captureId: "cap-multi",
      slice: {
        srcX: 300,
        srcY: 8,
        srcWidth: 555,
        srcHeight: 792,
        destY: 0,
        viewportWidth: 1280,
        viewportHeight: 800,
      },
    });
    expect(captureVisibleTab).toHaveBeenCalledTimes(1);

    const secondPromise = send({
      type: "CAPTURE_SLICE",
      captureId: "cap-multi",
      slice: {
        srcX: 300,
        srcY: 8,
        srcWidth: 555,
        srcHeight: 400,
        destY: 792,
        viewportWidth: 1280,
        viewportHeight: 800,
      },
    });

    // Should still be waiting for the 550ms rate-limit interval.
    await Promise.resolve();
    expect(captureVisibleTab).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(550);
    await secondPromise;
    expect(captureVisibleTab).toHaveBeenCalledTimes(2);

    const finalResp = await send({
      type: "FINALIZE_CAPTURE",
      captureId: "cap-multi",
      totalWidth: 555,
      totalHeight: 1192,
      dpr: 2,
      borderRadius: 0,
      filename: "linkedin-tall-post.png",
    });

    expect(finalResp.ok).toBe(true);
    expect(clipCalled).toBe(false);
    expect(createdCanvasSize).toEqual({ width: 1110, height: 2384 });
    expect(drawCalls).toEqual([
      { sx: 600, sy: 16, sw: 1110, sh: 1584, dx: 0, dy: 0, dw: 1110, dh: 1584 },
      { sx: 600, sy: 16, sw: 1110, sh: 800, dx: 0, dy: 1584, dw: 1110, dh: 800 },
    ]);
    expect(closeCalls).toBe(2);
  });

  it("clears session on ABORT_CAPTURE so subsequent FINALIZE_CAPTURE fails cleanly", async () => {
    await send({
      type: "CAPTURE_SLICE",
      captureId: "cap-abort",
      slice: {
        srcX: 100,
        srcY: 20,
        srcWidth: 500,
        srcHeight: 300,
        destY: 0,
        viewportWidth: 1280,
        viewportHeight: 800,
      },
    });

    const abortResp = await send({ type: "ABORT_CAPTURE", captureId: "cap-abort" });
    expect(abortResp).toEqual({ ok: true });

    const finalResp = await send({
      type: "FINALIZE_CAPTURE",
      captureId: "cap-abort",
      totalWidth: 500,
      totalHeight: 300,
      dpr: 2,
      borderRadius: 0,
      filename: "linkedin-aborted.png",
    });
    expect(finalResp.ok).toBe(false);
    expect(download).not.toHaveBeenCalled();
  });
});
