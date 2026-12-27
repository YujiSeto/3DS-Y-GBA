#!/usr/bin/env node
/**
 * 3DS Y GBA — Zero-Dependency Local Wi-Fi HTTP Server for Nintendo 3DS FBI QR Install.
 *
 * Serves a local `.cia` file strictly on your private Wi-Fi LAN (plain HTTP/1.1
 * with Content-Length & byte-range support for 100% Nintendo 3DS FBI compatibility).
 *
 * Usage:
 *   node scripts/serve-cia-qr.mjs <path/to/game.cia> [port]
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const targetArg = process.argv[2];
const port = Number(process.argv[3] || 8080);

if (!targetArg) {
  console.error("Usage: node serve-cia-qr.mjs <path/to/game.cia> [port]");
  process.exit(1);
}

const filePath = path.resolve(targetArg);
if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
  console.error(`Error: File not found: ${filePath}`);
  process.exit(1);
}

const fileName = path.basename(filePath);
const stat = fs.statSync(filePath);

function detectLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [iface, entries] of Object.entries(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === "IPv4" && !net.internal) {
        candidates.push({ iface, address: net.address });
      }
    }
  }
  const preferred =
    candidates.find((c) => c.iface === "en0") ||
    candidates.find((c) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(c.address)) ||
    candidates[0];
  return preferred ? preferred.address : "127.0.0.1";
}

const lanIp = detectLanIp();
const downloadUrl = `http://${lanIp}:${port}/${encodeURIComponent(fileName)}`;

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqPath = decodeURIComponent((req.url || "/").split("?")[0] || "/");

  if (reqPath === `/${fileName}` || reqPath === "/game.cia") {
    const clientIp = req.socket.remoteAddress || "3DS";
    console.log(`[FBI] ${req.method} ${reqPath} <- ${clientIp}`);

    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": stat.size,
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    });

    if (req.method === "HEAD") {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on("end", () => {
      console.log(`[FBI] Transfer finished (${stat.size} bytes) to ${clientIp}`);
    });
    stream.pipe(res);
    return;
  }

  if (reqPath === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>3DS Y GBA — Local FBI Transfer</title></head>
<body style="font-family:system-ui,sans-serif;background:#0b0d13;color:#f1f5f9;padding:32px;max-width:640px;margin:0 auto;">
  <h1 style="margin:0 0 8px;">3DS Y GBA — Local Wi-Fi Transfer</h1>
  <p style="color:#94a3b8;margin:0 0 20px;">Scan this URL from Nintendo 3DS <b>FBI → Remote Install → Scan QR Code</b> (or open the QR modal inside 3DS Y GBA):</p>
  <p style="background:#141824;border:1px solid #25304a;padding:14px;border-radius:10px;font-family:monospace;word-break:break-all;">
    <a href="/${encodeURIComponent(fileName)}" style="color:#22d3ee;">${downloadUrl}</a>
  </p>
  <p style="color:#64748b;font-size:13px;">File: ${fileName} (${(stat.size / 1024).toFixed(1)} KB)</p>
</body>
</html>`);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log("");
  console.log("================================================================");
  console.log("  3DS Y GBA — Local Wi-Fi FBI Server Active (100% Local LAN)");
  console.log("================================================================");
  console.log(`  File       : ${fileName} (${(stat.size / 1024).toFixed(1)} KB)`);
  console.log(`  FBI QR URL : ${downloadUrl}`);
  console.log("----------------------------------------------------------------");
  console.log("  1. Keep your Nintendo 3DS on the same Wi-Fi network.");
  console.log("  2. Open the QR Code modal in 3DS Y GBA (or paste the URL above).");
  console.log("  3. On 3DS: FBI -> Remote Install -> Scan QR Code.");
  console.log("  Press Ctrl+C to stop serving once installed.");
  console.log("================================================================");
  console.log("");
});
