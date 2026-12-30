"use client";

import { CheckCircle2, HardDrive, PackageCheck, Wifi, X } from "lucide-react";
import type { ForwarderCore } from "@/lib/forwarder/config";

interface InstallGuideModalProps {
  isOpen: boolean;
  ciaFileName: string;
  packagingMode: "standalone" | "forwarder";
  core: ForwarderCore;
  sdRomPath: string;
  onClose: () => void;
}

export function InstallGuideModal({
  isOpen,
  ciaFileName,
  packagingMode,
  core,
  sdRomPath,
  onClose,
}: InstallGuideModalProps) {
  if (!isOpen) return null;

  const engineLabel = core === "mgba" ? "mGBA 0.11" : "gpSP 3D";
  const saveFolder =
    core === "mgba" ? "sdmc:/mGBA/forwarders/" : "sdmc:/3ds/gpsp3d/saves/";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#121621] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/15 text-cyan-300">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="install-guide-title"
                className="font-display text-base font-bold text-slate-100"
              >
                Install on Nintendo 3DS via FBI
              </h2>
              <p className="text-xs text-slate-400">
                {packagingMode === "standalone"
                  ? `Self-contained NATIVE_FIRM .cia — ROM & ${engineLabel} engine are already inside!`
                  : "Lightweight NATIVE_FIRM forwarder .cia"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs leading-relaxed text-slate-300">
          <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-3.5">
            <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-cyan-300">
              <HardDrive className="h-3.5 w-3.5" />
              <span>Method 1 — SD Card + FBI (Fastest)</span>
            </p>
            <ol className="list-decimal space-y-1 pl-4 text-slate-400">
              <li>
                Copy <span className="font-mono text-slate-200">{ciaFileName}</span> into{" "}
                <span className="font-mono text-slate-200">sdmc:/cias/</span> on your 3DS SD card.
              </li>
              <li>
                Open <span className="font-semibold text-slate-200">FBI</span> →{" "}
                <span className="font-mono text-slate-200">SD → cias → {ciaFileName}</span> →{" "}
                <span className="font-semibold text-slate-200">Install and delete CIA</span>.
              </li>
              {packagingMode === "standalone" ? (
                <li className="text-emerald-300">
                  Return to HOME Menu, unwrap the gift icon, and play immediately! Saves are stored automatically in{" "}
                  <span className="font-mono">{saveFolder}</span>.
                  {core === "mgba"
                    ? " Tap the bottom screen or press X anytime for save states and settings."
                    : ""}
                </li>
              ) : (
                <li>
                  Ensure <span className="font-mono text-slate-200">gpSP 3D</span> is installed and copy your{" "}
                  <span className="font-mono text-slate-200">.gba</span> ROM to{" "}
                  <span className="font-mono text-cyan-300">{sdRomPath}</span>.
                </li>
              )}
            </ol>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-3.5">
            <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-indigo-300">
              <Wifi className="h-3.5 w-3.5" />
              <span>Method 2 — Wireless Install (No SD Card Removal)</span>
            </p>
            <p className="text-slate-400">
              Transfer <span className="font-mono text-slate-200">{ciaFileName}</span> directly to your 3DS over local Wi-Fi using{" "}
              <span className="font-semibold text-slate-200">FTPD</span> or{" "}
              <span className="font-semibold text-slate-200">FBI → Remote Install → Receive URLs over the network</span>{" "}
              (with Boop or <span className="font-mono text-slate-200">servefiles.py</span>).
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              Runs in 3DS <span className="font-mono">NATIVE_FIRM</span> — supports sleep mode, HOME Menu suspend, save states, and fast-forward without rebooting.
            </span>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
