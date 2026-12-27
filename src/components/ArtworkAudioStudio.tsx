"use client";

import { useRef } from "react";
import { Image as ImageIcon, Music2, Palette, Trash2, Upload } from "lucide-react";
import type { BannerJinglePreset, WavMetadata } from "@/lib/audio/wav";
import {
  BANNER_THEMES,
  type BannerThemeId,
  type IconFramePreset,
  type ScalingFilter,
} from "@/lib/imaging/composer";

interface ArtworkAudioStudioProps {
  iconPreset: IconFramePreset;
  bannerTheme: BannerThemeId;
  scaling: ScalingFilter;
  dither: boolean;
  backgroundHex: string;
  bannerSubtitle: string;
  showEngineBadge: boolean;
  customArtworkName: string | null;
  jinglePreset: BannerJinglePreset;
  customWavName: string | null;
  audioMeta: WavMetadata | null;
  onChangeIconPreset: (preset: IconFramePreset) => void;
  onChangeBannerTheme: (theme: BannerThemeId) => void;
  onChangeScaling: (filter: ScalingFilter) => void;
  onChangeDither: (enabled: boolean) => void;
  onChangeBackgroundHex: (hex: string) => void;
  onChangeBannerSubtitle: (text: string) => void;
  onChangeShowEngineBadge: (show: boolean) => void;
  onUploadArtwork: (file: File) => void;
  onClearArtwork: () => void;
  onChangeJinglePreset: (preset: BannerJinglePreset) => void;
  onUploadWav: (file: File) => void;
  onClearWav: () => void;
}

const ICON_PRESETS: Array<{ id: IconFramePreset; label: string; desc: string }> = [
  { id: "box-art", label: "Box Art Case", desc: "3D retail box & crisp cover tile" },
  { id: "cartridge", label: "GBA Cartridge", desc: "Classic shell + sticker label" },
  { id: "vc-glass", label: "3DS VC Glass", desc: "Rounded bevel & top sheen" },
  { id: "full-bleed", label: "Full Cover", desc: "Edge-to-edge 48×48 artwork" },
];

const JINGLE_PRESETS: Array<{ id: BannerJinglePreset; label: string }> = [
  { id: "gba-chime", label: "GBA Chime" },
  { id: "3ds-sparkle", label: "3DS Sparkle" },
  { id: "retro-arpeggio", label: "Retro Arpeggio" },
  { id: "silent", label: "Silent (0.25s)" },
];

