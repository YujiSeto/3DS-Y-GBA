/**
 * Pure Client-Side Nintendo 3DS FBI QR Code Generator & Local Wi-Fi URL Helpers.
 *
 * Generates FBI-compatible HTTP LAN URLs and high-contrast SVG QR codes
 * completely locally in the browser (zero external requests).
 */

import QRCode from "qrcode";

/**
 * Formats a clean `.cia` filename slug from Product Code and game title.
 */
export function buildCiaFileName(productCode: string, title: string): string {
  const slug =
    `${productCode}_${title}`
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 36) || "3ds_y_gba_forwarder";
  return `${slug}.cia`;
}

/**
 * Builds an FBI-friendly plain HTTP URL pointing to a `.cia` file served on local Wi-Fi.
 */
export function buildLocalFbiUrl(
  lanHost: string,
  port: number,
  ciaFileName: string
): string {
  const cleanHost = lanHost.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || "192.168.1.100";
  const safePort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 8080;
  const cleanFile = ciaFileName.trim().replace(/^\/+/, "") || "output.cia";
  return `http://${cleanHost}:${safePort}/${encodeURIComponent(cleanFile)}`;
}

/**
 * Validates that a QR URL is plain HTTP/HTTPS and non-empty for Nintendo 3DS FBI.
 */
export function validateFbiUrl(url: string): {
  valid: boolean;
  warning?: string;
  error?: string;
} {
  const trimmed = url.trim();
  if (!trimmed) {
    return { valid: false, error: "Enter a local Wi-Fi HTTP URL pointing to your .cia file." };
  }
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    return { valid: false, error: "FBI QR URLs must start with http:// or https://." };
  }
  if (/^https:\/\//i.test(trimmed)) {
    return {
      valid: true,
      warning:
        "Nintendo 3DS FBI has legacy TLS support. Plain http:// over local Wi-Fi is strongly recommended.",
    };
  }
  if (/localhost|127\.0\.0\.1/i.test(trimmed)) {
    return {
      valid: true,
      warning:
        "Replace localhost/127.0.0.1 with your computer's Wi-Fi LAN IP (e.g. 192.168.x.x) so the 3DS can reach it.",
    };
  }
  return { valid: true };
}

/**
 * Generates a razor-sharp black-on-white SVG QR code optimized for the Nintendo 3DS outer camera.
 */
export async function generateFbiQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 3,
    color: {
      dark: "#000000",
      light: "#FFFFFF",
    },
  });
}
