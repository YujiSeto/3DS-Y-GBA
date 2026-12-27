/**
 * Pure client-side browser helpers for local Blob downloads and local image decoding.
 * Never performs any network upload.
 */

import type { RgbaImage } from "@/lib/imaging/composer";

/**
 * Triggers an immediate client-side file download from an in-memory Uint8Array or string.
 */
export function downloadLocalBlob(
  data: Uint8Array | string,
  fileName: string,
  mimeType = "application/octet-stream"
): void {
  let blobPart: BlobPart;
  if (typeof data === "string") {
    blobPart = data;
  } else {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    blobPart = copy;
  }
  const blob = new Blob([blobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Decodes a local image File or downloaded CORS Blob (PNG/JPG/WebP) into a bounded
 * RGBA8888 buffer completely inside the browser, ready to transfer to the Web Worker.
 */
export async function decodeLocalImageFile(
  file: Blob,
  maxDimension = 512
): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(
      1,
      maxDimension / Math.max(bitmap.width, bitmap.height)
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new Error("Unable to initialize 2D canvas context to decode artwork.");
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return {
      width,
      height,
      data: new Uint8ClampedArray(imageData.data),
    };
  } finally {
    bitmap.close();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
