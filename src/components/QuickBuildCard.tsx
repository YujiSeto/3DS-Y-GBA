"use client";

import { useRef } from "react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Cpu,
  Download,
  Image as ImageIcon,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from "lucide-react";
import type { ForwarderCore } from "@/lib/forwarder/config";
import type { GbaRomInfo } from "@/lib/gba/parser";
import { BANNER_THEMES, type BannerThemeId } from "@/lib/imaging/composer";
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
  bannerTheme: BannerThemeId;
  core: ForwarderCore;
  coverState: CoverFetchState;
  wasmStatus: WasmToolchainStatus | null;
  hasTargetElf: boolean;
  canExport: boolean;
  isBuilding: boolean;
  progressPercent: number;
  progressMessage: string;
  buildError: string | null;
  showAdvanced: boolean;
  onChangeShortTitle: (value: string) => void;
  onChangeBannerTheme: (theme: BannerThemeId) => void;
  onChangeCore: (core: ForwarderCore) => void;
  onSelectNewRom: (file: File) => void;
  onUploadCartridgeArt: (file: File) => void;
  onUploadBoxIconArt: (file: File) => void;
  onGeneratePrimary: () => void;
  onOpenInstallGuide: () => void;
  onToggleAdvanced: () => void;
}

export function QuickBuildCard({
  romInfo,
  shortTitle,
  bannerTheme,
  core,
  coverState,
  wasmStatus,
  hasTargetElf,
  canExport,
  isBuilding,
  progressPercent,
  progressMessage,
  buildError,
  showAdvanced,
  onChangeShortTitle,
  onChangeBannerTheme,
  onChangeCore,
  onSelectNewRom,
  onUploadCartridgeArt,
  onUploadBoxIconArt,
  onGeneratePrimary,
  onOpenInstallGuide,
  onToggleAdvanced,
}: QuickBuildCardProps) {
  const romInputRef = useRef<HTMLInputElement | null>(null);
  const cartArtInputRef = useRef<HTMLInputElement | null>(null);
  const boxArtInputRef = useRef<HTMLInputElement | null>(null);

  const isDirectCiaReady = Boolean(wasmStatus?.isWasmReady) && hasTargetElf;

  return (
    <section className="flex flex-col justify-between rounded-3xl border border-slate-800/80 bg-[#121621]/90 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
      <div className="space-y-5">
        {/* Clean File Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-mono text-xs text-slate-400">
              {romInfo.fileName}
            </p>
            {coverState.status === "loading" ? (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-cyan-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Fetching artwork...</span>
              </p>
            ) : null}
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
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-800/60 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              <Upload className="h-3 w-3" />
              <span>Change</span>
            </button>
          </div>
        </div>

        {/* 1. Game Title */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-400">
            Game Title
          </label>
          <input
            type="text"
            maxLength={63}
            value={shortTitle}
            onChange={(e) => onChangeShortTitle(e.target.value)}
            placeholder="Game title on 3DS HOME Menu"
            className="w-full rounded-xl border border-slate-700/80 bg-[#0C0F17] px-3.5 py-2.5 text-sm font-medium text-slate-100 outline-none transition focus:border-indigo-400"
          />
        </div>

        {/* 2. Cartridge Color Swatches */}
        <div>
          <span className="mb-2 block text-xs font-medium text-slate-400">
            3D Cartridge Color
          </span>
          <div className="flex flex-wrap items-center gap-2">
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
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-cyan-400 bg-cyan-500/15 text-white"
                      : "border-slate-800 bg-[#0C0F17] text-slate-400 hover:border-slate-600 hover:text-slate-200"
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                    style={{ background: swatch }}
                  />
                  <span>{theme.shortName}</span>
                  {isAuto ? <Sparkles className="h-3 w-3 text-cyan-300" /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Emulator Engine (gpSP vs mGBA) */}
        <div>
          <span className="mb-2 block text-xs font-medium text-slate-400">
            Emulator Engine
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                {
                  id: "gpsp" as ForwarderCore,
                  name: "gpSP",
                  hint: "Fast • 60fps & Fast Forward",
                },
                {
                  id: "mgba" as ForwarderCore,
                  name: "mGBA",
                  hint: "High Accuracy • New 3DS",
                },
              ] as const
            ).map((engine) => {
              const active = core === engine.id;
              return (
                <button
                  key={engine.id}
                  type="button"
                  onClick={() => onChangeCore(engine.id)}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? "border-cyan-400 bg-cyan-500/12 text-white"
                      : "border-slate-800 bg-[#0C0F17] text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <Cpu
                      className={`h-3.5 w-3.5 ${active ? "text-cyan-300" : "text-slate-500"}`}
                    />
                    <span>{engine.name}</span>
                  </span>
                  <span className="mt-0.5 text-[11px] text-slate-400">
                    {engine.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Custom Artwork Swap (Cartridge Sticker vs HOME Menu Box Cover) */}
        <div>
          <span className="mb-2 block text-xs font-medium text-slate-400">
            Artwork
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              ref={cartArtInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadCartridgeArt(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => cartArtInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-[#0C0F17] px-3 py-2.5 text-xs font-medium text-slate-300 transition hover:border-indigo-400/60 hover:text-white"
            >
              <ImageIcon className="h-3.5 w-3.5 text-indigo-300" />
              <span>Change Cartridge Logo</span>
            </button>

            <input
              ref={boxArtInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadBoxIconArt(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => boxArtInputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-[#0C0F17] px-3 py-2.5 text-xs font-medium text-slate-300 transition hover:border-cyan-400/60 hover:text-white"
            >
              <ImageIcon className="h-3.5 w-3.5 text-cyan-300" />
              <span>Change Box Icon</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Primary Action Footer */}
      <div className="mt-7 space-y-3 border-t border-slate-800/80 pt-5">
        {isBuilding ? (
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-cyan-300">
              <span className="truncate">{progressMessage}</span>
              <span className="font-mono">{progressPercent}%</span>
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
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{buildError}</span>
          </div>
        ) : null}

        <button
          type="button"
          onClick={onGeneratePrimary}
          disabled={!canExport || isBuilding}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 via-indigo-500 to-cyan-500 px-5 py-3.5 text-sm font-semibold text-white shadow-[0_12px_32px_rgba(99,102,241,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isDirectCiaReady ? (
            <>
              <Download className="h-4 w-4" />
              <span>Download .cia</span>
            </>
          ) : (
            <>
              <Archive className="h-4 w-4" />
              <span>Download Build Kit (.zip)</span>
            </>
          )}
        </button>

        {/* Quiet Utility Links */}
        <div className="flex items-center justify-center gap-5 pt-1 text-xs text-slate-400">
          <button
            type="button"
            onClick={onOpenInstallGuide}
            className="inline-flex items-center gap-1.5 transition hover:text-slate-100"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>How to install</span>
          </button>

          <span className="text-slate-700">•</span>

          <button
            type="button"
            onClick={onToggleAdvanced}
            className="inline-flex items-center gap-1.5 transition hover:text-slate-100"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{showAdvanced ? "Hide advanced" : "Advanced"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
