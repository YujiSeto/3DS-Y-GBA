"use client";

import { useRef } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cpu,
  Dices,
  Image as ImageIcon,
  Music2,
  Upload,
} from "lucide-react";
import type { BannerJinglePreset, WavMetadata } from "@/lib/audio/wav";
import { formatBytes } from "@/lib/browser/files";
import type { GbaRomInfo } from "@/lib/gba/parser";
import type { IconFramePreset, ScalingFilter } from "@/lib/imaging/composer";
import type { RsfConfig, RsfValidationResult } from "@/lib/rsf/generator";

interface AdvancedOptionsPanelProps {
  romInfo: GbaRomInfo;
  publisher: string;
  rsf: RsfConfig;
  titleId: string;
  rsfValidation: RsfValidationResult | null;
  iconPreset: IconFramePreset;
  scaling: ScalingFilter;
  dither: boolean;
  jinglePreset: BannerJinglePreset;
  customWavName: string | null;
  audioMeta: WavMetadata | null;
  customElfName: string | null;
  canExport: boolean;
  isBuilding: boolean;
  onChangePublisher: (value: string) => void;
  onChangeRsf: (patch: Partial<RsfConfig>) => void;
  onRandomizeUniqueId: () => void;
  onChangeIconPreset: (preset: IconFramePreset) => void;
  onChangeScaling: (filter: ScalingFilter) => void;
  onChangeDither: (enabled: boolean) => void;
  onChangeJinglePreset: (preset: BannerJinglePreset) => void;
  onUploadWav: (file: File) => void;
  onClearWav: () => void;
  onSelectElfFile: (file: File) => void;
  onClearElfFile: () => void;
  onExportBuildKit: () => void;
}

const ICON_STYLES: ReadonlyArray<{ id: IconFramePreset; label: string }> = [
  { id: "box-art", label: "Full Box Art" },
  { id: "vc-glass", label: "3DS VC Glass" },
  { id: "cartridge", label: "GBA Cartridge" },
];

const JINGLE_PRESETS: ReadonlyArray<{ id: BannerJinglePreset; label: string }> = [
  { id: "gba-chime", label: "GBA Chime" },
  { id: "3ds-sparkle", label: "3DS Sparkle" },
  { id: "retro-arpeggio", label: "Retro Arpeggio" },
  { id: "silent", label: "Silent" },
];

