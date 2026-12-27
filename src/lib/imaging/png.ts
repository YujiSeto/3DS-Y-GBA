/**
 * Pure RGBA8888 -> PNG Binary Encoder (RFC 2083 + RFC 1950/1951 Stored Deflate).
 *
 * Works deterministically in Web Workers, Node.js tests, and all browsers
 * without DOM Canvas dependencies.
 */

import { crc32 } from "@/lib/binary/crc32";

const PNG_SIGNATURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function adler32(data: Uint8Array): number {
  const MOD = 65521;
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.length; i++) {
    a = (a + (data[i] ?? 0)) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

/**
 * Wraps raw bytes in a standards-compliant zlib stream using uncompressed
 * DEFLATE stored blocks (BTYPE=00), avoiding external compression libraries.
 */
function zlibWrapStored(raw: Uint8Array): Uint8Array {
  const MAX_BLOCK = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const totalLen = 2 + raw.length + blockCount * 5 + 4;
  const out = new Uint8Array(totalLen);

  // Zlib header: CMF=0x78 (deflate, 32K window), FLG=0x01 (check bits valid: 0x7801 % 31 === 0)
  out[0] = 0x78;
  out[1] = 0x01;

  let srcOffset = 0;
  let dstOffset = 2;

  for (let b = 0; b < blockCount; b++) {
    const isFinal = b === blockCount - 1;
    const len = Math.min(MAX_BLOCK, raw.length - srcOffset);
    const nlen = (~len) & 0xffff;

    out[dstOffset++] = isFinal ? 0x01 : 0x00;
    out[dstOffset++] = len & 0xff;
    out[dstOffset++] = (len >> 8) & 0xff;
    out[dstOffset++] = nlen & 0xff;
    out[dstOffset++] = (nlen >> 8) & 0xff;

    if (len > 0) {
      out.set(raw.subarray(srcOffset, srcOffset + len), dstOffset);
      srcOffset += len;
      dstOffset += len;
    }
  }

  const checksum = adler32(raw);
  out[dstOffset++] = (checksum >>> 24) & 0xff;
  out[dstOffset++] = (checksum >>> 16) & 0xff;
  out[dstOffset++] = (checksum >>> 8) & 0xff;
  out[dstOffset++] = checksum & 0xff;

  return out;
}

function makeChunk(type: string, payload: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + payload.length);
  const view = new DataView(chunk.buffer);

  view.setUint32(0, payload.length, false);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(payload, 8);

  const crcInput = chunk.subarray(4, 8 + payload.length);
  view.setUint32(8 + payload.length, crc32(crcInput), false);
  return chunk;
}

/**
 * Encodes an RGBA8888 pixel buffer into a valid 32-bit RGBA PNG file.
 */
export function encodeRgbaToPng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (rgba.length !== width * height * 4) {
    throw new Error(
      `Expected RGBA length ${width * height * 4} for ${width}x${height}, got ${rgba.length}.`
    );
  }

  // IHDR chunk (13 bytes)
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth = 8
  ihdr[9] = 6; // color type = 6 (RGBA)
  ihdr[10] = 0; // compression method
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace = none

  // Raw scanlines: each row prefixed with filter type 0 (None)
  const rowBytes = width * 4;
  const rawScanlines = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const dstRow = y * (rowBytes + 1);
    rawScanlines[dstRow] = 0;
    rawScanlines.set(
      rgba.subarray(y * rowBytes, (y + 1) * rowBytes),
      dstRow + 1
    );
  }

  const idatPayload = zlibWrapStored(rawScanlines);

  const ihdrChunk = makeChunk("IHDR", ihdr);
  const idatChunk = makeChunk("IDAT", idatPayload);
  const iendChunk = makeChunk("IEND", new Uint8Array(0));

  const totalSize =
    PNG_SIGNATURE.length + ihdrChunk.length + idatChunk.length + iendChunk.length;
  const png = new Uint8Array(totalSize);

  let offset = 0;
  png.set(PNG_SIGNATURE, offset);
  offset += PNG_SIGNATURE.length;
  png.set(ihdrChunk, offset);
  offset += ihdrChunk.length;
  png.set(idatChunk, offset);
  offset += idatChunk.length;
  png.set(iendChunk, offset);

  return png;
}
