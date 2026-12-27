"use client";

import { useRef } from "react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Cpu,
  Download,
  Globe,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import type { ForwarderCore, PackagingMode } from "@/lib/forwarder/config";
import type { GbaRomInfo } from "@/lib/gba/parser";
import {
  BANNER_THEMES,
  type BannerThemeId,
  type IconFramePreset,
} from "@/lib/imaging/composer";
import type { WasmToolchainStatus } from "@/lib/wasm/pipeline";

export type CoverFetchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; label: string }
  | { status: "custom"; label: string }
  | { status: "fallback"; reason: string };

interface QuickBuildCardProps {
  romInfo: GbaRomInfo;
  shortTitle: string;
  publisher: string;
  packagingMode: PackagingMode;
  core: ForwarderCore;
  sdRomPath: string;
  titleId: string;
  iconPreset: IconFramePreset;
  bannerTheme: BannerThemeId;
  coverState: CoverFetchState;
  autoFetchCover: boolean;
  wasmStatus: WasmToolchainStatus | null;
  hasTargetElf: boolean;
  canExport: boolean;
  isBuilding: boolean;
  progressPercent: number;
  progressMessage: string;
  buildError: string | null;
  onChangeShortTitle: (value: string) => void;
  onChangePublisher: (value: string) => void;
  onChangePackagingMode: (mode: PackagingMode) => void;
  onChangeSdRomPath: (value: string) => void;
  onChangeIconPreset: (preset: IconFramePreset) => void;
  onChangeBannerTheme: (theme: BannerThemeId) => void;
  onSelectNewRom: (file: File) => void;
  onUploadCover: (file: File) => void;
  onRetryCoverFetch: () => void;
  onToggleAutoFetchCover: (enabled: boolean) => void;
  onGeneratePrimary: () => void;
  onExportBuildKit: () => void;
  onOpenInstallGuide: () => void;
}

const STYLE_OPTIONS: ReadonlyArray<{
  id: IconFramePreset;
  label: string;
}> = [
  { id: "box-art", label: "Box Art" },
  { id: "cartridge", label: "GBA Cartridge" },
  { id: "vc-glass", label: "3DS VC" },
  { id: "full-bleed", label: "Full Cover" },
];