export function ArtworkAudioStudio({
  iconPreset,
  bannerTheme,
  scaling,
  dither,
  backgroundHex,
  bannerSubtitle,
  showEngineBadge,
  customArtworkName,
  jinglePreset,
  customWavName,
  audioMeta,
  onChangeIconPreset,
  onChangeBannerTheme,
  onChangeScaling,
  onChangeDither,
  onChangeBackgroundHex,
  onChangeBannerSubtitle,
  onChangeShowEngineBadge,
  onUploadArtwork,
  onClearArtwork,
  onChangeJinglePreset,
  onUploadWav,
  onClearWav,
}: ArtworkAudioStudioProps) {
  const artInputRef = useRef<HTMLInputElement | null>(null);
  const wavInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-5">
      {/* Custom Cover Art Uploader */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="h-4 w-4 text-indigo-300" />
            <div>
              <h3 className="text-xs font-semibold text-slate-200">
                Custom Cover Art / Icon Image
              </h3>
              <p className="text-[11px] text-slate-400">
                Optional local PNG, JPG, or WebP. Automatically cropped for 48×48 icon &amp; 256×128 banner.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={artInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadArtwork(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => artInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{customArtworkName ? "Replace Art" : "Choose Image"}</span>
            </button>
            {customArtworkName ? (
              <button
                type="button"
                onClick={onClearArtwork}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-rose-500/40 hover:text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            ) : null}
          </div>
        </div>
        {customArtworkName ? (
          <p className="mt-2 font-mono text-[11px] text-cyan-300">
            Active local artwork: {customArtworkName}
          </p>
        ) : null}
      </div>

      {/* Icon Frame Presets */}
      <div>
        <label className="mb-2 block text-xs font-semibold text-slate-200">
          HOME Menu Icon Frame Preset (48×48 &amp; 24×24 SMDH)
        </label>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {ICON_PRESETS.map((preset) => {
            const active = iconPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeIconPreset(preset.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-indigo-400 bg-indigo-500/15 shadow-[0_0_18px_rgba(99,102,241,0.18)]"
                    : "border-slate-800 bg-[#0D1018] hover:border-slate-700"
                }`}
              >
                <p className="text-xs font-semibold text-slate-100">
                  {preset.label}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {preset.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Banner Color Theme Swatches */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Palette className="h-3.5 w-3.5 text-cyan-300" />
          <span>Hardware Color Theme (256×128 Banner &amp; Cartridge Shell)</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {Object.values(BANNER_THEMES).map((theme) => {
            const active = bannerTheme === theme.id;
            const bgSwatch =
              theme.id === "auto-cover"
                ? "conic-gradient(from 90deg, #6366f1, #22d3ee, #34d399, #f43f5e, #6366f1)"
                : `linear-gradient(135deg, rgb(${theme.cartridgeShell.join(",")}), rgb(${theme.accent.join(",")}))`;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onChangeBannerTheme(theme.id)}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                  active
                    ? "border-cyan-400 bg-cyan-500/10"
                    : "border-slate-800 bg-[#0D1018] hover:border-slate-700"
                }`}
              >
                <span
                  className="h-4 w-4 shrink-0 rounded-md border border-white/15"
                  style={{ background: bgSwatch }}
                />
                <span className="truncate text-[11px] font-medium text-slate-200">
                  {theme.shortName}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* PICA200 Quantization & Banner Options */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-3.5">
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Banner Subtitle
          </label>
          <input
            type="text"
            maxLength={32}
            value={bannerSubtitle}
            onChange={(e) => onChangeBannerSubtitle(e.target.value)}
            placeholder="e.g. Nintendo / Homebrew"
            className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 text-xs text-slate-100 outline-none transition focus:border-indigo-400"
          />

          <div className="mt-3 flex items-center justify-between">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={showEngineBadge}
                onChange={(e) => onChangeShowEngineBadge(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 accent-indigo-500"
              />
              <span>Show NATIVE_FIRM core badge on banner</span>
            </label>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0D1018] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-300">
              Artwork Resampling
            </span>
            <div className="flex rounded-lg border border-slate-700 bg-[#141926] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChangeScaling("smooth")}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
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
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  scaling === "pixel-crisp"
                    ? "bg-indigo-500 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Pixel-Crisp
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={dither}
                onChange={(e) => onChangeDither(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 accent-cyan-400"
              />
              <span>Floyd-Steinberg RGB565 dithering</span>
            </label>

            <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Matte</span>
              <input
                type="color"
                value={backgroundHex}
                onChange={(e) => onChangeBackgroundHex(e.target.value)}
                className="h-6 w-8 cursor-pointer rounded border border-slate-700 bg-transparent"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Banner Audio Jingle */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1018] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Music2 className="h-4 w-4 text-cyan-300" />
            <div>
              <h3 className="text-xs font-semibold text-slate-200">
                HOME Menu Banner Audio (`audio.wav` for `bannertool`)
              </h3>
              <p className="text-[11px] text-slate-400">
                Synthesized locally as 16-bit PCM WAV, or import your own clip (&le; 3.0s recommended).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={wavInputRef}
              type="file"
              accept=".wav,audio/wav"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadWav(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => wavInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-cyan-400/50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{customWavName ? "Replace .wav" : "Import .wav"}</span>
            </button>
            {customWavName ? (
              <button
                type="button"
                onClick={onClearWav}
                className="rounded-lg border border-slate-700 px-2 py-1.5 text-xs text-slate-300 hover:border-rose-500/40 hover:text-rose-200"
              >
                Use Synth
              </button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                  active
                    ? "border-cyan-400 bg-cyan-500/15 text-cyan-100"
                    : "border-slate-800 bg-[#131824] text-slate-300 hover:border-slate-700"
                }`}
              >
                {jingle.label}
              </button>
            );
          })}
        </div>

        {customWavName ? (
          <p className="mt-2 font-mono text-[11px] text-cyan-300">
            Custom WAV loaded: {customWavName}
          </p>
        ) : null}

        {audioMeta && !audioMeta.valid ? (
          <p className="mt-2 text-xs text-rose-300">{audioMeta.error}</p>
        ) : audioMeta?.warning ? (
          <p className="mt-2 text-xs text-amber-300">{audioMeta.warning}</p>
        ) : null}
      </div>
    </div>
  );
}
