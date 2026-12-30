"use client";

import { useRef } from "react";
import {
  Archive,
  CheckCircle2,
  Cpu,
  Download,
  FileTerminal,
  RefreshCw,
  Terminal,
  Upload,
  XCircle,
} from "lucide-react";
import type { ForwarderCore } from "@/lib/forwarder/config";
import {
  resolveTargetElfName,
  type WasmToolchainStatus,
} from "@/lib/wasm/pipeline";

interface BuildPipelinePanelProps {
  packagingMode: "standalone" | "forwarder";
  core: ForwarderCore;
  wasmStatus: WasmToolchainStatus | null;
  customElfName: string | null;
  canExport: boolean;
  isBuilding: boolean;
  progressPercent: number;
  progressMessage: string;
  logs: string[];
  buildError: string | null;
  onRefreshWasm: () => void;
  onSelectElfFile: (file: File) => void;
  onClearElfFile: () => void;
  onExportBuildKit: () => void;
  onBuildWasmCia: () => void;
  onDownloadIconBin: () => void;
  onDownloadBannerPng: () => void;
  onDownloadRsf: () => void;
}

export function BuildPipelinePanel({
  packagingMode,
  core,
  wasmStatus,
  customElfName,
  canExport,
  isBuilding,
  progressPercent,
  progressMessage,
  logs,
  buildError,
  onRefreshWasm,
  onSelectElfFile,
  onClearElfFile,
  onExportBuildKit,
  onBuildWasmCia,
  onDownloadIconBin,
  onDownloadBannerPng,
  onDownloadRsf,
}: BuildPipelinePanelProps) {
  const elfInputRef = useRef<HTMLInputElement | null>(null);

  const targetElfLabel = resolveTargetElfName(packagingMode, core);

  const hasCoreElf =
    Boolean(customElfName) ||
    (packagingMode === "standalone"
      ? core === "mgba"
        ? Boolean(wasmStatus?.mgbaStandaloneElf)
        : Boolean(wasmStatus?.gpspStandaloneElf)
      : core === "gpsp"
        ? Boolean(wasmStatus?.forwarderGpspElf)
        : Boolean(wasmStatus?.forwarderMgbaElf));

  const wasmCiaCallable = Boolean(wasmStatus?.isWasmReady) && hasCoreElf && canExport;

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#121621]/95 p-4 shadow-lg">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-100">
            CIA Packaging Pipeline (`bannertool` + `makerom`)
          </h2>
          <p className="text-[11px] text-slate-400">
            Zero manual NCCH/CIA hacks — strictly orchestrates official 3DS build tools.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshWasm}
          title="Re-probe /public/wasm/ toolchain"
          className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* /public/wasm/ Toolchain Probe Matrix */}
      <div className="mb-3 rounded-xl border border-slate-800 bg-[#0B0E16] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            /public/wasm/ Toolchain Probe
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
              wasmStatus?.isWasmReady
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {wasmStatus?.isWasmReady ? "WASM Ready" : "Build Kit Mode"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
          {[
            { label: "bannertool.wasm", ok: Boolean(wasmStatus?.bannertoolWasm && wasmStatus?.bannertoolJs) },
            { label: "makerom.wasm", ok: Boolean(wasmStatus?.makeromWasm && wasmStatus?.makeromJs) },
            { label: targetElfLabel, ok: hasCoreElf },
            { label: "icon.bin (0x36C0)", ok: canExport },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#121622] px-2 py-1"
            >
              {item.ok ? (
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
              ) : (
                <XCircle className="h-3 w-3 shrink-0 text-slate-500" />
              )}
              <span className={item.ok ? "text-slate-200" : "text-slate-500"}>
                {item.label}
              </span>
            </div>
          ))}
        </div>

        {/* Optional local forwarder .elf stub selector */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
          <span className="text-[11px] text-slate-400">
            {customElfName
              ? `Local ELF: ${customElfName}`
              : `Optional local ${core.toUpperCase()} forwarder .elf stub:`}
          </span>
          <div className="flex items-center gap-1.5">
            <input
              ref={elfInputRef}
              type="file"
              accept=".elf,application/octet-stream"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onSelectElfFile(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => elfInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] text-slate-200 transition hover:border-indigo-400/50"
            >
              <Upload className="h-3 w-3" />
              <span>{customElfName ? "Swap .elf" : "Attach .elf"}</span>
            </button>
            {customElfName ? (
              <button
                type="button"
                onClick={onClearElfFile}
                className="rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:text-rose-300"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onExportBuildKit}
          disabled={!canExport || isBuilding}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-indigo-500 to-cyan-500 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_8px_24px_rgba(99,102,241,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Archive className="h-4 w-4" />
          <span>Export Complete Build Kit (.zip)</span>
        </button>

        <button
          type="button"
          onClick={onBuildWasmCia}
          disabled={!wasmCiaCallable || isBuilding}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-slate-900/60 disabled:text-slate-500"
        >
          <Cpu className="h-4 w-4" />
          <span>
            {wasmStatus?.isWasmReady
              ? hasCoreElf
                ? "Compile .cia Directly via WASM"
                : `Attach ${targetElfLabel} to Compile .cia`
              : "Compile .cia via WASM (Add /public/wasm/ Binaries)"}
          </span>
        </button>
      </div>

      {/* Individual Verified Binary Downloads */}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onDownloadIconBin}
          disabled={!canExport}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-800 bg-[#0D1018] px-2 py-1.5 font-mono text-[10px] text-slate-300 transition hover:border-indigo-400/50 hover:text-indigo-200 disabled:opacity-40"
        >
          <Download className="h-3 w-3" />
          <span>icon.bin</span>
        </button>
        <button
          type="button"
          onClick={onDownloadBannerPng}
          disabled={!canExport}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-800 bg-[#0D1018] px-2 py-1.5 font-mono text-[10px] text-slate-300 transition hover:border-indigo-400/50 hover:text-indigo-200 disabled:opacity-40"
        >
          <Download className="h-3 w-3" />
          <span>banner.png</span>
        </button>
        <button
          type="button"
          onClick={onDownloadRsf}
          disabled={!canExport}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-800 bg-[#0D1018] px-2 py-1.5 font-mono text-[10px] text-slate-300 transition hover:border-indigo-400/50 hover:text-indigo-200 disabled:opacity-40"
        >
          <FileTerminal className="h-3 w-3" />
          <span>template.rsf</span>
        </button>
      </div>

      {/* Progress bar & Worker log console */}
      {(isBuilding || logs.length > 0 || buildError) ? (
        <div className="mt-3 rounded-xl border border-slate-800 bg-[#07090F] p-3">
          {isBuilding ? (
            <div className="mb-2">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-cyan-300">
                <span className="truncate">{progressMessage}</span>
                <span>{progressPercent}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-200"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          ) : null}

          {buildError ? (
            <p className="mb-2 text-xs text-rose-300">{buildError}</p>
          ) : null}

          <div className="flex items-center gap-1.5 pb-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
            <Terminal className="h-3 w-3" />
            <span>Worker Pipeline Log</span>
          </div>
          <div className="max-h-28 space-y-0.5 overflow-y-auto font-mono text-[10px] text-slate-400">
            {logs.slice(-10).map((line, i) => (
              <div key={`${i}-${line}`} className="break-all">
                {line}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