export function QuickBuildCard({
  romInfo,
  shortTitle,
  publisher,
  packagingMode,
  core,
  sdRomPath,
  titleId,
  iconPreset,
  bannerTheme,
  coverState,
  autoFetchCover,
  wasmStatus,
  hasTargetElf,
  canExport,
  isBuilding,
  progressPercent,
  progressMessage,
  buildError,
  onChangeShortTitle,
  onChangePublisher,
  onChangePackagingMode,
  onChangeSdRomPath,
  onChangeIconPreset,
  onChangeBannerTheme,
  onSelectNewRom,
  onUploadCover,
  onRetryCoverFetch,
  onToggleAutoFetchCover,
  onGeneratePrimary,
  onExportBuildKit,
  onOpenInstallGuide,
}: QuickBuildCardProps) {
  const romInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const isDirectCiaReady = Boolean(wasmStatus?.isWasmReady) && hasTargetElf;

  return (
    <section className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-[#121621]/95 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
      <div className="space-y-4">
        {/* Top ROM Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-cyan-500/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-bold text-cyan-200">
                {romInfo.gameCode}
              </span>
              <span className="truncate font-mono text-xs text-slate-300">
                {romInfo.fileName}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
              <span>{romInfo.region.label}</span>
              <span>•</span>
              <span
                className={
                  romInfo.isChecksumValid ? "text-emerald-400" : "text-amber-400"
                }
              >
                0xBD {romInfo.isChecksumValid ? "OK" : "Warn"}
              </span>
              <span>•</span>
              <span>Save: {romInfo.saveType}</span>
              <span>•</span>
              <span>ID: {titleId}</span>
            </div>
          </div>

          <div>
            <input
              ref={romInputRef}
              type="file"
              accept=".gba,application/octet-stream"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onSelectNewRom(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => romInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-400/60 hover:text-indigo-200"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Change ROM</span>
            </button>
          </div>
        </div>

        {/* Cover Art Auto-Fetch Status Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0D1018] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {coverState.status === "loading" ? (
              <>
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-400" />
                <span className="text-cyan-200">
                  Fetching box &amp; cartridge art for{" "}
                  <span className="font-mono">{romInfo.gameCode}</span>...
                </span>
              </>
            ) : coverState.status === "found" ? (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="truncate text-emerald-200">
                  Art loaded: {coverState.label}
                </span>
              </>
            ) : coverState.status === "custom" ? (
              <>
                <ImageIcon className="h-4 w-4 shrink-0 text-indigo-300" />
                <span className="truncate text-indigo-200">
                  Custom artwork: {coverState.label}
                </span>
              </>
            ) : (
              <>
                <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="truncate text-slate-400">
                  {coverState.status === "fallback"
                    ? coverState.reason
                    : "Procedural GBA artwork active"}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={coverInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadCover(f);
                e.target.value = "";
              }}
            />
            {autoFetchCover && coverState.status !== "loading" ? (
              <button
                type="button"
                onClick={onRetryCoverFetch}
                title="Re-fetch official box & cartridge art by Game Code"
                className="rounded-md border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-indigo-500/35 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-200 transition hover:bg-indigo-500/25"
            >
              <ImageIcon className="h-3 w-3" />
              <span>Swap Image</span>
            </button>
          </div>
        </div>

        {/* Visual Presentation: Box Art vs GBA Cartridge + Shell Color Picker */}
        <div className="space-y-2.5 rounded-xl border border-slate-800/90 bg-[#0D1018] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200">
              Visual Style (Icon &amp; Banner)
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-800 bg-[#131826] p-0.5">
              {STYLE_OPTIONS.map((opt) => {
                const active = iconPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeIconPreset(opt.id)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-indigo-500 text-white shadow-sm"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-medium text-slate-400">
              {iconPreset === "cartridge" ? "Cartridge Shell & Theme" : "Banner & Frame Theme"}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.values(BANNER_THEMES).map((theme) => {
                const active = bannerTheme === theme.id;
                const isAuto = theme.id === "auto-cover";
                const swatch = isAuto
                  ? "conic-gradient(from 90deg, #6366f1, #22d3ee, #34d399, #f43f5e, #6366f1)"
                  : `linear-gradient(135deg, rgb(${theme.cartridgeShell.join(",")}), rgb(${theme.accent.join(",")}))`;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    title={theme.name}
                    onClick={() => onChangeBannerTheme(theme.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-medium transition ${
                      active
                        ? "border-cyan-400 bg-cyan-500/15 text-cyan-100"
                        : "border-slate-800 bg-[#141926] text-slate-400 hover:border-slate-600 hover:text-slate-200"
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                      style={{ background: swatch }}
                    />
                    <span>{theme.shortName}</span>
                    {isAuto ? <Sparkles className="h-2.5 w-2.5 text-cyan-300" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Clean Essential Metadata Fields */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              HOME Menu Title
            </label>
            <input
              type="text"
              maxLength={63}
              value={shortTitle}
              onChange={(e) => onChangeShortTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0D1018] px-3 py-2 text-xs text-slate-100 outline-none transition focus:border-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Publisher
            </label>
            <input
              type="text"
              maxLength={63}
              value={publisher}
              onChange={(e) => onChangePublisher(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0D1018] px-3 py-2 text-xs text-slate-100 outline-none transition focus:border-indigo-400"
            />
          </div>
        </div>

        {/* Packaging Mode Selector: Self-Contained (Option A Default) vs SD Forwarder */}
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-300">
            CIA Packaging Mode (3DS NATIVE_FIRM • {core.toUpperCase()})
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: "standalone" as PackagingMode,
                  name: "Self-Contained .cia",
                  hint: "ROM + gpSP inside",
                },
                {
                  id: "forwarder" as PackagingMode,
                  name: "SD Forwarder",
                  hint: "Loads from SD card",
                },
              ] as const
            ).map((opt) => {
              const active = packagingMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangePackagingMode(opt.id)}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                    active
                      ? "border-cyan-400 bg-cyan-500/12 text-slate-50 shadow-[0_0_16px_rgba(34,211,238,0.12)]"
                      : "border-slate-800 bg-[#0D1018] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                    {opt.name}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>

          {packagingMode === "forwarder" ? (
            <div className="mt-2.5">
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                ROM Path on 3DS SD Card
              </label>
              <input
                type="text"
                value={sdRomPath}
                onChange={(e) => onChangeSdRomPath(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#0D1018] px-3 py-2 font-mono text-xs text-cyan-200 outline-none transition focus:border-cyan-400"
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Ready-to-Build Action Footer */}
      <div className="mt-5 space-y-2.5 border-t border-slate-800/90 pt-4">
        {isBuilding ? (
          <div>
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
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{buildError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <button
            type="button"
            onClick={onGeneratePrimary}
            disabled={!canExport || isBuilding}
            className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-indigo-500 to-cyan-500 px-4 py-3 text-sm font-semibold text-white shadow-[0_12px_30px_rgba(99,102,241,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 sm:col-span-7"
          >
            {isDirectCiaReady ? (
              <>
                <Download className="h-4 w-4" />
                <span>
                  {packagingMode === "standalone"
                    ? "Download Self-Contained .cia"
                    : "Download Forwarder .cia"}
                </span>
              </>
            ) : (
              <>
                <Archive className="h-4 w-4" />
                <span>Download Build Kit (.zip)</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenInstallGuide}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1018] px-3.5 py-3 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200 sm:col-span-5"
          >
            <BookOpen className="h-4 w-4 text-cyan-400" />
            <span>How to Install (FBI)</span>
          </button>
        </div>

        {isDirectCiaReady ? (
          <button
            type="button"
            onClick={onExportBuildKit}
            disabled={!canExport || isBuilding}
            className="w-full rounded-xl border border-slate-800 bg-[#0D1018] px-4 py-2 text-xs font-medium text-slate-400 transition hover:border-indigo-400/50 hover:text-indigo-200 disabled:opacity-45"
          >
            Or export offline Build Kit (.zip)
          </button>
        ) : (
          <p className="text-center text-[11px] leading-relaxed text-slate-400">
            Local dev preview: WASM binaries are compiled automatically on GitHub Pages deploy (or run{" "}
            <span className="font-mono text-cyan-300">pnpm wasm:docker</span> locally).
          </p>
        )}

        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
          <label className="flex cursor-pointer items-center gap-1.5 hover:text-slate-300">
            <input
              type="checkbox"
              checked={autoFetchCover}
              onChange={(e) => onToggleAutoFetchCover(e.target.checked)}
              className="h-3 w-3 accent-cyan-400"
            />
            <span>Auto-fetch official box &amp; cartridge art</span>
          </label>
          <span className="font-mono">SMDH 0x36C0 • 100% Local</span>
        </div>
      </div>
    </section>
  );
}
