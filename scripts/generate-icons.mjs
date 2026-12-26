import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// Precompute CRC32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function sdfRoundedBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function blendPixel(rgba, idx, r, g, b, a) {
  const srcA = Math.max(0, Math.min(1, a));
  const dstA = rgba[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  rgba[idx] = Math.round((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
  rgba[idx + 1] = Math.round((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
  rgba[idx + 2] = Math.round((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
  rgba[idx + 3] = Math.round(outA * 255);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const half = size / 2;
  const bgHalf = size * 0.46;
  const bgRadius = size * 0.2;

  // Camera body proportions
  const bodyHalfW = size * 0.285;
  const bodyHalfH = size * 0.2;
  const bodyCenterY = size * 0.54;
  const bodyRadius = size * 0.06;

  // Camera top bump
  const bumpHalfW = size * 0.11;
  const bumpHalfH = size * 0.065;
  const bumpCenterY = size * 0.34;
  const bumpRadius = size * 0.03;

  // Lens cutout + center dot
  const lensOuterR = size * 0.115;
  const lensInnerR = size * 0.065;

  const aa = 0.8;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // LinkedIn-blue rounded square background (#0A66C2 with subtle vertical gradient)
      const dBg = sdfRoundedBox(px, py, half, half, bgHalf, bgHalf, bgRadius);
      const bgAlpha = Math.max(0, Math.min(1, 0.5 - dBg / aa));
      if (bgAlpha > 0) {
        const t = py / size;
        const r = Math.round(12 * (1 - t) + 8 * t);
        const g = Math.round(112 * (1 - t) + 86 * t);
        const b = Math.round(208 * (1 - t) + 174 * t);
        blendPixel(rgba, idx, r, g, b, bgAlpha);
      }

      // White camera silhouette
      const dBody = sdfRoundedBox(px, py, half, bodyCenterY, bodyHalfW, bodyHalfH, bodyRadius);
      const dBump = sdfRoundedBox(px, py, half, bumpCenterY, bumpHalfW, bumpHalfH, bumpRadius);
      const dCam = Math.min(dBody, dBump);
      const camAlpha = Math.max(0, Math.min(1, 0.5 - dCam / aa));

      if (camAlpha > 0 && bgAlpha > 0) {
        const dLens = Math.hypot(px - half, py - bodyCenterY);
        const holeAlpha = Math.max(0, Math.min(1, 0.5 - (dLens - lensOuterR) / aa));
        const dotAlpha = Math.max(0, Math.min(1, 0.5 - (dLens - lensInnerR) / aa));
        const whiteAmount = camAlpha * (1 - holeAlpha + dotAlpha);
        blendPixel(rgba, idx, 255, 255, 255, Math.min(1, whiteAmount));
      }
    }
  }

  return encodePng(size, size, rgba);
}

export function generateIcons(outDir) {
  mkdirSync(outDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    const png = renderIcon(size);
    writeFileSync(join(outDir, `icon${size}.png`), png);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateIcons(join(process.cwd(), "dist", "icons"));
}
