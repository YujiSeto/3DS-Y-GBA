"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileCode2,
  HardDrive,
  Upload,
} from "lucide-react";
import { formatBytes } from "@/lib/browser/files";
import type { GbaRomInfo } from "@/lib/gba/parser";

interface RomDropzonePanelProps {
  romInfo: GbaRomInfo | null;
  onSelectRomFile: (file: File) => void;
  onLoadDemo: () => void;
  isParsing: boolean;
  parseError: string | null;
}

export function RomDropzonePanel({
  romInfo,
  onSelectRomFile,
  onLoadDemo,
  isParsing,
  parseError,
}: RomDropzonePanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    onSelectRomFile(file);
  };

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#121621]/95 p-5 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
            <HardDrive className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100">
              1. GBA ROM Input &amp; Cartridge Header Inspector
            </h2>
            <p className="text-xs text-slate-400">
              Parsed locally in a Web Worker — zero bytes ever leave your device.
            </p>
          </div>
        </div>
        {romInfo ? (
          <span className="rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-1 font-mono text-[11px] text-slate-300">
            {formatBytes(romInfo.fileSizeBytes)}
          </span>
        ) : null}
      </div>

      {/* Drag-and-drop zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center transition ${
          isDragging
            ? "border-cyan-400 bg-cyan-500/10"
            : "border-slate-700/90 bg-[#0D1018]/80 hover:border-indigo-400/60 hover:bg-[#101422]"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".gba,application/octet-stream"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-indigo-300 transition group-hover:border-indigo-400/50 group-hover:text-cyan-300">
          <Upload className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium text-slate-200">
          {isParsing
            ? "Parsing GBA header in Web Worker..."
            : romInfo
              ? `Loaded: ${romInfo.fileName} (click or drop to replace)`
              : "Drop a local .gba ROM file here, or click to browse"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Reads <span className="font-mono text-slate-300">0xA0–0xBD</span> header, complement checksum &amp; save markers entirely in RAM.
        </p>
        {!romInfo ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onLoadDemo();
            }}
            className="mt-3 rounded-lg border border-indigo-500/35 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25"
          >
            Or load synthetic homebrew demo ROM
          </button>
        ) : null}
      </div>

      {parseError ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{parseError}</span>
        </div>
      ) : null}

      {/* Parsed GBA Header Grid */}
      {romInfo ? (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-3">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-500">
                <span>Game Title</span>
                <span className="text-indigo-400">0xA0–0xAB</span>
              </div>
              <p className="mt-1 truncate font-mono text-sm font-semibold text-slate-100">
                {romInfo.gameTitle}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                12-byte ASCII header
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-3">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-500">
                <span>Game Code</span>
                <span className="text-indigo-400">0xAC–0xAF</span>
              </div>
              <p className="mt-1 font-mono text-sm font-semibold text-cyan-300">
                {romInfo.gameCode}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                {romInfo.region.label}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-3">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-500">
                <span>Maker Code</span>
                <span className="text-indigo-400">0xB0–0xB1</span>
              </div>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-100">
                {romInfo.makerCode}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                {romInfo.publisherName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/90 bg-[#0C0F17] px-3 py-2.5 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono ${
                romInfo.isChecksumValid
                  ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              {romInfo.isChecksumValid ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              <span>
                0xBD Checksum: 0x{romInfo.headerChecksum.toString(16).toUpperCase().padStart(2, "0")}
                {romInfo.isChecksumValid ? " OK" : ` (exp 0x${romInfo.computedChecksum.toString(16).toUpperCase().padStart(2, "0")})`}
              </span>
            </span>

            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono ${
                romInfo.isFixedValueValid
                  ? "border border-slate-700 bg-slate-800/70 text-slate-300"
                  : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <span>
                0xB2 Fixed: 0x{romInfo.fixedValue.toString(16).toUpperCase().padStart(2, "0")}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/70 px-2 py-0.5 font-mono text-slate-300">
              <FileCode2 className="h-3 w-3 text-indigo-300" />
              <span>Save: {romInfo.saveType}</span>
            </span>

            {romInfo.hasRtc ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-cyan-200">
                <Cpu className="h-3 w-3" />
                <span>SIIRTC Detected</span>
              </span>
            ) : null}

            {romInfo.sha256 ? (
              <span
                className="ml-auto hidden font-mono text-[10px] text-slate-500 xl:inline"
                title={romInfo.sha256}
              >
                SHA-256: {romInfo.sha256.slice(0, 14)}…
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
