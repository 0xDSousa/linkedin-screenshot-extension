import type {
  CaptureSliceRequest,
  FinalizeCaptureRequest,
  RuntimeMessage,
  RuntimeResponse,
  SliceSpec,
} from "../shared/types";

interface StoredSlice {
  dataUrl: string;
  slice: SliceSpec;
}

interface CaptureSession {
  slices: StoredSlice[];
  createdAt: number;
}

const MIN_CAPTURE_INTERVAL_MS = 550;
const MAX_CANVAS_HEIGHT_PX = 16000;
const SESSION_TTL_MS = 2 * 60 * 1000;
const BASE64_CHUNK_SIZE = 0x8000; // 32KB chunks avoid call-stack overflow

const sessions = new Map<string, CaptureSession>();
let lastCaptureAt = 0;

function pruneStaleSessions(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, session] of sessions.entries()) {
    if (session.createdAt < cutoff) {
      sessions.delete(id);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function captureVisibleTabPaced(windowId: number): Promise<string> {
  const elapsed = Date.now() - lastCaptureAt;
  if (elapsed < MIN_CAPTURE_INTERVAL_MS) {
    await delay(MIN_CAPTURE_INTERVAL_MS - elapsed);
  }
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  lastCaptureAt = Date.now();
  return dataUrl;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(""));
}

async function dataUrlToBitmap(dataUrl: string): Promise<ImageBitmap> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return createImageBitmap(blob);
}

function addRoundedRectPath(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, r);
    ctx.closePath();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(width - r, 0);
  ctx.quadraticCurveTo(width, 0, width, r);
  ctx.lineTo(width, height - r);
  ctx.quadraticCurveTo(width, height, width - r, height);
  ctx.lineTo(r, height);
  ctx.quadraticCurveTo(0, height, 0, height - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
}

async function handleCaptureSlice(
  msg: CaptureSliceRequest,
  sender: chrome.runtime.MessageSender
): Promise<RuntimeResponse> {
  pruneStaleSessions();

  const windowId = sender.tab?.windowId;
  if (windowId === undefined) {
    return { ok: false, error: "Could not determine browser window for capture." };
  }

  const dataUrl = await captureVisibleTabPaced(windowId);
  let session = sessions.get(msg.captureId);
  if (!session) {
    session = { slices: [], createdAt: Date.now() };
    sessions.set(msg.captureId, session);
  }
  session.slices.push({ dataUrl, slice: msg.slice });

  return { ok: true };
}

async function handleFinalizeCapture(msg: FinalizeCaptureRequest): Promise<RuntimeResponse> {
  const session = sessions.get(msg.captureId);
  if (!session || session.slices.length === 0) {
    return { ok: false, error: "Capture session not found or empty." };
  }

  const bitmaps: ImageBitmap[] = [];
  try {
    for (const stored of session.slices) {
      bitmaps.push(await dataUrlToBitmap(stored.dataUrl));
    }

    const first = session.slices[0].slice;
    const firstBitmap = bitmaps[0];

    // Derive exact scale from actual captured pixels vs CSS viewport to avoid fractional zoom drift.
    const scaleX = first.viewportWidth > 0 ? firstBitmap.width / first.viewportWidth : msg.dpr;
    const scaleY = first.viewportHeight > 0 ? firstBitmap.height / first.viewportHeight : msg.dpr;

    const outWidth = Math.max(1, Math.round(msg.totalWidth * scaleX));
    const rawOutHeight = Math.max(1, Math.round(msg.totalHeight * scaleY));
    const outHeight = Math.min(rawOutHeight, MAX_CANVAS_HEIGHT_PX);

    const canvas = new OffscreenCanvas(outWidth, outHeight);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not create 2D canvas context.");
    }

    if (msg.borderRadius > 0) {
      const scaledRadius = msg.borderRadius * Math.min(scaleX, scaleY);
      addRoundedRectPath(ctx, outWidth, outHeight, scaledRadius);
      ctx.clip();
    }

    for (let i = 0; i < session.slices.length; i++) {
      const { slice } = session.slices[i];
      const bitmap = bitmaps[i];
      const sx = slice.viewportWidth > 0 ? bitmap.width / slice.viewportWidth : scaleX;
      const sy = slice.viewportHeight > 0 ? bitmap.height / slice.viewportHeight : scaleY;

      const srcX = Math.max(0, Math.round(slice.srcX * sx));
      const srcY = Math.max(0, Math.round(slice.srcY * sy));
      const srcW = Math.min(bitmap.width - srcX, Math.max(1, Math.round(slice.srcWidth * sx)));
      const srcH = Math.min(bitmap.height - srcY, Math.max(1, Math.round(slice.srcHeight * sy)));

      const destY = Math.round(slice.destY * scaleY);
      const destW = Math.round(slice.srcWidth * scaleX);
      const destH = Math.round(slice.srcHeight * scaleY);

      if (destY >= outHeight) continue;
      ctx.drawImage(bitmap, srcX, srcY, srcW, srcH, 0, destY, destW, destH);
    }

    const blob = await canvas.convertToBlob({ type: "image/png" });
    const buffer = await blob.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const downloadUrl = `data:image/png;base64,${base64}`;

    const downloadId = await chrome.downloads.download({
      url: downloadUrl,
      filename: msg.filename,
      saveAs: false,
    });

    return { ok: true, downloadId, filename: msg.filename };
  } finally {
    for (const bmp of bitmaps) {
      bmp.close();
    }
    sessions.delete(msg.captureId);
  }
}

chrome.runtime.onMessage.addListener(
  (
    message: RuntimeMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: RuntimeResponse) => void
  ) => {
    if (!message || typeof message !== "object" || !("type" in message)) {
      return false;
    }

    if (message.type === "ABORT_CAPTURE") {
      sessions.delete(message.captureId);
      sendResponse({ ok: true });
      return false;
    }

    const handler =
      message.type === "CAPTURE_SLICE"
        ? handleCaptureSlice(message, sender)
        : message.type === "FINALIZE_CAPTURE"
          ? handleFinalizeCapture(message)
          : null;

    if (!handler) {
      return false;
    }

    handler.then(sendResponse).catch((err) => {
      const error = err instanceof Error ? err.message : String(err);
      sendResponse({ ok: false, error });
    });

    return true; // keep message channel open for async response
  }
);
