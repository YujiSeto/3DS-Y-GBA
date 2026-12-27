"use client";

import { Cpu, Lock, ShieldCheck, X } from "lucide-react";

interface PrivacyAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PrivacyAuditModal({ isOpen, onClose }: PrivacyAuditModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#121621] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="privacy-modal-title"
                className="font-display text-base font-bold text-slate-100"
              >
                Absolute Client-Side Privacy &amp; Architecture
              </h2>
              <p className="text-xs text-slate-400">
                Verified architectural guarantees of 3DS Y GBA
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
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-300">
              <Lock className="h-3.5 w-3.5" />
              <span>Zero File Uploads &amp; Strict CSP</span>
            </p>
            <p className="text-slate-400">
              No <span className="font-mono text-slate-200">.gba</span> ROM, custom artwork, WAV clip, or{" "}
              <span className="font-mono text-slate-200">.elf</span> stub is ever sent to any server.
              When Auto-Cover is enabled, only the public 4-character GBA Game Code (e.g.{" "}
              <span className="font-mono text-slate-200">BPEE</span>) is fetched read-only from{" "}
              <span className="font-mono text-emerald-300">raw.githubusercontent.com</span>{" "}
              (GameDB-GBA &amp; Libretro Thumbnails) — toggle it off anytime for 100% air-gapped offline mode.
              HTTP headers enforce{" "}
              <span className="font-mono text-emerald-300">form-action &apos;none&apos;</span>.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-3.5">
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-cyan-300">
              <Cpu className="h-3.5 w-3.5" />
              <span>Dedicated Web Worker &amp; Authentic 3DS Formats</span>
            </p>
            <ul className="list-disc space-y-1 pl-4 text-slate-400">
              <li>
                GBA Header parsing (<span className="font-mono text-slate-200">0xA0–0xBD</span>), save-type scanning, and SHA-256 run off the main thread.
              </li>
              <li>
                SMDH <span className="font-mono text-slate-200">icon.bin</span> is emitted at exact size{" "}
                <span className="font-mono text-slate-200">0x36C0</span> (14,016 bytes) with UTF-16LE titles and PICA200 RGB565 8×8 Morton/Z-order icons.
              </li>
              <li>
                CIA packaging exclusively orchestrates official{" "}
                <span className="font-mono text-slate-200">bannertool</span> and{" "}
                <span className="font-mono text-slate-200">makerom</span> via WebAssembly or offline Build Kit{" "}
                <span className="font-mono text-slate-200">.zip</span> scripts.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
          >
            Close Audit
          </button>
        </div>
      </div>
    </div>
  );
}