export function AdvancedOptionsPanel({
  romInfo,
  publisher,
  rsf,
  titleId,
  rsfValidation,
  iconPreset,
  scaling,
  dither,
  jinglePreset,
  customWavName,
  audioMeta,
  customElfName,
  canExport,
  isBuilding,
  onChangePublisher,
  onChangeRsf,
  onRandomizeUniqueId,
  onChangeIconPreset,
  onChangeScaling,
  onChangeDither,
  onChangeJinglePreset,
  onUploadWav,
  onClearWav,
  onSelectElfFile,
  onClearElfFile,
  onExportBuildKit,
}: AdvancedOptionsPanelProps) {
  const wavInputRef = useRef<HTMLInputElement | null>(null);
  const elfInputRef = useRef<HTMLInputElement | null>(null);

  const uniqueIdInput = rsf.uniqueId.toString(16).toUpperCase().padStart(5, "0");

  return (
    <section className="space-y-5 rounded-3xl border border-slate-800/80 bg-[#121621]/90 p-5 shadow-lg">
      {/* 1. 3DS Title Identity (Unique ID prevents install collisions on HOME Menu) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200">
            3DS Title Identity
          </h3>
          <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] text-indigo-200">
            Title ID: {titleId}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Publisher
            </label>
            <input
              type="text"
              maxLength={63}
              value={publisher}
              onChange={(e) => onChangePublisher(e.target.value)}
              placeholder="e.g. Nintendo"
              className="w-full rounded-xl border border-slate-700/80 bg-[#0C0F17] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Unique ID (avoids overwrite)
            </label>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-2.5 top-2 font-mono text-xs text-slate-500">
                  0x
                </span>
                <input
                  type="text"
                  maxLength={5}
                  value={uniqueIdInput}
                  onChange={(e) => {
                    const hex = e.target.value.replace(/[^0-9a-fA-F]/g, "");
                    const parsed = parseInt(hex || "0", 16);
                    if (!Number.isNaN(parsed)) {
                      onChangeRsf({ uniqueId: parsed & 0xfffff });
                    }
                  }}
                  className="w-full rounded-xl border border-slate-700/80 bg-[#0C0F17] py-2 pl-7 pr-2 font-mono text-xs text-cyan-200 outline-none focus:border-cyan-400"
                />
              </div>
              <button
                type="button"
                onClick={onRandomizeUniqueId}
                title="Generate new random homebrew Unique ID"
                className="rounded-xl border border-slate-700/80 bg-slate-800/80 px-2.5 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
              >
                <Dices className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Product Code
            </label>
            <input
              type="text"
              maxLength={10}
              value={rsf.productCode}
              onChange={(e) =>
                onChangeRsf({ productCode: e.target.value.toUpperCase() })
              }
              className="w-full rounded-xl border border-slate-700/80 bg-[#0C0F17] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-400"
            />
          </div>
        </div>

        {rsfValidation && rsfValidation.errors.length > 0 ? (
          <div className="space-y-1 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            {rsfValidation.errors.map((err) => (
              <p key={err} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{err}</span>
              </p>
            ))}
          </div>
        ) : null}

        {rsfValidation && rsfValidation.warnings.length > 0 ? (
          <div className="space-y-1 rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            {rsfValidation.warnings.map((warn) => (
              <p key={warn} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{warn}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 border-t border-slate-800/80 pt-4 lg:grid-cols-2">
        {/* 2. HOME Menu Banner Jingle */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Music2 className="h-3.5 w-3.5 text-cyan-300" />
              <span>HOME Menu Audio Jingle</span>
            </span>
            <div className="flex items-center gap-1.5">
              <input
                ref={wavInputRef}
                type="file"
                accept=".wav,audio/wav"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadWav(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => wavInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2 py-1 text-[11px] text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
              >
                <Upload className="h-3 w-3" />
                <span>{customWavName ? "Swap .wav" : "Custom .wav"}</span>
              </button>
              {customWavName ? (
                <button
                  type="button"
                  onClick={onClearWav}
                  className="rounded-lg border border-slate-700/80 px-2 py-1 text-[11px] text-slate-400 hover:text-rose-300"
                >
                  Reset
                </button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {JINGLE_PRESETS.map((jingle) => {
              const active = !customWavName && jinglePreset === jingle.id;
              return (
                <button
                  key={jingle.id}
                  type="button"
                  onClick={() => {
                    if (customWavName) onClearWav();
                    onChangeJinglePreset(jingle.id);
                  }}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                    active
                      ? "border-cyan-400 bg-cyan-500/15 text-cyan-100"
                      : "border-slate-800 bg-[#0C0F17] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {jingle.label}
                </button>
              );
            })}
          </div>

          {customWavName ? (
            <p className="font-mono text-[11px] text-cyan-300">
              Active WAV: {customWavName}
            </p>
          ) : null}
          {audioMeta && !audioMeta.valid ? (
            <p className="text-xs text-rose-300">{audioMeta.error}</p>
          ) : audioMeta?.warning ? (
            <p className="text-xs text-amber-300">{audioMeta.warning}</p>
          ) : null}
        </div>

        {/* 3. HOME Menu Icon Style (48x48 SMDH) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <ImageIcon className="h-3.5 w-3.5 text-indigo-300" />
              <span>HOME Menu Icon Style</span>
            </span>

            <div className="flex items-center gap-2">
              <div className="flex rounded-lg border border-slate-700/80 bg-[#0C0F17] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeScaling("smooth")}
                  className={`rounded-md px-2 py-0.5 font-medium transition ${
                    scaling === "smooth"
                      ? "bg-indigo-500 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Smooth
                </button>
                <button
                  type="button"
                  onClick={() => onChangeScaling("pixel-crisp")}
                  className={`rounded-md px-2 py-0.5 font-medium transition ${
                    scaling === "pixel-crisp"
                      ? "bg-indigo-500 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Pixel
                </button>
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-400">
                <input
                  type="checkbox"
                  checked={dither}
                  onChange={(e) => onChangeDither(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Dither</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {ICON_STYLES.map((style) => {
              const active =
                iconPreset === style.id ||
                (style.id === "box-art" && iconPreset === "full-bleed");
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => onChangeIconPreset(style.id)}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                    active
                      ? "border-indigo-400 bg-indigo-500/15 text-indigo-100"
                      : "border-slate-800 bg-[#0C0F17] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {style.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Compact ROM Details + Secondary Developer Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 font-mono text-slate-400">
          <span className="rounded-md border border-slate-800 bg-[#0C0F17] px-2 py-1 text-cyan-300">
            {romInfo.gameCode}
          </span>
          <span className="rounded-md border border-slate-800 bg-[#0C0F17] px-2 py-1">
            {romInfo.region.label}
          </span>
          <span className="rounded-md border border-slate-800 bg-[#0C0F17] px-2 py-1">
            {romInfo.saveType}
          </span>
          <span className="rounded-md border border-slate-800 bg-[#0C0F17] px-2 py-1">
            {formatBytes(romInfo.fileSizeBytes)}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${
              romInfo.isChecksumValid
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
          >
            {romInfo.isChecksumValid ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <AlertTriangle className="h-3 w-3" />
            )}
            <span>{romInfo.isChecksumValid ? "Header OK" : "Bad Checksum"}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={elfInputRef}
            type="file"
            accept=".elf,application/octet-stream"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onSelectElfFile(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => elfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0C0F17] px-2.5 py-1.5 text-slate-300 transition hover:border-indigo-400/50 hover:text-white"
          >
            <Cpu className="h-3.5 w-3.5 text-indigo-300" />
            <span>{customElfName ? `ELF: ${customElfName}` : "Custom .elf"}</span>
          </button>
          {customElfName ? (
            <button
              type="button"
              onClick={onClearElfFile}
              className="rounded-lg border border-slate-700/80 px-2 py-1.5 text-slate-400 hover:text-rose-300"
            >
              Clear
            </button>
          ) : null}

          <button
            type="button"
            onClick={onExportBuildKit}
            disabled={!canExport || isBuilding}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0C0F17] px-2.5 py-1.5 text-slate-300 transition hover:border-cyan-400/50 hover:text-white disabled:opacity-40"
          >
            <Archive className="h-3.5 w-3.5 text-cyan-300" />
            <span>Build Kit (.zip)</span>
          </button>
        </div>
      </div>
    </section>
  );
}
